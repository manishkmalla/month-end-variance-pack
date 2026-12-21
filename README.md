# month-end-variance-pack

A small proof of concept: an **n8n workflow** that compares two months of trial balance data, flags large variances, drafts one-line AI comments, waits for a human to approve, then emails an Excel report and logs the run. **Synthetic data only.**

## What it does

A finance user uploads last month's and this month's trial balance (CSV or XLSX) from a static web page. The workflow:

1. Receives both files plus the submitter's name at a webhook.
2. Parses them and validates: required columns, debits equal credits (±0.01) in each file, and every account present in both files. If a check fails it stops, replies `422` with the reasons, and logs it.
3. Compares by account. Net = debit − credit; variance = current net − previous net. An account is **flagged** when `|variance| ≥ 10%` of `|previous net|` **and** `≥ $5,000` (set in [lib/config.js](lib/config.js)).
4. Asks the Anthropic Messages API for one plain-English comment per flagged line. The prompt forbids inventing causes. If there is no key, the call fails, or the reply is not valid JSON, a template comment is used and marked "AI unavailable".
5. Emails a reviewer (via Mailpit) the flagged lines with **Approve** and **Reject** links, and waits (n8n Wait node).
6. On approval: builds an Excel file (`Summary` and `Flagged items` sheets) and emails it to the configured recipient. On rejection: stops.
7. Appends one row per run to `data/run_log.csv`.

Out of scope for version 1: ERP, Power BI, login, database. Hosting the page on CloudFront is a later step; for now it is served locally.

## Flow

```mermaid
flowchart TD
    A[Web page: two files + submitter] -->|POST multipart| B[n8n Webhook]
    B --> C{Both files present,<br/>.csv or .xlsx?}
    C -- no --> X[422 + log: failed validation]
    C -- yes --> D[Extract From File<br/>CSV or XLSX]
    D --> E{validate: columns,<br/>balance, missing accounts}
    E -- fail --> X
    E -- ok --> F[compare: flag by % and $ thresholds]
    F --> G{API key set<br/>and lines flagged?}
    G -- yes --> H[Anthropic Messages API]
    G -- no --> I[Template comments]
    H -- valid JSON --> J[AI comments]
    H -- error / bad JSON --> I
    J --> K[202 reply, then review email via Mailpit]
    I --> K
    K --> L[Wait node: resume URL]
    L -->|Approve| M[exceljs: Summary + Flagged items]
    M --> N[Email Excel to recipient]
    N --> O[Log: approved]
    L -->|Reject| P[Log: rejected]
```

## Project layout

```
docker-compose.yml        n8n (custom image) + Mailpit
Dockerfile                n8n + exceljs
.env.example              settings to copy to .env
frontend/index.html       static upload page (no framework)
lib/                      plain JS shared by n8n Code nodes and the tests
  config.js parse.js validate.js compare.js ai.js report.js runlog.js index.js
sample_data/generate.js   seeded generator; writes the sample CSVs
tests/lib.test.js         node:test, no dependencies
workflow/                 importable workflow + SMTP credential (no secrets)
data/                     run_log.csv is created here at runtime (gitignored)
```

**One tested code path.** `lib/` is mounted into the container as the module `variance-lib`, so the Code nodes run the same functions the tests cover. n8n only allows whole module names in Code nodes, hence [lib/index.js](lib/index.js) re-exports everything.

## Setup

