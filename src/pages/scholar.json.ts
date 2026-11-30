/**
 * Publishes the Google Scholar record used by this build at /danielefalcetta/scholar.json.
 * The next CI run reads it back as the "last good" value, so no commit is ever needed
 * (scripts/scholar-fetch.mjs). Pages never request it, so visitors' browsers make no
 * extra request. It stays out of the sitemap (@astrojs/sitemap lists pages only), and the
 * file extension exempts it from `trailingSlash: 'always'`.
 */
import record from '../data/scholar.json';

export const GET = () =>
  new Response(`${JSON.stringify(record, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
