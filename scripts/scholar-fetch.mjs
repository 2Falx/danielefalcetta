#!/usr/bin/env node
/**
 * Google Scholar citation count for the Research page, read at build time in CI.
 *
 * Runs in its own step of .github/workflows/deploy.yml, before `astro build`.
 * It reads the public profile at most once and writes src/data/scholar.json,
 * which the site imports. The file is only changed inside the runner: nothing
 * is ever committed. The build publishes the same record at /scholar.json, and
 * the next run reads it back as the "last good" value.
 *
 * Order of sources:
 *   1. a fresh read of the profile, if robots.txt allows it (RFC 9309, longest
 *      match) and the page passes validation;
 *   2. otherwise the newer valid record of the live copy
 *      (https://2falx.github.io/danielefalcetta/scholar.json) and the committed
 *      baseline (src/data/scholar.json);
 *   3. otherwise exit 1 (only possible with a corrupt baseline).
 *
 * Politeness and Google's terms: robots.txt is checked before every profile
 * request, the User-Agent is honest, there are no retries, cookies or
 * proxies, and a captcha, 429 or 5xx stops the read. On push builds, a last
 * good value younger than 6 days is reused without contacting Scholar.
 *
 * Alarms (GitHub emails the person who last edited the cron):
 *   - a drop of more than 10% (or a jump above 3x + 100) is held back: the
 *     published value stays. On scheduled and manual runs this fails the step
 *     with an ::error::; re-run the workflow with "Accept a big change in the
 *     Google Scholar count" (input accept_drop) ticked to publish the new value.
 *     Push builds only warn.
 *   - on scheduled runs, a value more than 30 days old fails the step.
 *
 * Zero dependencies (Node >= 22). Local use, from the repo root:
 *   node scripts/scholar-fetch.mjs --dry-run      # real read, prints the result, writes nothing
 *   node scripts/scholar-fetch.mjs                # same, and refreshes the committed baseline
 *   options: --html <saved page>  --live <url|file>  --baseline <file>  --out <file>  --today YYYY-MM-DD
 * If the corporate proxy ever breaks Node's TLS: node --use-system-ca scripts/scholar-fetch.mjs
 * (never turn certificate verification off).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const USER = '4LHNCl0AAAAJ';
export const ORIGIN = 'https://scholar.google.com';
export const PROFILE_PATH = `/citations?user=${USER}&hl=en`; // robots.txt: Allow: /citations?user=
export const ROBOTS_URL = `${ORIGIN}/robots.txt`;
export const LIVE_URL = 'https://2falx.github.io/danielefalcetta/scholar.json';
/** Product token for robots.txt groups; no group names it, so the `*` group applies. */
export const UA_TOKEN = 'site-build';
export const USER_AGENT = `${UA_TOKEN}/1.0 (static site build; reads one public profile every two or three days)`;
export const MAX_DROP = 0.1; // drops up to 10% are published automatically
export const REUSE_DAYS = 6; // push builds reuse a last good value younger than this
export const STALE_DAYS = 30; // scheduled runs fail when the value in use is older than this

const BASELINE = fileURLToPath(new URL('../src/data/scholar.json', import.meta.url));
const CAPTCHA = /gs_captcha|unusual traffic|not a robot|Verifying/i;

/** A read that was rejected; the last good value is used instead. */
export class ReadError extends Error {}
/** A valid read that differs too much from the last good value. */
export class HeldChange extends Error {
  constructor(kind, message, { from, to, pct }) {
    super(message);
    Object.assign(this, { kind, from, to, pct });
  }
}

// ---------------------------------------------------------------- dates

/** Calendar date in Rome (the site's audience), as YYYY-MM-DD. */
export function romeDate(now) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

export const ageDays = (fetchedAt, today) => Math.round((Date.parse(today) - Date.parse(fetchedAt)) / 86_400_000);

// ---------------------------------------------------------------- robots.txt (RFC 9309)

