// @ts-check
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// The two classic scripts in <head> (Base.astro renders these files verbatim).
// Astro hashes the scripts it bundles; these are hashed here, so the CSP always
// matches the file contents.
/** @param {string} file @returns {`sha256-${string}`} */
const inlineHash = (file) =>
  `sha256-${createHash('sha256').update(readFileSync(new URL(file, import.meta.url))).digest('base64')}`;

// Deployed on GitHub Pages as a project site: https://2falx.github.io/danielefalcetta/
export default defineConfig({
  site: 'https://2falx.github.io',
  base: '/danielefalcetta',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  // No Markdown on the site; Shiki's inline styles would also clash with the CSP.
  markdown: { syntaxHighlight: false },
  // Content Security Policy as a <meta> tag (GitHub Pages cannot send headers):
  // the browser itself blocks any request to another server. Only exception:
  // the Google Slides iframe, loaded after the visitor presses "Load slides".
  security: {
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        'frame-src https://docs.google.com',
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'none'",
        "worker-src 'none'",
        "manifest-src 'self'",
        "require-trusted-types-for 'script'",
      ],
      scriptDirective: {
        resources: ["'self'", "'inline-speculation-rules'"],
        hashes: [inlineHash('./src/scripts/inline/theme-init.js'), inlineHash('./src/scripts/inline/page-transitions.js')],
      },
      // style="--i:…" attributes (stagger indexes, logo masks) are markup, not visitor content.
      styleDirective: {
        resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }],
      },
    },
  },
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'it'],
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'en', locales: { en: 'en', it: 'it' } },
    }),
  ],
});
