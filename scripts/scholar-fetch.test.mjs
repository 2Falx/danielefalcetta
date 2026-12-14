// Tests for scripts/scholar-fetch.mjs (no network: a fake fetch answers every request).
// Run: node --test scripts/scholar-fetch.test.mjs   (also run in CI before the real read)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LIVE_URL, ORIGIN, PROFILE_PATH, ROBOTS_URL, checkChange, checkRecord, decodeBody, parseProfile, robotsAllows, romeDate, run,
} from './scholar-fetch.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const PAGE = readFileSync(join(here, 'fixtures', 'scholar-profile.html'), 'utf8');
const ROBOTS = readFileSync(join(here, 'fixtures', 'scholar-robots.txt'), 'utf8');
const PROFILE_URL = ORIGIN + PROFILE_PATH;
const TODAY = '2026-11-30';

/** A consistent record with n citations, dated d. */
const snap = (n, d) => ({
  schema: 1, source: 'Google Scholar', profileUrl: PROFILE_URL, fetchedAt: d, citations: n, hIndex: 5, i10Index: 3,
  perYear: [{ year: 2024, count: 25 }, { year: 2025, count: 48 }, { year: 2026, count: n - 78 }],
});
const pageWith = (n) => PAGE.replace(/(Citations<\/a><\/td><td class="gsc_rsb_std">)179(<\/td><td class="gsc_rsb_std">)179/, `$1${n}$2${n}`)
  .replace('<span class="gsc_g_al">101</span>', `<span class="gsc_g_al">${Math.max(0, n - 78)}</span>`);

/** Fake fetch: url -> body string | { status, body } | Error. Unknown URLs get a 404. Records every call. */
function fakeFetch(map) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    const r = map[url];
    if (r instanceof Error) throw r;
    if (r === undefined) return new Response('not found', { status: 404 });
    if (typeof r === 'string') return new Response(r, { status: 200 });
    return new Response(r.body ?? '', { status: r.status, headers: r.headers });
  };
  f.calls = calls;
  f.scholar = () => calls.filter((u) => new URL(u).host === 'scholar.google.com').length;
  return f;
}

async function go({ map = {}, event = 'schedule', accept = false, baseline = snap(170, '2026-11-01'), live, today = TODAY } = {}) {
  const logs = [];
  const fetch = fakeFetch({ [ROBOTS_URL]: ROBOTS, [PROFILE_URL]: PAGE, ...(live !== undefined ? { [LIVE_URL]: live } : {}), ...map });
  const res = await run({
    fetch, event, accept, today, live: LIVE_URL, readFile: () => { throw new Error('no files'); },
    baseline: baseline === null ? null : typeof baseline === 'string' ? baseline : JSON.stringify(baseline),
    log: (level, msg) => logs.push({ level, msg }),
  });
  return { ...res, logs, fetch, said: (level) => logs.filter((l) => l.level === level).map((l) => l.msg).join('\n') };
}

// ---------------------------------------------------------------- parsing (T1, T3, T4)

test('T1 the profile fixture parses to the values shown on 2026-11-30', () => {
  const r = checkRecord(parseProfile(PAGE, TODAY), TODAY);
  assert.equal(r.citations, 179);
  assert.equal(r.hIndex, 5);
  assert.equal(r.i10Index, 3);
  assert.deepEqual(r.perYear, [{ year: 2024, count: 25 }, { year: 2025, count: 48 }, { year: 2026, count: 101 }]);
  assert.equal(r.fetchedAt, TODAY);
});

test('T3 markup changes are rejected', () => {
  assert.throws(() => parseProfile(PAGE.replace('id="gsc_rsb_st"', 'id="gsc_stats"'), TODAY), /gsc_rsb_st/);
  assert.throws(() => parseProfile(PAGE.replace('>Citations<', '>Citazioni<'), TODAY), /Citations/);
  assert.throws(() => parseProfile(PAGE.replace('>All<', '>Tutte<'), TODAY), /All/);
  assert.throws(() => parseProfile(PAGE.replaceAll('4LHNCl0AAAAJ', 'XXXXXXXXXXXX'), TODAY), /expected profile/);
});

