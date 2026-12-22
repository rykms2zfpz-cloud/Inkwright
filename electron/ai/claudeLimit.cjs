// Claude's usage limit (ADR 065): recognise it in what Claude Code says, read when it resets, and wait for that.
// The wording comes from https://code.claude.com/docs/en/errors ("You've hit your session limit · resets 3:45pm").
// A server that is only busy is not a plan limit and must not make a run wait for hours.

const MINUTE = 60000;
const UNKNOWN = 30 * MINUTE;   // how long to wait when Claude doesn't say when the limit resets
const JUST_NOW = 10 * MINUTE;  // a clock time this little in the past has just reset; it doesn't mean tomorrow
const SLOT = 30000;            // the clock is looked at this often, so a PC that was asleep goes on at once

const NOT_LIMIT = /not your usage limit|required for 1M context/i;
const LIMIT = /\b(?:hit|reached) your\b.{0,40}\b(?:limit|budget)\b|\blimit reached\b|\busage limit\b|\brate limit\b|\bout of usage credits\b|\busage credits ran out\b|\bcredit balance is too low\b/i;

/** @param {unknown} msg */
const isLimit = msg => { const m = String(msg || ''); return LIMIT.test(m) && !NOT_LIMIT.test(m); };

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** When the limit resets (ms), or null when the message doesn't say. Clock times are this PC's. @param {unknown} msg @param {number} [now] @returns {number | null} */
function resetAt(msg, now = Date.now()) {
  const m = String(msg || '');
  const epoch = m.match(/limit reached\|(\d{10})\b/i);
  if (epoch) return Number(epoch[1]) * 1000;
  const date = m.match(/\bresets\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/i);
  if (date) {   // a spend limit: 00:00 UTC on that day
    const month = MONTHS.indexOf(String(date[1]).toLowerCase()), year = new Date(now).getUTCFullYear();
    const t = Date.UTC(year, month, Number(date[2]));
    return t < now - 24 * 60 * MINUTE ? Date.UTC(year + 1, month, Number(date[2])) : t;
  }
  const clock = m.match(/\bresets\s+(?:at\s+)?(?:(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (!clock) return null;
  const d = new Date(now);
  d.setHours((Number(clock[2]) % 12) + (String(clock[4]).toLowerCase() === 'pm' ? 12 : 0), Number(clock[3] || 0), 0, 0);
  if (clock[1]) d.setDate(d.getDate() + (DAYS.indexOf(clock[1].toLowerCase()) - d.getDay() + 7) % 7);
  if (d.getTime() < now - JUST_NOW) d.setDate(d.getDate() + (clock[1] ? 7 : 1));
  return d.getTime();
}

/** When to ask Claude again. @param {number | null | undefined} reset @param {number} [now] */
const nextTry = (reset, now = Date.now()) => (reset ? Math.max(reset, now) + MINUTE : now + UNKNOWN);

/** "15:45", or "Mon 15:45" on another day. @param {number} t @param {number} [now] */
function when(t, now = Date.now()) {
  const d = new Date(t);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

/** The error a call at the limit fails with. @param {unknown} msg */
function limitError(msg) {
  const reset = resetAt(msg);
  return Object.assign(new Error(`Your Claude plan’s usage limit is reached. It resets ${reset ? `at ${when(reset)}` : 'after a while'}; try again later, or switch to Ollama in Settings.`), { code: 'CLAUDE_LIMIT', resetAt: reset });
}

/**
 * Waits until `until`, or until `choice` resolves (the author picked something else) or `signal` aborts.
 * @param {{ until: number, signal?: AbortSignal | undefined, choice?: Promise<string>, now?: () => number, sleep?: (ms: number) => Promise<void> }} o
 * @returns {Promise<string>} 'again', or what was chosen
 */
async function wait({ until, signal, choice, now = Date.now, sleep }) {
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  const nap = sleep || (ms => new Promise(res => { timer = setTimeout(res, ms); }));
  /** @type {string | null} */
  let chosen = null;
  /** @type {() => void} */
  let wake = () => {};
  const woken = new Promise(res => { wake = () => res(undefined); });
  signal?.addEventListener('abort', wake, { once: true });
  choice?.then(c => { chosen = c; wake(); });
  try {
    while (!signal?.aborted && !chosen && now() < until) await Promise.race([nap(Math.min(SLOT, until - now())), woken]);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', wake); }
  if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
  return chosen || 'again';
}

module.exports = { isLimit, resetAt, nextTry, when, limitError, wait };