/** A robots.txt path pattern as a regex: `*` is any sequence, a final `$` anchors the end. */
const ruleRegex = (pattern) => {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`);
};

/**
 * Percent-encoding normalisation (RFC 9309 2.2.2): decode unreserved characters only.
 * Reserved ones such as '@' stay encoded, which is why Scholar lists both `*@` and `*%40`.
 */
const norm = (s) =>
  s.replace(/%([0-9a-f]{2})/gi, (m, h) => {
    const c = String.fromCharCode(parseInt(h, 16));
    return /[A-Za-z0-9\-._~]/.test(c) ? c : m.toUpperCase();
  });

/**
 * Whether robots.txt allows `pathAndQuery` for `token`. Groups for the token
 * (case-insensitive) are merged; if none, the `*` groups. The rule with the
 * longest pattern wins; on a tie, Allow wins. Empty rules match nothing.
 * (Python's urllib.robotparser uses the first match and would wrongly deny
 * the profile URL here.)
 */
export function robotsAllows(robotsTxt, pathAndQuery, token = UA_TOKEN) {
  const groups = [];
  let current = null;
  let inAgents = false;
  for (const raw of robotsTxt.split(/\r\n|\r|\n/)) {
    const m = raw.replace(/#.*$/, '').trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!inAgents) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      inAgents = true;
    } else if (key === 'allow' || key === 'disallow') {
      inAgents = false;
      if (current && value) current.rules.push({ allow: key === 'allow', pattern: norm(value) });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(token.toLowerCase()));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  const target = norm(pathAndQuery);
  let best = null;
  for (const r of rules) {
    if (!ruleRegex(r.pattern).test(target)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

// ---------------------------------------------------------------- parse and validate

const text = (s) =>
  s
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&amp;/g, '&')
    .trim();

const int = (s) => {
  const t = text(s).replace(/[,.\s ]/g, ''); // "1,234" (hl=en)
  if (!/^\d{1,7}$/.test(t)) throw new ReadError(`not an integer: "${text(s).slice(0, 20)}"`);
  return Number(t);
};

/**
 * Reads the "All" column of the stats table (required) and the per-year histogram (optional: the page shows
 * only the total, so a missing or unreadable chart does not fail the read; it is kept in the record when present).
 * Throws ReadError.
 */
export function parseProfile(html, fetchedAt) {
  if (typeof html !== 'string' || html.trim() === '') throw new ReadError('empty page');
  if (html.length > 3_000_000) throw new ReadError('page too large');
  const table = /<table id="gsc_rsb_st">([\s\S]*?)<\/table>/.exec(html);
  // Captcha words are looked for only without the stats table, so a paper titled "Verifying ..." cannot trip it.
  if (!table && CAPTCHA.test(html)) throw new ReadError('captcha page');
  if (!html.includes(`user=${USER}`)) throw new ReadError('not the expected profile');
  if (!table) throw new ReadError('stats table #gsc_rsb_st not found (markup changed?)');

  const heads = [...table[1].matchAll(/<th class="gsc_rsb_sth">([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
  if (heads[1] !== 'All') throw new ReadError(`first column is "${heads[1] ?? ''}", not "All"`);
  const rows = {};
  for (const tr of table[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const label = /<td class="gsc_rsb_sc1">([\s\S]*?)<\/td>/.exec(tr[1]);
    const cells = [...tr[1].matchAll(/<td class="gsc_rsb_std">([\s\S]*?)<\/td>/g)].map((m) => int(m[1]));
    if (label && cells.length === 2) rows[text(label[1])] = cells;
  }
  for (const k of ['Citations', 'h-index', 'i10-index']) if (!rows[k]) throw new ReadError(`row "${k}" not found`);
  if (rows.Citations[1] > rows.Citations[0]) throw new ReadError('recent citations exceed all citations');

  const record = {
    schema: 1,
    source: 'Google Scholar',
    profileUrl: ORIGIN + PROFILE_PATH,
    fetchedAt,
    citations: rows.Citations[0],
    hIndex: rows['h-index'][0],
    i10Index: rows['i10-index'][0],
  };
  const perYear = parseHistogram(html);
  return perYear ? { ...record, perYear } : record;
}

/**
 * Per-year histogram, or null if it is missing or unreadable. Years are in <span class="gsc_g_t">, bars are
 * <a class="gsc_g_a" ... z-index:N> where N counts from the last year (the rule the open-source `scholarly`
 * parser uses); a year without a bar is 0.
 */
function parseHistogram(html) {
  const hist = /<div class="gsc_md_hist_b">([\s\S]*?)<\/div>/.exec(html);
  if (!hist) return null;
  const years = [...hist[1].matchAll(/<span class="gsc_g_t"[^>]*>\s*(\d{4})\s*<\/span>/g)].map((m) => Number(m[1]));
  if (years.length === 0) return null;
  const counts = years.map(() => 0);
  for (const bar of hist[1].matchAll(/<a [^>]*class="gsc_g_a"[^>]*style="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const z = /z-index:\s*(\d+)/.exec(bar[1]);
    const label = /<span class="gsc_g_al">([\s\S]*?)<\/span>/.exec(bar[2]);
    const idx = z ? years.length - Number(z[1]) : -1;
    if (!label || idx < 0 || idx >= years.length || counts[idx] !== 0) return null;
    try {
      counts[idx] = int(label[1]);
    } catch {
      return null;
    }
  }
  return years.map((year, i) => ({ year, count: counts[i] }));
}

/** Internal consistency of a record (fresh or stored). Returns it, or throws ReadError. */
export function checkRecord(r, today) {
  const nat = (v) => Number.isInteger(v) && v >= 0;
  if (!r || typeof r !== 'object' || r.schema !== 1) throw new ReadError('unknown record format');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fetchedAt ?? '') || Number.isNaN(Date.parse(r.fetchedAt))) throw new ReadError('bad date');
  if (today && r.fetchedAt > today) throw new ReadError('date in the future');
  for (const k of ['citations', 'hIndex', 'i10Index']) if (!nat(r[k])) throw new ReadError(`${k} is not a whole number`);
  if (r.citations < 1 || r.citations >= 100_000) throw new ReadError('citations out of range');
  if (r.hIndex * r.hIndex > r.citations) throw new ReadError('h-index squared exceeds citations');
  if (r.hIndex < Math.min(r.i10Index, 10)) throw new ReadError('h-index below min(i10-index, 10)');
  if (r.perYear === undefined) return r; // the histogram is optional
  if (!Array.isArray(r.perYear) || r.perYear.length === 0) throw new ReadError('empty histogram');
  const lastYear = Number(r.fetchedAt.slice(0, 4));
  let prev = 0;
  let sum = 0;
  for (const p of r.perYear) {
    if (!p || !nat(p.year) || p.year <= prev || p.year < 1990 || p.year > lastYear) throw new ReadError('histogram years out of order');
    if (!nat(p.count)) throw new ReadError('histogram count is not a whole number');
    prev = p.year;
    sum += p.count;
  }
  // Citations without a year count in the total but not in the histogram; a bigger sum means a misread.
  if (sum > r.citations) throw new ReadError(`histogram sum ${sum} exceeds citations ${r.citations}`);
  return r;
}

/** Compares a fresh record with the last good one. Throws HeldChange unless `accept`. */
export function checkChange(fresh, last, accept = false) {
  if (!last || accept) return fresh;
  const from = last.citations;
  const to = fresh.citations;
  const pct = ((from - to) / from) * 100;
  if (to < from && pct > MAX_DROP * 100 + 1e-9)
    throw new HeldChange('drop', `fell from ${from} to ${to} (-${pct.toFixed(1)}%)`, { from, to, pct });
  if (to > from * 3 + 100) throw new HeldChange('jump', `jumped from ${from} to ${to}`, { from, to, pct });
  return fresh;
}

// ---------------------------------------------------------------- run

async function get(fetchImpl, url, ms) {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' },
    redirect: 'manual', // a redirect (consent page, /sorry/ captcha) is a failed read, not something to follow
    signal: AbortSignal.timeout(ms),
  });
  if (res.status !== 200) throw new ReadError(`HTTP ${res.status} from ${new URL(url).host}${redirectTarget(res, url)}`);
  return decodeBody(await res.arrayBuffer(), res.headers.get('content-type'));
}

/**
 * For a redirect, " to host/path" of its Location, so the log tells a /sorry/ captcha from a consent page.
 * Never the query string: it can carry tokens and the address that was asked for.
 */
function redirectTarget(res, url) {
  const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
  if (!location) return '';
  try {
    const to = new URL(location, url);
    return ` to ${to.host}${to.pathname}`;
  } catch {
    return ' to an unreadable location';
  }
}

/** Decodes with the response's charset: Scholar serves ISO-8859-1 to non-browser clients, and `res.text()` always assumes UTF-8. */
export function decodeBody(bytes, contentType) {
  const charset = /charset=([\w-]+)/i.exec(contentType ?? '')?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes); // unknown label
  }
}

const why = (e) => (e?.name === 'TimeoutError' ? 'timed out' : e?.cause ? `${e.message} (${e.cause.code ?? e.cause.message})` : e?.message ?? String(e));

/**
 * Decides which record to publish. Pure apart from `deps.fetch`; tests pass a fake.
 * deps: { fetch, event, accept, today, baseline (text|null), live (URL or file text loader), html?, log(level, msg) }
 * Returns { record, status: 'fetched'|'reused'|'fallback'|'held', from?, exitCode }.
 */
export async function run(deps) {
  const { event = 'local', accept = false, today, log } = deps;
  const candidates = [];
  const consider = (label, load) => {
    try {
      candidates.push({ label, r: checkRecord(JSON.parse(load()), today) });
    } catch (e) {
      log('notice', `Last good value from the ${label} not usable: ${why(e)}`);
    }
  };
  let liveText = null;
  try {
    liveText = /^https?:/.test(deps.live) ? await get(deps.fetch, deps.live, 15_000) : deps.readFile(deps.live);
  } catch (e) {
    log('notice', `Live copy not available: ${why(e)}`);
  }
  if (liveText !== null) consider('live site', () => liveText);
  if (deps.baseline !== null && deps.baseline !== undefined) consider('committed baseline', () => deps.baseline);
  candidates.sort((a, b) => b.r.fetchedAt.localeCompare(a.r.fetchedAt));
  const last = candidates[0];

  const finish = (record, status, exitCode, from) => {
    if (record && event === 'schedule' && ageDays(record.fetchedAt, today) > STALE_DAYS) {
      const n = ageDays(record.fetchedAt, today);
      log('error', `The Google Scholar count on the site is ${n} days old (as of ${record.fetchedAt}): no new value has been published since. Either Scholar could not be read or a change was held back; see the other messages in this run. The site still shows the old count with its date.`);
      exitCode = 1;
    }
    return { record, status, from, exitCode };
  };

  if (event === 'push' && last && ageDays(last.r.fetchedAt, today) < REUSE_DAYS) {
    log('info', `Scholar: reused ${last.r.citations} citations from the ${last.label} (as of ${last.r.fetchedAt}); no request on push builds within ${REUSE_DAYS} days.`);
    return finish(last.r, 'reused', 0, last.label);
  }

  try {
    let html = deps.html;
    if (html === undefined) {
      const robots = await get(deps.fetch, ROBOTS_URL, 10_000);
      if (!robotsAllows(robots, PROFILE_PATH)) throw new ReadError(`robots.txt does not allow ${PROFILE_PATH}`);
      html = await get(deps.fetch, ORIGIN + PROFILE_PATH, 20_000);
    }
    const fresh = checkChange(checkRecord(parseProfile(html, today), today), last?.r, accept);
    log('info', `Scholar: fetched ${fresh.citations} citations (as of ${fresh.fetchedAt}).`);
    return finish(fresh, 'fetched', 0);
  } catch (e) {
    if (!last) {
      log('error', `Google Scholar could not be read (${why(e)}) and there is no valid last good value. Check src/data/scholar.json.`);
      return { record: null, status: 'none', exitCode: 1 };
    }
    if (e instanceof HeldChange) {
      // A valid read that changed too much: keep the published value. Scheduled and manual runs fail,
      // so GitHub emails him now rather than after the 30-day stale alarm; push builds only warn.
      const what =
        e.kind === 'drop'
          ? `dropped from ${e.from} (published, as of ${last.r.fetchedAt}) to ${e.to}: -${e.pct.toFixed(1)}%, more than the ${MAX_DROP * 100}% limit`
          : `jumped from ${e.from} (published, as of ${last.r.fetchedAt}) to ${e.to}, more than 3 x ${e.from} + 100, which looks like a misread`;
      const rerun =
        'run this workflow again from the Actions tab ("Run workflow") and tick ' +
        '"Accept a big change in the Google Scholar count" (input accept_drop).';
      const advice =
        e.kind === 'drop'
          ? `If the new value is right (for example, Scholar merged duplicate entries), ${rerun}`
          : `Check the profile on Google Scholar first. If the new value is right, ${rerun}`;
      const msg = `Google Scholar citations ${what}. The site keeps ${e.from}. ${advice}`;
      const visible = event === 'schedule' || event === 'workflow_dispatch';
      log(visible ? 'error' : 'warning', msg);
      return finish(last.r, 'held', visible ? 1 : 0, last.label);
    }
    log('warning', `Scholar: fallback to ${last.r.citations} from the ${last.label} (as of ${last.r.fetchedAt}): ${why(e)}.`);
    return finish(last.r, 'fallback', 0, last.label);
  }
}

// ---------------------------------------------------------------- CLI

const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

function cliLog(level, msg) {
  if (process.env.GITHUB_ACTIONS === 'true' && level !== 'info') console.log(`::${level}::${esc(msg)}`);
  else console.log(level === 'info' ? msg : `[${level}] ${msg}`);
}

async function main(argv, env) {
  const opt = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i === -1 ? undefined : argv[i + 1];
  };
  const baselinePath = opt('baseline') ?? BASELINE;
  const out = opt('out') ?? BASELINE;
  const res = await run({
    fetch: globalThis.fetch,
    event: env.GITHUB_EVENT_NAME || 'local',
    accept: env.SCHOLAR_ACCEPT_DROP === 'true',
    today: opt('today') ?? romeDate(new Date()),
    baseline: existsSync(baselinePath) ? readFileSync(baselinePath, 'utf8') : null,
    live: opt('live') ?? LIVE_URL,
    readFile: (p) => readFileSync(p, 'utf8'),
    html: opt('html') !== undefined ? readFileSync(opt('html'), 'utf8') : undefined,
    log: cliLog,
  });
  if (res.record && !argv.includes('--dry-run')) writeFileSync(out, `${JSON.stringify(res.record, null, 2)}\n`);
  if (res.record && env.GITHUB_STEP_SUMMARY)
    writeFileSync(env.GITHUB_STEP_SUMMARY, `Google Scholar: ${res.record.citations} citations, as of ${res.record.fetchedAt} (${res.status}).\n`, { flag: 'a' });
  return res.exitCode;
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
