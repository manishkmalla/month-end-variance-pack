// Seeded generator for synthetic trial balances. Run: node sample_data/generate.js
// Output is deterministic. All data is fictional.
const fs = require('node:fs');
const path = require('node:path');

const SEED = 20260101;
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
const round2 = (n) => Math.round(n * 100) / 100;

// [code, name, side, base balance]. "D" = normal debit, "C" = normal credit.
const ACCOUNTS = [
  ['1000', 'Cash', 'D', 480000], // balancing account (see below)
  ['1100', 'Accounts Receivable', 'D', 210000],
  ['1200', 'Inventory', 'D', 150000],
  ['1300', 'Prepaid Expenses', 'D', 32000],
  ['1500', 'Equipment', 'D', 260000],
  ['1590', 'Accumulated Depreciation', 'C', 90000],
  ['2000', 'Accounts Payable', 'C', 140000],
  ['2100', 'Accrued Liabilities', 'C', 48000],
  ['2200', 'Deferred Revenue', 'C', 36000],
  ['2500', 'Long-term Debt', 'C', 250000],
  ['3000', 'Share Capital', 'C', 300000],
  ['3100', 'Retained Earnings', 'C', 180000],
  ['4000', 'Product Revenue', 'C', 620000],
  ['4100', 'Service Revenue', 'C', 240000],
  ['4900', 'Other Income', 'C', 12000],
  ['5000', 'Cost of Goods Sold', 'D', 330000],
  ['6000', 'Salaries and Wages', 'D', 210000],
  ['6100', 'Rent', 'D', 36000],
  ['6200', 'Utilities', 'D', 9500],
  ['6300', 'Software Subscriptions', 'D', 40000],
  ['6400', 'Marketing', 'D', 64000],
  ['6500', 'Professional Fees', 'D', 28000],
  ['6600', 'Travel and Entertainment', 'D', 18000],
  ['6700', 'Insurance', 'D', 14000],
  ['6800', 'Office Supplies', 'D', 6200],
  ['6900', 'Repairs and Maintenance', 'D', 11000],
  ['7000', 'Depreciation Expense', 'D', 15000],
  ['7100', 'Interest Expense', 'D', 10500],
  ['7200', 'Bank Charges', 'D', 1800],
  ['8000', 'Income Tax Expense', 'D', 42000],
];

// Net = debit - credit, signed by normal side.
const sign = (side) => (side === 'D' ? 1 : -1);

// Previous month: base balances with small random drift.
function buildPrevious() {
  const nets = {};
  for (const [code, , side, base] of ACCOUNTS) {
    nets[code] = round2(sign(side) * base * (0.97 + rand() * 0.06));
  }
  return nets;
}

// Current month: drift of +/-4% everywhere (below the 10% threshold), then planted variances.
function buildCurrent(prev, planted) {
  const nets = {};
  for (const code of Object.keys(prev)) {
    nets[code] = round2(prev[code] * (0.96 + rand() * 0.08));
  }
  for (const [code, factor] of Object.entries(planted)) nets[code] = round2(prev[code] * factor);
  return nets;
}

// Force the ledger to balance by setting Cash (large account, so its own variance stays small).
function balanceToCash(nets) {
  const others = Object.entries(nets).filter(([c]) => c !== '1000').reduce((s, [, v]) => s + v, 0);
  nets['1000'] = round2(-others);
  return nets;
}

function toRows(nets) {
  return ACCOUNTS.map(([code, name]) => {
    const n = nets[code];
    return { account_code: code, account_name: name, debit: n > 0 ? n : 0, credit: n < 0 ? -n : 0 };
  });
}

function toCsv(rows) {
  const lines = ['account_code,account_name,debit,credit'];
  for (const r of rows) lines.push(`${r.account_code},${r.account_name},${r.debit.toFixed(2)},${r.credit.toFixed(2)}`);
  return lines.join('\n') + '\n';
}

// Planted variances: multiplier on previous month's balance. All >= 10% and >= $5,000.
const PLANTED = {
  6300: 1.31, // Software Subscriptions +31%
  6400: 1.45, // Marketing +45%
  1100: 0.7, //  Accounts Receivable -30%
  6500: 1.5, //  Professional Fees +50%
};

const prev = balanceToCash(buildPrevious());
const curNets = balanceToCash(buildCurrent(prev, PLANTED));

const previousRows = toRows(prev);
const currentRows = toRows(curNets);

// Unbalanced: bump one debit by $1,234.56 so debits != credits.
const unbalancedRows = currentRows.map((r) => ({ ...r }));
unbalancedRows.find((r) => r.account_code === '6800').debit = round2(unbalancedRows.find((r) => r.account_code === '6800').debit + 1234.56);

// Missing account: drop "Bank Charges" (7200) from the current file (still balanced is not required; it just must be missing).
// Rebalance via Cash so only the missing-account check fires.
const missingNets = { ...curNets };
delete missingNets['7200'];
const missingRows = toRows({ ...missingNets, 7200: 0 }).filter((r) => r.account_code !== '7200');
{
  const d = missingRows.reduce((s, r) => s + r.debit, 0);
  const c = missingRows.reduce((s, r) => s + r.credit, 0);
  const cash = missingRows.find((r) => r.account_code === '1000');
  const net = round2(cash.debit - cash.credit - (d - c));
  cash.debit = net > 0 ? net : 0;
  cash.credit = net < 0 ? -net : 0;
}

const out = __dirname;
const files = {
  'tb_previous.csv': previousRows,
  'tb_current.csv': currentRows,
  'tb_current_unbalanced.csv': unbalancedRows,
  'tb_current_missing_account.csv': missingRows,
};
for (const [name, rows] of Object.entries(files)) fs.writeFileSync(path.join(out, name), toCsv(rows));

// Report
const tot = (rows) => ({
  debit: round2(rows.reduce((s, r) => s + r.debit, 0)),
  credit: round2(rows.reduce((s, r) => s + r.credit, 0)),
});
console.log('Files written to', out);
for (const [name, rows] of Object.entries(files)) {
  const t = tot(rows);
  console.log(`  ${name.padEnd(34)} ${String(rows.length).padStart(2)} accounts  debit ${t.debit.toFixed(2)}  credit ${t.credit.toFixed(2)}  diff ${round2(t.debit - t.credit).toFixed(2)}`);
}
console.log('\nPlanted variances (tb_previous -> tb_current):');
for (const code of Object.keys(PLANTED)) {
  const name = ACCOUNTS.find((a) => a[0] === code)[1];
  const v = curNets[code] - prev[code];
  console.log(`  ${code} ${name.padEnd(24)} ${prev[code].toFixed(2).padStart(12)} -> ${curNets[code].toFixed(2).padStart(12)}  var ${v.toFixed(2).padStart(11)} (${((v / Math.abs(prev[code])) * 100).toFixed(1)}%)`);
}
console.log('\nAll other accounts exceeding both thresholds (should be none):');
let extra = 0;
for (const code of Object.keys(prev)) {
  if (PLANTED[code]) continue;
  const v = curNets[code] - prev[code];
  if (Math.abs(v) >= 0.1 * Math.abs(prev[code]) && Math.abs(v) >= 5000) { extra++; console.log('  ', code, v.toFixed(2)); }
}
if (!extra) console.log('  none');
