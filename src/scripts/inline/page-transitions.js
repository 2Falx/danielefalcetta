// Runs in <head> (classic inline script, so pagereveal is caught before the
// first frame; Base.astro passes the base path as data-base). Its SHA-256 is
// added to the CSP by astro.config.mjs.
// Page transitions (Chromium 126+, Safari 18.2+; off with reduced motion,
// see global.css). Direction follows the page order; the Willis graph and
// a project title morph between pages, but only when they are on screen.
// Names are set here, never in CSS, so none is ever duplicated.
if ('onpagereveal' in window) {
  const base = document.currentScript.dataset.base;
  const order = ['', 'experience', 'research', 'talks', 'privacy'];
  const parse = (href) => {
    const u = new URL(href);
    let p = u.pathname.startsWith(base) ? u.pathname.slice(base.length) : u.pathname;
    const it = /^\/it(\/|$)/.test(p);
    p = p.replace(/^\/it(\/|$)/, '/').replace(/^\/|\/$/g, '');
    return { key: p, it, i: order.indexOf(p), hash: u.hash };
  };
  const withWillis = (k) => k === '' || k === 'research';
  const inView = (el) => {
    const r = el && el.getBoundingClientRect();
    return !!r && r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  };
  const stage = () => document.querySelector('[data-willis] .willis__stage');
  const name = (pairs, vt) => {
    pairs.forEach(([el, n]) => (el.style.viewTransitionName = n));
    vt.finished.finally(() => pairs.forEach(([el]) => (el.style.viewTransitionName = '')));
  };

  addEventListener('pageswap', (e) => {
    const url = e.viewTransition && e.activation && e.activation.entry && e.activation.entry.url;
    if (!url) return;
    const to = parse(url);
    const pairs = [];
    // Anchor links (research/#slug) land below the Research graph: no Willis morph then.
    if (withWillis(to.key) && !to.hash && inView(stage())) pairs.push([stage(), 'willis']);
    if (to.hash) {
      const link = [...document.querySelectorAll('a[data-morph-title]')].find((a) => a.href === url);
      if (inView(link)) pairs.push([link, 'project-title']);
    }
    name(pairs, e.viewTransition);
  });

  addEventListener('pagereveal', (e) => {
    const act = window.navigation && navigation.activation;
    if (!e.viewTransition || !act || !act.from || !act.from.url || !act.entry || !act.entry.url) return;
    const from = parse(act.from.url);
    const to = parse(act.entry.url);
    const types = e.viewTransition.types;
    if (from.key === to.key && from.it !== to.it) types.add('lang');
    else if (from.i >= 0 && to.i >= 0 && from.i !== to.i) types.add(to.i > from.i ? 'forward' : 'backward');
    const pairs = [];
    const target = to.hash && document.getElementById(decodeURIComponent(to.hash.slice(1)));
    if (target) {
      // Go to the anchor now, so the new page is captured where it will stay.
      target.scrollIntoView({ behavior: 'instant', block: 'start' });
      const h = target.querySelector('h3');
      if (inView(h)) pairs.push([h, 'project-title']);
    }
    const s = stage();
    if (withWillis(from.key) && inView(s)) {
      pairs.push([s, 'willis']);
      // Arriving through the morph: show the graph already drawn.
      const fig = s.closest('[data-willis]');
      fig.dataset.inview = '';
      fig.getAnimations({ subtree: true }).forEach((a) => {
        if (a.effect && a.effect.getComputedTiming().iterations !== Infinity) a.finish();
      });
    }
    name(pairs, e.viewTransition);
  });
}
