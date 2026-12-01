import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canonicalSitemapPaths } from './sitemap-routes.mjs';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

// The eleven organic targets checked in phase8/SEO_ACCEPTANCE_2026-10-02.md.
const priorityTargets = [
  '/', '/locations/surrey/hersham/', '/request-a-quote/', '/deep-cleaning-london/', '/office-cleaning-london/',
  '/essential-clean-london/', '/commercial-cleaning-london/', '/contact/', '/reviews-case-studies/',
  '/terms-and-conditions/', '/areas-we-cover/'
];
const legacyAliases = [
  ['/services/deep-cleaning', '/deep-cleaning-london/'],
  ['/services/office-cleaning', '/office-cleaning-london/'],
  ['/hersham', '/locations/surrey/hersham/'],
  ['/get-quote', '/request-a-quote/'],
];

test('priority targets stay in the sitemap', () => {
  for (const path of priorityTargets) assert.ok(canonicalSitemapPaths.has(path), path);
});

test('legacy aliases keep their direct 301 targets', async () => {
  const middleware = await read('src/middleware.ts');
  for (const [from, to] of legacyAliases) assert.ok(middleware.includes(`['${from}', '${to}']`), from);
  const redirects = await read('public/_redirects');
  for (const [from, to] of legacyAliases.filter(([from]) => from.startsWith('/services/') || from === '/get-quote')) {
    assert.match(redirects, new RegExp(`^${from}/? ${to} 301$`, 'm'), from);
  }
});

test('pages.dev production alias and previews send X-Robots-Tag noindex', async () => {
  const headers = await read('public/_headers');
  assert.match(headers, /^https:\/\/:project\.pages\.dev\/\*\n\s+X-Robots-Tag: noindex$/m);
  assert.match(headers, /^https:\/\/:version\.:project\.pages\.dev\/\*\n\s+X-Robots-Tag: noindex$/m);
  assert.doesNotMatch(headers, /^\/\*[^\n]*\n(?:\s+[^\n]+\n)*\s+X-Robots-Tag/m, 'the production domain must stay indexable');
});

test('the not-found page is noindex and the production layout defaults to index', async () => {
  assert.match(await read('src/pages/404.astro'), /robots="noindex, follow"/);
  const layout = await read('src/layouts/Layout.astro');
  assert.match(layout, /robots = "index, follow"/);
  assert.match(layout, /const baseUrl = 'https:\/\/highqualityclean\.co\.uk';/);
});

test('robots.txt allows crawling and names the sitemap', async () => {
  const robots = await read('public/robots.txt');
  assert.match(robots, /^User-agent: \*\nAllow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/highqualityclean\.co\.uk\/sitemap-0\.xml$/m);
  assert.doesNotMatch(robots, /^Disallow: \/$/m);
});