test('the per-year chart is optional: missing or unreadable, the read is still valid without it', () => {
  const noChart = PAGE.replace(/<div class="gsc_md_hist_w">[\s\S]*?<\/div><\/div>/, '');
  assert.ok(!noChart.includes('gsc_md_hist_b'));
  let r = checkRecord(parseProfile(noChart, TODAY), TODAY);
  assert.deepEqual([r.citations, r.hIndex, r.i10Index, 'perYear' in r], [179, 5, 3, false]);
  r = checkRecord(parseProfile(PAGE.replace(/gsc_g_al/g, 'gsc_bar'), TODAY), TODAY); // bars without labels
  assert.deepEqual([r.citations, 'perYear' in r], [179, false]);
  // A stored record without the chart is a valid last good value too.
  const { perYear, ...bare } = snap(170, '2026-11-01');
  assert.equal(checkRecord(bare, TODAY).citations, 170);
});

test('captcha words count only without the stats table (a paper may be titled "Verifying ...")', () => {
  const withTitle = PAGE.replace('<div id="gsc_prf_in">', '<a class="gsc_a_at">Verifying unusual traffic in vessel graphs</a><div id="gsc_prf_in">');
  assert.equal(parseProfile(withTitle, TODAY).citations, 179);
  assert.throws(() => parseProfile('<html>Verifying... <a href="/citations?user=4LHNCl0AAAAJ">x</a></html>', TODAY), /captcha/);
});

test('T4 numbers: separators parse, impossible values are rejected', () => {
  const big = PAGE.replace(/(<td class="gsc_rsb_std">)179(<\/td>)/, '$11,234$2');
  assert.equal(parseProfile(big, TODAY).citations, 1234);
  assert.throws(() => checkRecord(parseProfile(pageWith(0), TODAY), TODAY), /out of range|exceeds/);
  assert.throws(() => checkRecord(parseProfile(PAGE.replace(/(<td class="gsc_rsb_std">)179(<\/td>)/, '$19999999$2'), TODAY), TODAY), /out of range/);
  assert.throws(() => parseProfile(PAGE.replace(/(<td class="gsc_rsb_std">179<\/td><td class="gsc_rsb_std">)179/, '$1500'), TODAY), /recent/);
  assert.throws(() => checkRecord({ ...snap(179, TODAY), perYear: [{ year: 2025, count: 150 }, { year: 2026, count: 101 }] }, TODAY), /histogram sum/);
  assert.throws(() => checkRecord({ ...snap(179, TODAY), hIndex: 20 }, TODAY), /h-index/);
  assert.throws(() => checkRecord(snap(179, '2026-12-01'), TODAY), /future/);
  assert.throws(() => parseProfile('  ', TODAY), /empty/);
});