Prerequisites: git, Docker (with Docker Desktop's WSL integration if on WSL), Node.js LTS (for tests and sample data only), and optionally an Anthropic API key.

```bash
cp .env.example .env              # then edit; never commit .env
docker compose up -d --build      # n8n on :5678, Mailpit UI on :8025
```

1. Open http://localhost:5678 and create the owner account (first run only).
2. Import the SMTP credential and the workflow, then publish and restart:
   ```bash
   docker compose exec n8n n8n import:credentials --input=/workflow/mailpit_smtp_credential.json
   docker compose exec n8n n8n import:workflow    --input=/workflow/month_end_variance_pack.json
   docker compose exec n8n n8n publish:workflow   --id=variancepack01
   docker compose restart n8n
   ```
3. Serve the page: `python3 -m http.server 8000 --directory frontend` (or `npx serve frontend`), then open http://localhost:8000.
4. Upload `sample_data/tb_previous.csv` and `sample_data/tb_current.csv`.
5. Open Mailpit at http://localhost:8025, read the review email and click **Approve** or **Reject**. On approval a second email arrives with the Excel file.

Or without the page:

```bash
curl -F submitter=me@example.com -F previous=@sample_data/tb_previous.csv \
     -F current=@sample_data/tb_current.csv http://localhost:5678/webhook/variance-pack
```

To change the workflow, edit `workflow/month_end_variance_pack.json`, re-run the import, publish and restart commands above. To change thresholds, edit [lib/config.js](lib/config.js) (the `lib` folder is mounted, so restart n8n).

### Settings (`.env`)

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Optional. Without it, template comments are used. The API is billed separately from a Claude subscription and needs prepaid credit. |
| `ANTHROPIC_MODEL` | Model used for comments (default `claude-sonnet-5-5`). |
| `REVIEWER_EMAIL` | Receives the Approve / Reject email. |
| `REPORT_RECIPIENT` | Receives the Excel report. |

All email goes to Mailpit; nothing leaves your machine except the Anthropic call.

## Tests

```bash
node --test "tests/*.test.js"      # quotes matter on Node 24
node sample_data/generate.js       # regenerate sample CSVs (deterministic)
```

The tests cover validation, comparison, run-log formatting, the AI request, response checking and fallback, the review email and report data. They run outside n8n.

## Sample data

`generate.js` is seeded, so output is identical each run. All files are synthetic.

| File | Purpose |
|---|---|
| `tb_previous.csv`, `tb_current.csv` | Balanced pair, 30 accounts, 4 planted variances (1100, 6300, 6400, 6500) |
| `tb_current_unbalanced.csv` | Debits exceed credits by 1,234.56 |
| `tb_current_missing_account.csv` | Account 7200 Bank Charges removed |

## Design choices

- **Excel: a Code node with `exceljs`** (the preferred option in the brief). It needs one `npm install -g exceljs` line in the Dockerfile and one allow-list setting, and keeps everything in the workflow. A helper script would add a second runtime to call and manage, with no benefit here.
- **Parsing** uses n8n's built-in Extract From File node; `lib/` receives rows.
- **The 202 reply is sent before the approval wait**, so the uploader is not left with an open connection.
- `data/run_log.csv` duration includes the time the reviewer takes to decide.
- Submitter text is neutralised against spreadsheet formula injection in the log.

## What was tested

Run on one machine (WSL2 Ubuntu, Docker 29.8.0, Node 24, n8n 3.6.8, Mailpit), December 2026.

**Tested, and passed**
- **Unit tests:** 25 pass (`node --test "tests/*.test.js"`).
- **Sample data:** deterministic across repeated runs; the balanced pair has exactly the 4 planted variances over the thresholds; no other account exceeds both.
- **Docker:** n8n and Mailpit start and are reachable; `exceljs` and `variance-lib` load inside the container.
- **Webhook, with `curl` against the running workflow:**
  - CSV pair, XLSX pair and mixed CSV + XLSX pair, all validated, 4 flagged.
  - Failure paths: unbalanced file, missing account, missing file, unsupported file type. Each returned `422` with a clear reason and added a "failed validation" row to the log.
- **AI comments:**
  - No key: template fallback used.
  - Invalid key: template fallback used.
  - Valid key with no credit (API refused the request): fallback used.
  - Valid key with credit, one live run: 4 AI comments. I checked every figure in them against the data by hand; they stated no causes.
- **Approval:** the review email lists the flagged lines with working Approve and Reject links; nothing is sent or logged until a decision. Approve sent the report email with one Excel attachment and logged `approved`; Reject sent nothing further and logged `rejected`. Clicking a link a second time returned 409.
- **Excel:** the attachment was downloaded from Mailpit and read back: both sheets, contents and number formats checked (template-comment version).
- **CORS:** preflight and the 202 / 422 responses carry the allow-origin header.

**Not tested**
- **The web page itself in a browser.** Only the server side (CORS headers, the 200 page load) was checked. A headless browser could not start because system libraries were missing.
- **XLSX files through the approval path.** XLSX was tested only as far as validation and comparison.
- **The Excel file for an AI-commented run**, and opening it in desktop Excel. It was read back with `exceljs` only.
- **A reviewer who never responds.** The Wait node has no timeout set.
- **Corrupt files with a valid extension**, very large files, and files with extra or reordered columns.
- **The AI over many runs.** One live run was checked. The code does not verify that comments avoid invented causes; it relies on the prompt.
- **Pinned versions.** The image is `n8nio/n8n:latest`; only 3.6.8 was tested.
- **Workflow layout in the n8n editor.** The workflow imports and runs, but the node layout was generated by a script and not reviewed visually.
- **Anything outside localhost:** CloudFront, authentication, real email.

## Security notes

No API key, password or real company data belongs in this repo. `.env` is gitignored. The key is read inside n8n from the environment and sent only to `api.anthropic.com`. The webhook currently allows any origin and has no authentication; fine for a local proof of concept, not for production.
