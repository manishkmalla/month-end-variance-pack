# month-end-variance-pack: project detail

A self-contained brief. Paste it (or point Claude Code at it) on a new computer to start the project from scratch. Nothing here is a secret; no API key, password or real company data belongs in this project.

## 1. What it is

A minimal proof of concept (portfolio project): an **n8n workflow** that compares two months of general ledger (trial balance) data, flags large variances, drafts AI comments, gets a human to approve them, and produces an Excel report. Keep it small, readable and honest. **Synthetic data only.**

A finance user uploads last month's and this month's trial balance (CSV or XLSX). The workflow validates the files, flags variances, drafts one-line AI comments, asks a reviewer to approve, then emails an Excel report and logs the run.

## 2. Scope for version 1

- Everything runs locally with **docker-compose**: n8n plus **Mailpit** (local test SMTP inbox). No real email account.
- A single static `frontend/index.html` (no framework): two file inputs, a submitter field and a Submit button, posting multipart/form-data to the n8n webhook. Serve locally (`python3 -m http.server`, or `npx serve frontend`). CloudFront hosting comes later; only mention it in the README.
- No ERP, no Power BI, no login, no database.
- Ask the owner before adding anything outside this scope.

## 3. Workflow steps (n8n)

1. **Webhook (POST)** receives two files, `previous` and `current`, plus the submitter's name or email as a form field.
2. **Parse** both files into rows. Expected columns: `account_code`, `account_name`, `debit`, `credit`.
3. **Validate**; stop with a clear logged reason if any check fails:
   - required columns present
   - debits equal credits in each file (tolerance 0.01)
   - every account in one file appears in the other (list the missing ones)
4. **Compare** by account: variance = current net − previous net (net = debit − credit). Flag an account if |variance| ≥ 10% of the previous balance **and** ≥ $5,000. Both thresholds live in one place (`lib/config.js`).
5. **AI step**: call the Anthropic Messages API once with all flagged lines (key from an environment variable, never hard-coded; use a current Claude model). For each line return JSON with `comment` (one plain-English sentence stating only what the numbers show, e.g. "Software expense is up $12,400 (31%) on last month") and `reason: "To be confirmed"`. The prompt must forbid inventing causes, suppliers or events. If the call fails or the JSON is invalid, fall back to a plain template comment and mark it "AI unavailable".
6. **Human review**: send an email through Mailpit listing the flagged lines and comments, with Approve and Reject links using the **Wait node resume URL**. Do nothing further until a decision. If rejected, log it and stop.
7. **Excel file** with two sheets: `Summary` (totals, number of accounts, number flagged, thresholds used) and `Flagged items` (account, previous, current, variance, variance %, comment, reason). Preferred: a small Code node using `exceljs` (set `NODE_FUNCTION_ALLOW_EXTERNAL`, install it in a custom n8n Dockerfile); use a helper script only if that proves simpler. Pick the simplest approach that works and explain the choice in the README.
8. **Email the Excel file** to a configurable recipient through Mailpit.
9. **Append one row per run** to `data/run_log.csv`: timestamp, submitter, flagged count, outcome (approved, rejected, failed validation), duration in seconds.

## 4. Deliverables and structure

```
month-end-variance-pack/
├── docker-compose.yml          # n8n (custom image) + Mailpit
├── Dockerfile                  # n8n + exceljs, NODE_FUNCTION_ALLOW_EXTERNAL
├── .env.example                # ANTHROPIC_API_KEY, thresholds, recipient, SMTP host
├── .gitignore                  # .env, data/run_log.csv, node_modules, n8n volumes
├── README.md
├── frontend/index.html
├── lib/
│   ├── parse.js                # rows from CSV/XLSX
│   ├── validate.js             # columns, balance (±0.01), missing accounts
│   ├── compare.js              # net, variance, flag
│   └── config.js               # PCT_THRESHOLD=0.10, ABS_THRESHOLD=5000
├── sample_data/
│   ├── generate.js             # seeded generator
│   └── *.csv                   # ~30 accounts each; see below
├── tests/*.test.js             # node:test, no extra dependencies
├── workflow/month_end_variance_pack.json   # importable; secrets only via credentials/env
└── data/.gitkeep               # run_log.csv created at runtime, gitignored
```

