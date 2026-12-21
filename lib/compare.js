const { PCT_THRESHOLD, ABS_THRESHOLD } = require('./config');

const round2 = (n) => Math.round(n * 100) / 100;
const net = (r) => Number(r.debit) - Number(r.credit);

// Assumes validate() passed (same account set in both files).
// variance = current net - previous net; flag if |variance| >= pct * |previous net| AND >= abs.
function compare(previous, current, opts = {}) {
  const pctT = opts.pctThreshold ?? PCT_THRESHOLD;
  const absT = opts.absThreshold ?? ABS_THRESHOLD;
  const prevByCode = new Map(previous.map((r) => [r.account_code, r]));

  const accounts = current.map((c) => {
    const p = prevByCode.get(c.account_code);
    const prevNet = round2(net(p));
    const curNet = round2(net(c));
    const variance = round2(curNet - prevNet);
    const variancePct = prevNet === 0 ? null : variance / Math.abs(prevNet);
    const overPct = prevNet === 0 ? variance !== 0 : Math.abs(variance) >= pctT * Math.abs(prevNet) - 1e-9;
    const flagged = overPct && Math.abs(variance) >= absT - 1e-9;
    return { account_code: c.account_code, account_name: c.account_name, previous: prevNet, current: curNet, variance, variance_pct: variancePct, flagged };
  });

  return {
    accounts,
    flagged: accounts.filter((a) => a.flagged),
    thresholds: { pct: pctT, abs: absT },
  };
}

module.exports = { compare };
