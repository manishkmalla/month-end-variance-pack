const { BALANCE_TOLERANCE, REQUIRED_COLUMNS } = require('./config');

const round2 = (n) => Math.round(n * 100) / 100;

// Check raw rows (before normalisation) have the required columns.
function missingColumns(rows) {
  if (!rows.length) return [...REQUIRED_COLUMNS];
  return REQUIRED_COLUMNS.filter((c) => !(c in rows[0]));
}

// Returns { ok, errors: string[] }. Rows must be normalised (numeric debit/credit)
// except for the column check, which is done on whatever it is given.
function validate(previous, current) {
  const errors = [];
  const files = { previous, current };

  for (const [label, rows] of Object.entries(files)) {
    const missing = missingColumns(rows);
    if (missing.length) errors.push(`${label}: missing required column(s): ${missing.join(', ')}`);
  }
  if (errors.length) return { ok: false, errors }; // can't check further

  for (const [label, rows] of Object.entries(files)) {
    const debit = rows.reduce((s, r) => s + Number(r.debit), 0);
    const credit = rows.reduce((s, r) => s + Number(r.credit), 0);
    const diff = round2(debit - credit);
    if (Math.abs(diff) > BALANCE_TOLERANCE + 1e-9) {
      errors.push(`${label}: debits (${round2(debit).toFixed(2)}) do not equal credits (${round2(credit).toFixed(2)}); difference ${diff.toFixed(2)}`);
    }
  }

  const prevCodes = new Set(previous.map((r) => r.account_code));
  const curCodes = new Set(current.map((r) => r.account_code));
  const nameOf = (rows, code) => rows.find((r) => r.account_code === code)?.account_name ?? '';
  const missingInCurrent = [...prevCodes].filter((c) => !curCodes.has(c));
  const missingInPrevious = [...curCodes].filter((c) => !prevCodes.has(c));
  if (missingInCurrent.length) {
    errors.push(`current: missing account(s) present in previous: ${missingInCurrent.map((c) => `${c} ${nameOf(previous, c)}`.trim()).join(', ')}`);
  }
  if (missingInPrevious.length) {
    errors.push(`previous: missing account(s) present in current: ${missingInPrevious.map((c) => `${c} ${nameOf(current, c)}`.trim()).join(', ')}`);
  }

  return { ok: errors.length === 0, errors };
}

module.exports = { validate, missingColumns };
