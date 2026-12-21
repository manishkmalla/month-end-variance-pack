// One CSV line per run. Appended by a Code node to data/run_log.csv.
const HEADER = 'timestamp,submitter,flagged_count,outcome,duration_seconds';
const OUTCOMES = ['approved', 'rejected', 'failed validation', 'failed'];

function csvField(v) {
  let s = String(v ?? '');
  // Neutralise spreadsheet formula injection from user-supplied text.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function runLogLine({ timestamp, submitter, flaggedCount, outcome, durationSeconds }) {
  return [timestamp, submitter, flaggedCount, outcome, durationSeconds].map(csvField).join(',');
}

module.exports = { HEADER, OUTCOMES, csvField, runLogLine };
