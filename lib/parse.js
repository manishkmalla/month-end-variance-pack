// Row normalisation. File parsing itself is done by n8n's "Extract From File" node;
// this turns its rows (strings or numbers) into clean typed rows.
function toNumber(v) {
  if (v === null || v === undefined || String(v).trim() === '') return 0;
  const n = Number(String(v).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n)) throw new Error(`Not a number: "${v}"`);
  return n;
}

function normalizeRows(rows) {
  return rows.map((r) => ({
    account_code: String(r.account_code ?? '').trim(),
    account_name: String(r.account_name ?? '').trim(),
    debit: toNumber(r.debit),
    credit: toNumber(r.credit),
  }));
}

module.exports = { toNumber, normalizeRows };
