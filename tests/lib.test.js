const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeRows, toNumber } = require('../lib/parse');
const { validate } = require('../lib/validate');
const { compare } = require('../lib/compare');

// Minimal CSV reader for the sample files (no quoted fields).
function load(name) {
  const [head, ...lines] = fs.readFileSync(path.join(__dirname, '../sample_data', name), 'utf8').trim().split('\n');
  const cols = head.split(',');
  return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])));
}
const rows = (name) => normalizeRows(load(name));

test('toNumber handles blanks, $ and commas, rejects junk', () => {
  assert.equal(toNumber(''), 0);
  assert.equal(toNumber('$1,234.50'), 1234.5);
  assert.throws(() => toNumber('abc'));
});

test('validate: balanced sample pair passes', () => {
  const r = validate(rows('tb_previous.csv'), rows('tb_current.csv'));
  assert.deepEqual(r, { ok: true, errors: [] });
});

test('validate: unbalanced file fails with difference', () => {
  const r = validate(rows('tb_previous.csv'), rows('tb_current_unbalanced.csv'));
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /^current: debits .* do not equal credits .*1234\.56/);
});

test('validate: tolerance of 0.01 is accepted, 0.02 is not', () => {
  const base = [{ account_code: '1', account_name: 'A', debit: 100, credit: 0 }, { account_code: '2', account_name: 'B', debit: 0, credit: 99.99 }];
  assert.equal(validate(base, base).ok, true);
  const off = [base[0], { ...base[1], credit: 99.98 }];
  assert.equal(validate(off, off).ok, false);
});

test('validate: missing account is listed by code and name', () => {
  const r = validate(rows('tb_previous.csv'), rows('tb_current_missing_account.csv'));
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /missing account\(s\) present in previous: 7200 Bank Charges/);
});

test('validate: extra account in current is reported', () => {
  const prev = rows('tb_previous.csv');
  const cur = rows('tb_current.csv');
  const r = validate(prev.slice(1), cur);
  assert.match(r.errors.join('|'), /previous: missing account\(s\) present in current: 1000 Cash/);
});

test('validate: missing required column', () => {
  const bad = load('tb_current.csv').map(({ credit, ...rest }) => rest);
  const r = validate(rows('tb_previous.csv'), bad);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /current: missing required column\(s\): credit/);
});

test('compare: flags exactly the four planted variances', () => {
  const { flagged } = compare(rows('tb_previous.csv'), rows('tb_current.csv'));
  assert.deepEqual(flagged.map((a) => a.account_code).sort(), ['1100', '6300', '6400', '6500']);
});

test('compare: variance and percentage are signed correctly', () => {
  const { accounts } = compare(rows('tb_previous.csv'), rows('tb_current.csv'));
  const ar = accounts.find((a) => a.account_code === '1100');
  assert.ok(ar.variance < 0);
  assert.ok(Math.abs(ar.variance_pct + 0.3) < 1e-6);
  const sw = accounts.find((a) => a.account_code === '6300');
  assert.ok(Math.abs(sw.variance_pct - 0.31) < 1e-3);
});

const acct = (code, d, c) => ({ account_code: code, account_name: code, debit: d, credit: c });

test('compare: needs BOTH thresholds', () => {
  // +50% but only $500 -> not flagged; +$6,000 but only 3% -> not flagged; +20% and $20,000 -> flagged
  const prev = [acct('a', 1000, 0), acct('b', 200000, 0), acct('c', 100000, 0)];
  const cur = [acct('a', 1500, 0), acct('b', 206000, 0), acct('c', 120000, 0)];
  assert.deepEqual(compare(prev, cur).flagged.map((a) => a.account_code), ['c']);
});

test('compare: exactly at both thresholds is flagged (>=)', () => {
  const prev = [acct('a', 50000, 0)];
  const cur = [acct('a', 55000, 0)]; // +5,000 = exactly 10%
  assert.equal(compare(prev, cur).flagged.length, 1);
});

test('compare: net uses debit - credit, so credit-side accounts work', () => {
  const prev = [acct('r', 0, 100000)];
  const cur = [acct('r', 0, 130000)];
  const [a] = compare(prev, cur).accounts;
  assert.equal(a.previous, -100000);
  assert.equal(a.current, -130000);
  assert.equal(a.variance, -30000);
  assert.equal(a.flagged, true);
});

test('compare: previous balance of zero uses absolute threshold only', () => {
  const [a] = compare([acct('n', 0, 0)], [acct('n', 6000, 0)]).accounts;
  assert.equal(a.variance_pct, null);
  assert.equal(a.flagged, true);
  assert.equal(compare([acct('n', 0, 0)], [acct('n', 4000, 0)]).flagged.length, 0);
});

test('compare: threshold overrides are respected', () => {
  const prev = rows('tb_previous.csv');
  const cur = rows('tb_current.csv');
  assert.equal(compare(prev, cur, { absThreshold: 1e9 }).flagged.length, 0);
});

const { HEADER, runLogLine } = require('../lib/runlog');

