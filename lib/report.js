// Pure data shaping for the review email and the Excel report. No I/O, so it is unit-testable.
// The Excel file itself is written by an n8n Code node using exceljs.
const round2 = (n) => Math.round(n * 100) / 100;

function totals(rows) {
  return {
    debit: round2(rows.reduce((s, r) => s + Number(r.debit), 0)),
    credit: round2(rows.reduce((s, r) => s + Number(r.credit), 0)),
  };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Append a query parameter to a URL that may already have a query string (the Wait resume URL does).
function withQuery(url, key, value) {
  return url + (url.includes('?') ? '&' : '?') + encodeURIComponent(key) + '=' + encodeURIComponent(value);
}

const money = (n) => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v) => (v === null || v === undefined ? 'n/a' : (v * 100).toFixed(1) + '%');

function reviewEmailHtml({ flagged, submitter, approveUrl, rejectUrl }) {
  const rowsHtml = flagged
    .map(
      (l) => `<tr><td>${escapeHtml(l.account_code)} ${escapeHtml(l.account_name)}</td><td align="right">${money(l.variance)}</td><td align="right">${pct(l.variance_pct)}</td><td>${escapeHtml(l.comment)}${l.ai_status === 'AI' ? '' : ' <em>(AI unavailable)</em>'}</td></tr>`
    )
    .join('');
  return `<p>Month-end variance review requested by ${escapeHtml(submitter)}.</p>
<p>${flagged.length} line(s) flagged. Reasons are <strong>To be confirmed</strong>.</p>
<table border="1" cellpadding="6" cellspacing="0"><tr><th>Account</th><th>Variance</th><th>%</th><th>Comment</th></tr>${rowsHtml}</table>
<p><a href="${escapeHtml(approveUrl)}">Approve</a> &nbsp;|&nbsp; <a href="${escapeHtml(rejectUrl)}">Reject</a></p>`;
}

// Rows for the two sheets.
function summaryRows({ submitter, generatedAt, accountCount, flaggedCount, thresholds, totals: t, aiStatus }) {
  return [
    ['Submitted by', submitter],
    ['Generated (UTC)', generatedAt],
    ['Accounts compared', accountCount],
    ['Accounts flagged', flaggedCount],
    ['Previous month total debits', t.previous.debit],
    ['Previous month total credits', t.previous.credit],
    ['Current month total debits', t.current.debit],
    ['Current month total credits', t.current.credit],
    ['Threshold: percentage of previous balance', thresholds.pct],
    ['Threshold: absolute amount ($)', thresholds.abs],
    ['Comment source', aiStatus === 'AI' ? 'AI drafted' : 'Template (AI unavailable)'],
  ];
}

const FLAGGED_HEADER = ['Account', 'Previous', 'Current', 'Variance', 'Variance %', 'Comment', 'Reason', 'Comment source'];

function flaggedRows(flagged) {
  return flagged.map((l) => [
    `${l.account_code} ${l.account_name}`,
    l.previous,
    l.current,
    l.variance,
    l.variance_pct, // fraction; formatted as % in the sheet
    l.comment,
    l.reason,
    l.ai_status === 'AI' ? 'AI' : 'AI unavailable',
  ]);
}

module.exports = { withQuery, totals, escapeHtml, reviewEmailHtml, summaryRows, FLAGGED_HEADER, flaggedRows };