Sample data must include: **3 or 4 planted variances over the thresholds**, one balanced pair, one unbalanced file, and one file with a missing account.

Tests cover validation and comparison logic **outside n8n**. That logic stays in plain JavaScript functions in `lib/` that the n8n Code nodes also use (the Dockerfile copies or mounts `lib/` into the container).

README must contain: what it does; a Mermaid flow diagram; setup steps; how to run the tests; and a **"What was tested"** section stating exactly what was actually run and checked, and what was not. Claim nothing untested.

## 5. Rules

- Never put an API key, password or real company data in any file.
- Work in small steps. After each step, run what you can, then show the result before moving on.
- Make a **local git commit after each working step** with a clear message. **Do not push**; the owner pushes.
- If n8n node settings differ from expectations, check the running n8n instance and fix the workflow rather than guessing.

## 6. Agreed plan (one local commit per step)

1. **Scaffold**: `.gitignore`, `.env.example`, empty folders, stub README.
2. **Sample data**: generator plus ledgers; run it and show the planted variances.
3. **Core logic and tests**: `config`, `validate`, `compare`; run the tests.
4. **Docker**: Dockerfile and compose; bring up and confirm n8n and Mailpit are reachable.
5. **Workflow part 1**: webhook, parse, validate, compare, run log. Test with `curl` using the sample files, including failure paths.
6. **Workflow part 2**: AI comments with fallback. Test the fallback with no key; test live with the owner's key in `.env`.
7. **Workflow part 3**: Wait-node approval email, Excel build and send, reject path. Verify each in Mailpit (http://localhost:8025).
8. **Frontend**: `index.html`; check form submission against the webhook.
9. **README**: diagram, setup, test instructions, "What was tested".

## 7. Decisions already made

- Shared logic lives in `lib/`, required by both the n8n Code nodes and the tests, so the tested code is the code that runs.
- Parsing of CSV/XLSX is done by n8n's built-in "Extract From File" node; `lib/` receives rows.
- Tests use Node's built-in `node:test` (no `npm install` needed for tests).
- `data/run_log.csv` is append-only, written from a Code node into a bind-mounted `data/` folder.
- Delete the empty, untracked lowercase `readme.md` and replace it with `README.md`.
- The owner is happy to put their own Anthropic API key in `.env` for the live AI test (never committed).

## 8. Environment notes (machine 1, Windows 11)

- Docker CLI 29.8.0 and Compose v5.5.1 installed; Docker Desktop must be **running** (the daemon was off at first).
- **Node.js was not installed** on Windows. `winget install OpenJS.NodeJS.LTS` needs an admin prompt (it failed when cancelled). Alternatives: `winget install OpenJS.NodeJS.LTS --scope user`, `fnm`/`nvm-windows`, or Node inside WSL.
- Python was not installed on Windows (only the Microsoft Store shortcut). It is not required: use `npx serve frontend`.
- WSL Ubuntu has Python 3.14, Docker and git, but no Node.
- The git repo had no commits yet; branch `main`.

## 9. Starting on a new computer

Prerequisites: git, Docker Desktop (running), Node.js LTS, and an Anthropic API key (only for the live AI test).

1. Create a folder `month-end-variance-pack`, `git init`, and copy this file into it.
2. Open Claude Code in that folder and say: "Read project-detail.md and start at step 1 of the agreed plan. Show me the result after each step and commit locally after each one."
3. Put your key only in a local `.env` (copied from `.env.example`); it is gitignored.

## 10. Current status

Nothing built yet. Only the plan and this brief exist. Next action: install Node, then start step 1.
