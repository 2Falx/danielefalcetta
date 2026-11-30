"""Render every page in a real browser and check it.

For each page and viewport (desktop 1440x900, mobile 390x844) and colour
scheme (light, dark) it:
  * saves a full-page screenshot to .screenshots/
  * records console errors and failed requests
  * records requests to third-party hosts (should be none before a click)
  * checks for horizontal overflow (content wider than the viewport)
  * runs axe-core (WCAG 2.2 A/AA rules) and lists violations
  * with reduced motion (default run), lists CSS rules that animate or
    transition anything other than colour outside
    @media (prefers-reduced-motion: no-preference) (there is no global reset)
  * on mobile, checks that every visible link, button and summary is at least
    44px tall (CLAUDE.md touch-target rule; inline links in running text are
    exempt, as in WCAG 2.5.8)
  * on Research, checks the citation count: number and date equal to
    /scholar.json at load, shown once, no aria-live; reduced motion: the
    rolling digits are hidden; --motion: the line does not shift while the
    digits roll, and afterwards the real number is in ink and the digits have
    faded out. A last pass with JavaScript off checks the number shows.

By default the browser asks for reduced motion, so pages are checked in their
static state. --motion checks them with animations running instead
(screenshots get a .motion suffix). Before measuring, the motion run waits up
to 4s for finite time-based animations (entrances) and then cancels the
scroll-driven ones (`animation-timeline: view()` reveals, the vessel fill):
their state depends only on the scroll position, so the motion run does not
cover them. Looping animations keep running.

Usage (from the repo root, with the dev server or `npm run preview` running):
    .venv/Scripts/python scripts/check_site.py [--base http://localhost:4321/danielefalcetta/] [--no-shots] [--motion]

Exit code 1 if anything fails.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
AXE = ROOT / 'node_modules' / 'axe-core' / 'axe.min.js'
SHOTS = ROOT / '.screenshots'

PAGES = ['', 'research/', 'talks/', 'experience/', 'privacy/', 'it/', 'it/research/', 'it/talks/', 'it/experience/', 'it/privacy/']
VIEWPORTS = {'desktop': {'width': 1440, 'height': 900}, 'mobile': {'width': 390, 'height': 844}}

# Visible links, buttons and summaries smaller than 44x44px (43.5 allows for rounding).
# Exempt: the skip link (off-screen until focused), inline links inside running
# text (WCAG 2.5.8 inline exception) and visually hidden elements. An inline link
# that is the only content of its block (e.g. a list item) is not exempt.
# Settled state for --motion: wait (max 4s) for finite time-based animations
# (entrances), then drop the scroll-driven reveals, whose state depends only on
# where the page happens to be scrolled (an element sitting at the bottom edge
# is half-faded by design). Looping animations keep running.
SETTLE_JS = """async () => {
  await Promise.race([
    Promise.all(document.getAnimations()
      .filter((a) => a.timeline instanceof DocumentTimeline && a.effect && a.effect.getTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => null))),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
  document.getAnimations()
    .filter((a) => a.timeline && !(a.timeline instanceof DocumentTimeline))
    .forEach((a) => a.cancel());
}"""

# Reduced motion (modern-web-guidance: motion): with no global reset, every
# animation and every non-colour transition must be opted in under
# @media (prefers-reduced-motion: no-preference). Walk the same-origin CSSOM
# and list the rules that animate anything else outside such a block.
MOTION_OUTSIDE_JS = r"""() => {
  const colour = /^(color|background-color|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-color|outline-color|text-decoration-color|fill|stroke|caret-color|column-rule-color|accent-color)$/;
  const out = new Set();
  const walk = (rules, gated) => {
    for (const r of rules) {
      if (r.type === CSSRule.MEDIA_RULE) {
        walk(r.cssRules, gated || /prefers-reduced-motion:\s*no-preference/.test(r.media.mediaText));
        continue;
      }
      if (r.cssRules && !(r instanceof CSSStyleRule)) { walk(r.cssRules, gated); continue; }
      if (!(r instanceof CSSStyleRule)) continue;
      if (!gated) {
        const st = r.style;
        // Shorthands with var() leave the longhands empty in the CSSOM: parse the text.
        const items = (txt) => {
          const res = []; let depth = 0, cur = '';
          for (const ch of txt) {
            if (ch === '(') depth++;
            if (ch === ')') depth--;
            if (ch === ',' && depth === 0) { res.push(cur.trim()); cur = ''; } else cur += ch;
          }
          if (cur.trim()) res.push(cur.trim());
          return res;
        };
        const ms = (tok) => (/ms$/.test(tok) ? parseFloat(tok) : parseFloat(tok) * 1000);
        const isTime = (tok) => /^-?[\d.]+m?s$/.test(tok);
        const kw = new Set(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end', 'infinite', 'normal', 'reverse', 'alternate', 'alternate-reverse', 'none', 'forwards', 'backwards', 'both', 'running', 'paused', 'initial']);
        let anims = [];
        if (st.animationName) {
          const durs = st.animationDuration.split(',').map((d) => ms(d.trim()));
          anims = st.animationName.split(',').map((n, i) => [n.trim(), durs[i % durs.length]]);
        } else if (st.getPropertyValue('animation')) {
          anims = items(st.getPropertyValue('animation')).map((it) => {
            const toks = it.split(/\s+/);
            const name = toks.find((t) => !isTime(t) && !kw.has(t) && !t.includes('(') && !/^[\d.]+$/.test(t)) || 'none';
            const time = toks.find(isTime);
            return [name, time ? ms(time) : 0];
          });
        }
        anims.forEach(([name, d]) => {
          if (name !== 'none' && d > 0) out.add(`${r.selectorText} { animation: ${name} }`);
        });
        let trans = [];
        if (st.transitionProperty) {
          const durs = (st.transitionDuration || '0s').split(',').map((d) => ms(d.trim()));
          trans = st.transitionProperty.split(',').map((p, i) => [p.trim(), durs[i % durs.length]]);
        } else if (st.getPropertyValue('transition')) {
          trans = items(st.getPropertyValue('transition')).map((it) => {
            const toks = it.split(/\s+/);
            const time = toks.find(isTime);
            return [isTime(toks[0]) ? 'all' : toks[0], time ? ms(time) : 0];
          });
        }
        trans.forEach(([prop, d]) => {
          if (prop === 'none' || colour.test(prop) || !(d > 0)) return;
          out.add(`${r.selectorText} { transition: ${prop} }`);
        });
      }
      if (r.cssRules && r.cssRules.length) walk(r.cssRules, gated);
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules, false); } catch (_) {}
  }
  return [...out];
}"""

# Citation count in the Research header (CitationCount.astro): the real number and its read
# date are in the DOM from the start; the rolling strips (.odo) are decoration only.
CITES_JS = r"""() => {
  const p = document.querySelector('.cites');
  if (!p) return null;
  const v = p.querySelector('.cites__value'), num = p.querySelector('.cites__num');
  const odo = p.querySelector('.odo'), t = p.querySelector('time');
  return {
    count: document.querySelectorAll('.cites').length,
    value: v.textContent,
    datetime: t ? t.getAttribute('datetime') : null,
    date: t ? t.textContent.trim() : '',
    text: p.innerText.replace(/\s+/g, ' ').trim(),
    valueColor: getComputedStyle(v).color,
    inkColor: getComputedStyle(num).color,
    odoDisplay: getComputedStyle(odo).display,
    odoOpacity: getComputedStyle(odo).opacity,
    live: !!p.closest('[aria-live]') || !!p.querySelector('[aria-live]'),
  };
}"""

# --motion: replay the roll and sample the number's width and the line's height while it runs
# (nothing may shift), then SETTLE_JS waits for it to finish.
CITES_REPLAY_JS = r"""async () => {
  const p = document.querySelector('.cites');
  if (!p) return null;
  p.dataset.reveal = 'pending';
  void p.offsetWidth;
  p.dataset.reveal = 'in';
  const num = p.querySelector('.cites__num');
  const out = [];
  for (let k = 0; k < 5; k++) {
    const a = num.getBoundingClientRect(), b = p.getBoundingClientRect();
    out.push(`${a.width.toFixed(2)}x${b.height.toFixed(2)}`);
    await new Promise((r) => setTimeout(r, 380));
  }
  return out;
}"""


def cites_problems(c: dict | None, expected: dict, stage: str, motion: bool) -> list[str]:
    """Check the facts from CITES_JS against the published record (stage: 'load' or 'end')."""
    if c is None:
        return ['citation count missing from the Research header']
    out = []
    digits = ''.join(ch for ch in c['value'] if ch.isdigit())
    if c['count'] != 1:
        out.append(f"citation count shown {c['count']} times")
    if digits != str(expected['citations']):
        out.append(f"citation count {c['value']!r} differs from scholar.json ({expected['citations']})")
    if c['datetime'] != expected['fetchedAt'] or not c['date'] or c['datetime'] > date.today().isoformat():
        out.append(f"citation date {c['datetime']!r} / {c['date']!r} differs from scholar.json ({expected['fetchedAt']}) or is in the future")
    if not c['text'].startswith(c['value']) or 'Google Scholar' not in c['text']:
        out.append(f"citation sentence reads {c['text']!r}")
    if c['live']:
        out.append('citation count inside an aria-live region')
    if stage == 'end' or not motion:
        # Reduced motion: the strips never show. Motion: after the roll they have faded out.
        if c['valueColor'] != c['inkColor']:
            out.append(f"citation number not in ink at rest ({c['valueColor']} vs {c['inkColor']})")
        if not motion and c['odoDisplay'] != 'none':
            out.append(f"reduced motion: rolling digits displayed ({c['odoDisplay']})")
        if motion and c['odoOpacity'] != '0':
            out.append(f"rolling digits still visible after the roll (opacity {c['odoOpacity']})")
    return out


SMALL_TARGETS_JS = r"""() => {
  const out = [];
  for (const el of document.querySelectorAll('a, button, summary')) {
    if (el.matches('.skip-link')) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible') continue;
    if (cs.display === 'inline') {
      // Exempt only when the link sits in running text (other words in the same block).
      let block = el.parentElement;
      while (block && getComputedStyle(block).display === 'inline') block = block.parentElement;
      const own = (el.textContent || '').trim();
      const all = (block?.textContent || '').trim();
      if (all.length > own.length + 3) continue;
    }
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    if (el.closest('[hidden], details:not([open]) > :not(summary)')) continue;
    if (r.height < 43.5 || r.width < 43.5) {
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      out.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''} "${label}" ${r.width.toFixed(0)}x${r.height.toFixed(0)}px`);
    }
  }
  return out;
}"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='http://localhost:4321/danielefalcetta/')
    ap.add_argument('--no-shots', action='store_true')
    ap.add_argument('--pages', nargs='*', default=None)
    ap.add_argument('--motion', action='store_true', help='check with animations running (no reduced motion)')
    args = ap.parse_args()

    sys.stdout.reconfigure(encoding='utf-8')
    SHOTS.mkdir(exist_ok=True)
    base_host = urlparse(args.base).netloc
    axe_src = AXE.read_text(encoding='utf-8')
    failures = 0

    with sync_playwright() as pw:
        req = pw.request.new_context()
        expected = req.get(urljoin(args.base, 'scholar.json')).json()
        req.dispose()
        browser = pw.chromium.launch()
        for vp_name, vp in VIEWPORTS.items():
            for scheme in ('light', 'dark'):
                ctx = browser.new_context(
                    viewport=vp,
                    color_scheme=scheme,
                    device_scale_factor=2 if vp_name == 'mobile' else 1,
                    is_mobile=vp_name == 'mobile',
                    has_touch=vp_name == 'mobile',
                    reduced_motion='no-preference' if args.motion else 'reduce',
                )
                for path in args.pages or PAGES:
                    page = ctx.new_page()
                    errors: list[str] = []
                    external: set[str] = set()
                    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
                    page.on('pageerror', lambda e: errors.append(str(e)))
                    page.on('requestfailed', lambda r: errors.append(f'request failed: {r.url}'))
                    page.on(
                        'request',
                        lambda r: external.add(urlparse(r.url).netloc)
                        if urlparse(r.url).netloc not in (base_host, '') and not r.url.startswith('data:')
                        else None,
                    )
                    url = urljoin(args.base, path)
                    resp = page.goto(url, wait_until='networkidle')
                    status = resp.status if resp else 0
                    cites: list[str] = []
                    if path.endswith('research/'):
                        cites += cites_problems(page.evaluate(CITES_JS), expected, 'load', args.motion)
                        if args.motion:
                            sizes = page.evaluate(CITES_REPLAY_JS)
                            if sizes and len(set(sizes)) != 1:
                                cites.append(f'citation line shifts while the digits roll: {sizes}')
                    if args.motion:
                        # Check the settled page (see SETTLE_JS).
                        page.evaluate(SETTLE_JS)
                    if path.endswith('research/'):
                        cites += cites_problems(page.evaluate(CITES_JS), expected, 'end', args.motion)
                    # Compare with the configured width: on mobile, wide content makes the
                    # browser zoom out, which also widens innerWidth and would hide it.
                    overflow = page.evaluate('document.documentElement.scrollWidth') - vp['width']
                    # Evaluated, not injected as a <script>: the built site's CSP would block an inline tag.
                    page.evaluate(axe_src)
                    result = page.evaluate(
                        "async () => await axe.run(document, {runOnly: {type: 'tag', values: "
                        "['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})"
                    )
                    violations = [
                        f"{v['id']} ({v['impact']}): {v['help']} -> {len(v['nodes'])} node(s): "
                        + '; '.join(n['target'][0] if isinstance(n['target'][0], str) else json.dumps(n['target']) for n in v['nodes'][:4])
                        for v in result['violations']
                    ]
                    tag = f"{vp_name:7} {scheme:5} /{path}"
                    problems = []
                    if status != 200:
                        problems.append(f'HTTP {status}')
                    if overflow > 0:
                        problems.append(f'horizontal overflow {overflow}px')
                    if errors:
                        problems.append('console: ' + ' | '.join(errors[:5]))
                    if external:
                        problems.append('third-party hosts contacted: ' + ', '.join(sorted(external)))
                    problems += violations
                    problems += cites
                    if not args.motion:
                        moving = page.evaluate(MOTION_OUTSIDE_JS)
                        if moving:
                            problems.append(f'{len(moving)} motion rule(s) outside prefers-reduced-motion: no-preference: ' + '; '.join(moving[:6]))
                    if vp_name == 'mobile':
                        small = page.evaluate(SMALL_TARGETS_JS)
                        if small:
                            problems.append(f'{len(small)} touch target(s) under 44x44px: ' + '; '.join(small[:6]))
                    print(('FAIL ' if problems else 'ok   ') + tag)
                    for p in problems:
                        print('     - ' + p)
                    failures += bool(problems)
                    if not args.no_shots:
                        suffix = '.motion' if args.motion else ''
                        name = (path.strip('/').replace('/', '_') or 'home') + f'.{vp_name}.{scheme}{suffix}.png'
                        page.screenshot(path=str(SHOTS / name), full_page=True)
                    page.close()
                ctx.close()

        # JavaScript off (motion allowed, the worst case): the final number shows, with no strips.
        ctx = browser.new_context(viewport=VIEWPORTS['desktop'], java_script_enabled=False, reduced_motion='no-preference')
        for path in [p for p in (args.pages or PAGES) if p.endswith('research/')]:
            page = ctx.new_page()
            page.goto(urljoin(args.base, path), wait_until='networkidle')
            # Without JS the page is static: CITES_JS runs through the protocol, not page scripts.
            problems = cites_problems(page.evaluate(CITES_JS), expected, 'end', False)
            print(('FAIL ' if problems else 'ok   ') + f'no-js   light /{path} (citation count)')
            for p in problems:
                print('     - ' + p)
            failures += bool(problems)
            page.close()
        ctx.close()
        browser.close()

    print(f'\n{failures} page/viewport combination(s) with problems. Screenshots in {SHOTS}')
    return 1 if failures else 0


if __name__ == '__main__':
    raise SystemExit(main())
