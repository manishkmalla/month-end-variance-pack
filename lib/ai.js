// AI comment drafting: request building, response checking, and the plain-template fallback.
// The HTTP call itself is made by an n8n HTTP Request node; these functions have no I/O.
const REASON = 'To be confirmed';

const SYSTEM_PROMPT = [
  'You write one-line variance comments for a month-end finance review.',
  'For each line, write ONE plain-English sentence that states only what the numbers show: the account, the direction, the dollar change and the percentage change versus last month.',
  'Do NOT invent or suggest causes, reasons, suppliers, customers, projects or events. Do NOT speculate. Use only the figures provided.',
  'Round dollars to whole numbers and percentages to the nearest whole percent.',
  'Reply with ONLY a JSON array, no prose and no code fences, in this form: [{"account_code":"6300","comment":"..."}]',
  'Include exactly one object per input line, using the same account_code.',
].join(' ');

const usd = (n) => '$' + Math.round(Math.abs(n)).toLocaleString('en-US');
const pctText = (l) => (l.variance_pct === null || l.variance_pct === undefined ? null : `${Math.abs(l.variance_pct * 100).toFixed(0)}%`);

// Deterministic comment used when the AI is unavailable.
function templateComment(l) {
  const dir = l.variance >= 0 ? 'up' : 'down';
  const pct = pctText(l);
  return `${l.account_name} is ${dir} ${usd(l.variance)}${pct ? ` (${pct})` : ''} on last month`;
}

function buildRequest(flagged, model) {
  const lines = flagged.map((l) => ({
    account_code: l.account_code,
    account_name: l.account_name,
    previous_balance: l.previous,
    current_balance: l.current,
    variance: l.variance,
    variance_percent: l.variance_pct === null ? null : Math.round(l.variance_pct * 1000) / 10,
  }));
  return {
    model,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: 'Flagged lines (JSON):\n' + JSON.stringify(lines) }],
  };
}

function extractJson(text) {
  const t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(t);
}

// apiResponse: the parsed JSON body of the Messages API, or anything else (error object, undefined).
// Returns one entry per flagged line. If anything is wrong, ALL lines use the template.
function applyComments(flagged, apiResponse) {
  const fallback = () => flagged.map((l) => ({ ...l, comment: templateComment(l), reason: REASON, ai_status: 'AI unavailable' }));
  try {
    const text = apiResponse && Array.isArray(apiResponse.content) && apiResponse.content.find((c) => c.type === 'text')?.text;
    if (!text) return fallback();
    const arr = extractJson(text);
    if (!Array.isArray(arr)) return fallback();
    const byCode = new Map(arr.map((o) => [String(o && o.account_code), o && o.comment]));
    const out = flagged.map((l) => {
      const c = byCode.get(l.account_code);
      if (typeof c !== 'string' || !c.trim()) throw new Error('missing comment for ' + l.account_code);
      return { ...l, comment: c.trim(), reason: REASON, ai_status: 'AI' };
    });
    return out;
  } catch {
    return fallback();
  }
}

module.exports = { REASON, SYSTEM_PROMPT, templateComment, buildRequest, applyComments };