test('runlog: plain line, quoting and formula-injection guard', () => {
  assert.equal(HEADER, 'timestamp,submitter,flagged_count,outcome,duration_seconds');
  assert.equal(
    runLogLine({ timestamp: '2026-01-01T00:00:00.000Z', submitter: 'a@b.com', flaggedCount: 4, outcome: 'approved', durationSeconds: 12.3 }),
    '2026-01-01T00:00:00.000Z,a@b.com,4,approved,12.3'
  );
  assert.equal(runLogLine({ timestamp: 't', submitter: 'Smith, Jo "JJ"', flaggedCount: 0, outcome: 'failed validation', durationSeconds: 1 }), 't,"Smith, Jo ""JJ""",0,failed validation,1');
  assert.match(runLogLine({ timestamp: 't', submitter: '=HYPERLINK("x")', flaggedCount: 0, outcome: 'x', durationSeconds: 1 }), /^t,"'=HYPERLINK/);
});

test('index re-exports everything the Code nodes use', () => {
  const lib = require('../lib');
  for (const k of ['normalizeRows', 'validate', 'compare', 'runLogLine', 'HEADER', 'PCT_THRESHOLD']) assert.ok(k in lib, k);
});

const ai = require('../lib/ai');
const flaggedSample = () => compare(rows('tb_previous.csv'), rows('tb_current.csv')).flagged;
const apiReply = (text) => ({ content: [{ type: 'text', text }] });

test('ai: template comment states direction, dollars and percent only', () => {
  const f = flaggedSample();
  const sw = f.find((l) => l.account_code === '6300');
  assert.match(ai.templateComment(sw), /^Software Subscriptions is up \$12,166 \(31%\) on last month$/);
  const ar = f.find((l) => l.account_code === '1100');
  assert.match(ai.templateComment(ar), /^Accounts Receivable is down \$63,351 \(30%\) on last month$/);
});

test('ai: prompt forbids inventing causes and request carries the numbers', () => {
  assert.match(ai.SYSTEM_PROMPT, /Do NOT invent or suggest causes, reasons, suppliers/);
  const req = ai.buildRequest(flaggedSample(), 'm');
  assert.equal(req.model, 'm');
  assert.match(req.messages[0].content, /"account_code":"6300"/);
});

test('ai: valid reply is used; reason is forced to "To be confirmed"', () => {
  const f = flaggedSample();
  const reply = apiReply(JSON.stringify(f.map((l) => ({ account_code: l.account_code, comment: `c ${l.account_code}`, reason: 'Supplier price rise' }))));
  const out = ai.applyComments(f, reply);
  assert.ok(out.every((l) => l.ai_status === 'AI' && l.reason === 'To be confirmed' && l.comment === `c ${l.account_code}`));
});

test('ai: code-fenced JSON is accepted', () => {
  const f = flaggedSample();
  const body = '```json\n' + JSON.stringify(f.map((l) => ({ account_code: l.account_code, comment: 'x' }))) + '\n```';
  assert.equal(ai.applyComments(f, apiReply(body))[0].ai_status, 'AI');
});

test('ai: invalid JSON, missing line, API error or no response all fall back', () => {
  const f = flaggedSample();
  const partial = apiReply(JSON.stringify([{ account_code: f[0].account_code, comment: 'only one' }]));
  for (const bad of [apiReply('not json'), partial, apiReply('{"a":1}'), { error: { type: 'authentication_error' } }, undefined, null]) {
    const out = ai.applyComments(f, bad);
    assert.equal(out.length, f.length);
    assert.ok(out.every((l) => l.ai_status === 'AI unavailable' && l.reason === 'To be confirmed' && /on last month$/.test(l.comment)));
  }
});

const report = require('../lib/report');

test('report: totals sums debits and credits', () => {
  const t = report.totals(rows('tb_current.csv'));
  assert.equal(t.debit, t.credit);
});

test('report: review email escapes AI text and carries both links', () => {
  const f = [{ account_code: '1', account_name: 'A<b>', variance: -5000, variance_pct: -0.1, comment: '<script>x</script>', ai_status: 'AI unavailable' }];
  const html = report.reviewEmailHtml({ flagged: f, submitter: 'a&b', approveUrl: 'http://x/?decision=approve', rejectUrl: 'http://x/?decision=reject' });
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /decision=approve/);
  assert.match(html, /decision=reject/);
  assert.match(html, /AI unavailable/);
  assert.match(html, /-\$5,000\.00/);
});

test('report: sheet rows have expected shape', () => {
  const f = ai.applyComments(flaggedSample(), undefined);
  const fr = report.flaggedRows(f);
  assert.equal(fr.length, 4);
  assert.equal(fr[0].length, report.FLAGGED_HEADER.length);
  const s = report.summaryRows({ submitter: 's', generatedAt: 't', accountCount: 30, flaggedCount: 4, thresholds: { pct: 0.1, abs: 5000 }, totals: { previous: { debit: 1, credit: 1 }, current: { debit: 2, credit: 2 } }, aiStatus: 'AI unavailable' });
  assert.deepEqual(s.find((r) => r[0] === 'Accounts flagged'), ['Accounts flagged', 4]);
  assert.equal(s.find((r) => r[0] === 'Comment source')[1], 'Template (AI unavailable)');
});

test('report: withQuery handles URLs with and without an existing query string', () => {
  assert.equal(report.withQuery('http://h/p', 'decision', 'approve'), 'http://h/p?decision=approve');
  assert.equal(report.withQuery('http://h/p?signature=abc', 'decision', 'reject'), 'http://h/p?signature=abc&decision=reject');
});