test('a year with no bar counts 0', () => {
  const noBar = PAGE.replace(/<a [^>]*z-index:2"><span class="gsc_g_al">48<\/span><\/a>/, '');
  assert.deepEqual(parseProfile(noBar, TODAY).perYear.map((p) => p.count), [25, 0, 101]);
});

// ---------------------------------------------------------------- robots.txt (T7)

test('T7 robots.txt: longest match, Allow wins ties, groups by user agent', () => {
  assert.equal(robotsAllows(ROBOTS, PROFILE_PATH), true); // Allow /citations?user= (16) beats Disallow /citations? (11)
  assert.equal(robotsAllows(ROBOTS, '/citations?user=4LHNCl0AAAAJ&hl=en&cstart=20&pagesize=100'), false);
  assert.equal(robotsAllows(ROBOTS, '/citations?hl=en&user=4LHNCl0AAAAJ'), false);
  assert.equal(robotsAllows(ROBOTS, '/citations?user=someone@example.org'), false);
  assert.equal(robotsAllows(ROBOTS, '/citations?user=someone%40example.org'), false);
  // scripts/scholar_diff.py (no cstart, no paging): allowed.
  assert.equal(robotsAllows(ROBOTS, '/citations?user=4LHNCl0AAAAJ&hl=en&view_op=list_works&sortby=pubdate&pagesize=100'), true);
  assert.equal(robotsAllows(ROBOTS, '/scholar?q=x'), false);
  assert.equal(robotsAllows(ROBOTS, '/citations?user=x', 'PetalBot'), false);
  assert.equal(robotsAllows(ROBOTS, '/search', 'twitterbot'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /a\nAllow: /a\n', '/a'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /a$\n', '/ab'), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /a$\n', '/a'), false);
});

test('T7 robots.txt unreadable or disallowing: no profile request, fallback', async () => {
  for (const robots of [{ status: 404 }, { status: 503 }, new Error('connect ECONNRESET'), 'User-agent: *\nDisallow: /citations?\n']) {
    const r = await go({ map: { [ROBOTS_URL]: robots } });
    assert.equal(r.status, 'fallback');
    assert.equal(r.exitCode, 0);
    assert.ok(!r.fetch.calls.includes(PROFILE_URL), 'profile must not be requested');
    assert.equal(r.record.citations, 170);
  }
});

// ---------------------------------------------------------------- reads and fallbacks (T2, T6, T8)

test('T2 captcha, 429, 503, timeout, empty body, redirect: fallback with a warning, exit 0', async () => {
  const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  for (const answer of ['<html><body>Please show you are not a robot</body></html>', { status: 429 }, { status: 503 },
    timeout, '', { status: 302 }]) {
    const r = await go({ map: { [PROFILE_URL]: answer } });
    assert.equal(r.status, 'fallback');
    assert.equal(r.exitCode, 0);
    assert.equal(r.record.citations, 170);
    assert.equal(r.record.fetchedAt, '2026-11-01'); // the value keeps its own date
    assert.match(r.said('warning'), /fallback to 170/);
  }
});

test('T2b a redirect names where it pointed (host and path only, never the query)', async () => {
  const sorry = 'https://www.google.com/sorry/index?continue=https://scholar.google.com/citations&q=EgQTOKEN';
  let r = await go({ map: { [PROFILE_URL]: { status: 302, headers: { location: sorry } } } });
  assert.equal(r.status, 'fallback');
  assert.match(r.said('warning'), /HTTP 302 from scholar\.google\.com to www\.google\.com\/sorry\/index\./);
  assert.doesNotMatch(r.said('warning'), /TOKEN|continue=/);
  r = await go({ map: { [PROFILE_URL]: { status: 302, headers: { location: '/citations?hl=en&user=X' } } } }); // relative
  assert.match(r.said('warning'), /HTTP 302 from scholar\.google\.com to scholar\.google\.com\/citations\./);
  r = await go({ map: { [PROFILE_URL]: { status: 302 } } }); // no Location header
  assert.match(r.said('warning'), /HTTP 302 from scholar\.google\.com\./);
});

test('T6 last good: the newest valid of live copy and baseline wins, with its own date', async () => {
  let r = await go({ map: { [PROFILE_URL]: { status: 503 } }, live: JSON.stringify(snap(176, '2026-11-23')) });
  assert.deepEqual([r.record.citations, r.record.fetchedAt], [176, '2026-11-23']);
  r = await go({ map: { [PROFILE_URL]: { status: 503 } }, live: JSON.stringify(snap(150, '2026-10-01')) }); // older than baseline
  assert.deepEqual([r.record.citations, r.record.fetchedAt], [170, '2026-11-01']);
  r = await go({ map: { [PROFILE_URL]: { status: 503 } }, live: '{"schema":1,"citations":"many"' }); // malformed
  assert.equal(r.record.citations, 170);
  r = await go({ map: { [PROFILE_URL]: { status: 503 } } }); // live 404
  assert.equal(r.record.citations, 170);
  assert.match(r.said('notice'), /HTTP 404/);
});

test('no valid record anywhere: exit 1, nothing invented', async () => {
  const r = await go({ map: { [PROFILE_URL]: { status: 503 } }, baseline: '{"broken":', live: 'nope' });
  assert.equal(r.record, null);
  assert.equal(r.exitCode, 1);
});

test('a page served as ISO-8859-1 (what Scholar sends to non-browser clients) is decoded with its charset', async () => {
  // Latin-1 bytes for an accented author name next to the stats table.
  const html = PAGE.replace('<div id="gsc_prf_in">', '<div class="gs_gray">L Höher</div><div id="gsc_prf_in">');
  const latin1 = Uint8Array.from(html, (c) => c.charCodeAt(0));
  const r = await go({ map: { [PROFILE_URL]: { status: 200, body: latin1, headers: { 'content-type': 'text/html; charset=ISO-8859-1' } } } });
  assert.deepEqual([r.status, r.record.citations], ['fetched', 179]);
  assert.equal(decodeBody(Uint8Array.from([0x48, 0xf6]), 'text/html; charset=ISO-8859-1'), 'Hö');
  assert.equal(decodeBody(new TextEncoder().encode('Hö'), 'text/html; charset=UTF-8'), 'Hö');
  assert.equal(decodeBody(new TextEncoder().encode('Hö'), null), 'Hö'); // no charset: UTF-8
});

test('T8 a fresh read makes at most 2 requests to scholar.google.com (robots.txt, then the profile)', async () => {
  const r = await go({ live: JSON.stringify(snap(176, '2026-11-23')) });
  assert.equal(r.status, 'fetched');
  assert.equal(r.record.citations, 179);
  assert.deepEqual(r.fetch.calls.filter((u) => u.startsWith(ORIGIN)), [ROBOTS_URL, PROFILE_URL]);
  assert.equal(r.fetch.scholar(), 2);
});

// ---------------------------------------------------------------- changes (T5 and the drop alarm)

test('T5 drops: 9% published, 11% held back; jumps held back; accept_drop publishes both', async () => {
  const at = (n) => ({ map: { [PROFILE_URL]: pageWith(n) }, baseline: snap(179, '2026-11-23') });
  let r = await go(at(163)); // -8.9%
  assert.deepEqual([r.status, r.record.citations, r.exitCode], ['fetched', 163, 0]);
  r = await go({ ...at(159), event: 'workflow_dispatch', accept: true }); // -11.2%, accepted by hand
  assert.deepEqual([r.status, r.record.citations, r.exitCode], ['fetched', 159, 0]);
  assert.throws(() => checkChange(snap(179, TODAY), snap(12, TODAY)), /jumped/);
  r = await go({ map: { [PROFILE_URL]: pageWith(700) }, baseline: snap(179, '2026-11-23'), event: 'push', today: '2026-12-01' });
  assert.deepEqual([r.status, r.record.citations, r.exitCode], ['held', 179, 0]);
  assert.match(r.said('warning'), /jumped from 179/);
  // A jump is not explained by merged duplicates (that lowers the count): check the profile first.
  assert.match(r.said('warning'), /Check the profile on Google Scholar first\. If the new value is right, run this workflow again/);
  assert.doesNotMatch(r.said('warning'), /merged duplicate/);
  r = await go({ map: { [PROFILE_URL]: pageWith(700) }, baseline: snap(179, '2026-11-23'), event: 'schedule' });
  assert.deepEqual([r.status, r.exitCode], ['held', 1]);
  assert.match(r.said('error'), /jumped from 179 \(published, as of 2026-11-23\) to 700/);
});

test('a drop over 10% fails scheduled and manual runs with an ::error:: that says what to do', async () => {
  for (const event of ['schedule', 'workflow_dispatch']) {
    const r = await go({ map: { [PROFILE_URL]: pageWith(159) }, baseline: snap(179, '2026-11-23'), event });
    assert.equal(r.status, 'held');
    assert.equal(r.exitCode, 1);
    assert.equal(r.record.citations, 179); // the published value stays
    const err = r.said('error');
    assert.match(err, /from 179 \(published, as of 2026-11-23\) to 159/);
    assert.match(err, /-11\.2%/);
    assert.match(err, /accept_drop/);
    // The checkbox in "Run workflow" shows the input's description, so the message names that label.
    assert.match(err, /\(for example, Scholar merged duplicate entries\), run this workflow again from the Actions tab \("Run workflow"\) and tick "Accept a big change in the Google Scholar count" \(input accept_drop\)\./);
  }
});

test('a drop over 10% on a push build only warns and keeps the published value', async () => {
  const r = await go({ map: { [PROFILE_URL]: pageWith(159) }, baseline: snap(179, '2026-11-20'), event: 'push' });
  assert.deepEqual([r.status, r.record.citations, r.exitCode], ['held', 179, 0]);
  assert.equal(r.said('error'), '');
  assert.match(r.said('warning'), /-11\.2%.*accept_drop/s);
});

// ---------------------------------------------------------------- push politeness and the stale alarm

test('push builds reuse a value younger than 6 days without contacting Scholar', async () => {
  let r = await go({ event: 'push', live: JSON.stringify(snap(176, '2026-11-25')) }); // 5 days
  assert.deepEqual([r.status, r.record.citations, r.fetch.scholar()], ['reused', 176, 0]);
  r = await go({ event: 'push', live: JSON.stringify(snap(176, '2026-11-24')) }); // 6 days: read again
  assert.deepEqual([r.status, r.record.citations, r.fetch.scholar()], ['fetched', 179, 2]);
  r = await go({ event: 'schedule', live: JSON.stringify(snap(176, '2026-11-29')) }); // schedule always reads
  assert.equal(r.status, 'fetched');
});

test('stale alarm: scheduled runs fail when the value in use is over 30 days old; push builds never do', async () => {
  const old = { map: { [PROFILE_URL]: { status: 429 } }, baseline: snap(170, '2026-10-30') }; // 31 days
  let r = await go({ ...old, event: 'schedule' });
  assert.deepEqual([r.status, r.exitCode], ['fallback', 1]);
  assert.match(r.said('error'), /31 days old \(as of 2026-10-30\): no new value has been published since\. Either Scholar could not be read or a change was held back/);
  r = await go({ ...old, event: 'push' });
  assert.deepEqual([r.status, r.exitCode], ['fallback', 0]);
  r = await go({ map: { [PROFILE_URL]: { status: 429 } }, baseline: snap(170, '2026-10-31'), event: 'schedule' }); // 30 days
  assert.equal(r.exitCode, 0);
});

test('romeDate uses the Rome calendar day (the runner is on UTC)', () => {
  assert.equal(romeDate(new Date('2026-11-30T23:30:00Z')), '2026-12-01');
  assert.equal(romeDate(new Date('2026-07-01T21:59:00Z')), '2026-07-01');
});

// ---------------------------------------------------------------- the CLI as CI runs it

test('CLI: writes the record, and prints a GitHub ::error:: annotation for a held drop', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scholar-'));
  const p = (n) => join(dir, n);
  writeFileSync(p('page.html'), pageWith(150));
  writeFileSync(p('live.json'), JSON.stringify(snap(179, '2026-11-23')));
  writeFileSync(p('base.json'), JSON.stringify(snap(170, '2026-11-01')));
  const args = [join(here, 'scholar-fetch.mjs'), '--html', p('page.html'), '--live', p('live.json'), '--baseline', p('base.json'),
    '--out', p('out.json'), '--today', TODAY];
  const env = { ...process.env, GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'schedule', GITHUB_STEP_SUMMARY: p('summary.md') };
  let out = '';
  let code = 0;
  try {
    out = execFileSync(process.execPath, args, { env, encoding: 'utf8' });
  } catch (e) {
    ({ stdout: out, status: code } = e);
  }
  assert.equal(code, 1);
  assert.match(out, /^::error::Google Scholar citations dropped from 179 \(published, as of 2026-11-23\) to 150: -16\.2%/m);
  assert.equal(JSON.parse(readFileSync(p('out.json'), 'utf8')).citations, 179);
  assert.match(readFileSync(p('summary.md'), 'utf8'), /179 citations, as of 2026-11-23 \(held\)/);

  // A push build with a 7-day-old live value reads again (here from the saved page) and exits 0.
  writeFileSync(p('page.html'), PAGE);
  out = execFileSync(process.execPath, args, { env: { ...env, GITHUB_EVENT_NAME: 'push' }, encoding: 'utf8' });
  assert.match(out, /Scholar: fetched 179 citations \(as of 2026-11-30\)/);
  assert.equal(JSON.parse(readFileSync(p('out.json'), 'utf8')).fetchedAt, TODAY);
});
