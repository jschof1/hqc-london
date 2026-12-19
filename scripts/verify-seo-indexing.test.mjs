import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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

test('the business schema uses the valid LocalBusiness type and names the Google Maps listing', async () => {
  const layout = await read('src/layouts/Layout.astro');
  assert.match(layout, /'@type': 'LocalBusiness',\n\s+'@id': `\$\{baseUrl\}\/#organization`/);
  assert.doesNotMatch(layout, /'CleaningService'/);
  const sameAs = layout.match(/const sameAs = \[([\s\S]*?)\];/)[1];
  assert.match(sameAs, /'https:\/\/www\.google\.com\/maps\?cid=12530276344006550849'/);
  assert.doesNotMatch(sameAs, /\n\s*\n/, 'no blank entries');
});

const vanityRedirects = [
  ['/estimate-flow', '/request-a-quote/'],
  ['/booking', '/book-essential-clean/'],
  ['/book-now', '/book-essential-clean/'],
  ['/book-a-clean', '/book-essential-clean/'],
  ['/booking-form', '/book-essential-clean/'],
  ['/book-online', '/book-essential-clean/'],
];

test('the legacy estimate form and booking vanity paths redirect once to their final pages; /book is unchanged', async () => {
  const middleware = await read('src/middleware.ts');
  const redirects = await read('public/_redirects');
  for (const [from, to] of vanityRedirects) {
    assert.ok(middleware.includes(`['${from}', '${to}']`), from);
    assert.match(redirects, new RegExp(`^${from} ${to} 301$`, 'm'), from);
    assert.match(redirects, new RegExp(`^${from}/ ${to} 301$`, 'm'), `${from}/`);
    // /book-essential-clean/ is a live but noindex page, so it is checked as a page source rather than in the sitemap.
    assert.ok(canonicalSitemapPaths.has(to) || existsSync(new URL(`../src/pages${to.replace(/\/$/, '')}.astro`, import.meta.url)), `${to} is a live page`);
    assert.equal((redirects.match(new RegExp(`^${from}/? `, 'gm')) ?? []).length, 2, `${from} is defined once`);
  }
  assert.ok(middleware.includes("['/book', '/request-a-quote/']"));
  assert.doesNotMatch(redirects, /^\/book\/? \/book-essential-clean\//m);
  for (const [, to] of vanityRedirects) assert.doesNotMatch(redirects, new RegExp(`^${to} `, 'm'), 'no chained redirect');
});

const convertedImages = [
  '/images/generated/hqc-restoration-interior',
  '/images/pedro-on-site-original',
  '/images/generated/hqc-workplace-detail',
  '/images/generated/hqc-kitchen-detail',
  '/images/generated/hqc-office-hero',
  '/images/luxury-home/richmond-living-room',
];

test('the six oversized PNGs are served as small WebP siblings and the originals are kept', async () => {
  const { readdir, stat } = await import('node:fs/promises');
  const files = [];
  const walk = async dir => {
    for (const entry of await readdir(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
      if (entry.isDirectory()) await walk(`${dir}/${entry.name}`);
      else if (/\.(astro|ts|js|mjs|css|json)$/.test(entry.name)) files.push(`${dir}/${entry.name}`);
    }
  };
  await walk('src');
  const sources = await Promise.all(files.map(async file => [file, await read(file)]));
  for (const image of convertedImages) {
    const png = await stat(new URL(`../public${image}.png`, import.meta.url));
    const webp = await stat(new URL(`../public${image}.webp`, import.meta.url));
    assert.ok(png.size > 1_000_000, `${image}.png is kept`);
    assert.ok(webp.size < 200_000, `${image}.webp is ${webp.size} bytes`);
    for (const [file, text] of sources) assert.ok(!text.includes(`${image}.png`), `${file} still references ${image}.png`);
    assert.ok(sources.some(([, text]) => text.includes(`${image}.webp`)), `${image}.webp is used`);
  }
});

test('London area pages link directly to the main home services and the booking page', async () => {
  const area = await read('src/pages/locations/london/[area].astro');
  for (const href of ['/end-of-tenancy-cleaning-london/', '/deep-cleaning-london/', '/essential-clean-london/', '/book-essential-clean/',
    '/home-cleaning-london/', '/property-facilities-cleaning-london/', '/commercial-cleaning-london/', '/complex-property-cleaning-london/']) {
    assert.ok(area.includes(`'${href}']`), href);
  }
});

test('the booking page is reachable from the Homes menus, home and price pages, and the residential quote form', async () => {
  const header = await read('src/components/Header.astro');
  assert.match(header, /<a class="nav-sub" href="\/book-essential-clean\/">Book Essential Clean™<\/a>/);
  assert.match(header, /<a class="mobile-link" href="\/book-essential-clean\/">Book Essential Clean™<\/a>/);
  const { outcomePages } = await import('../src/data/outcome-pages.ts').catch(async () => {
    const { build } = await import('esbuild');
    const out = await build({ entryPoints: [new URL('../src/data/outcome-pages.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node' });
    return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  });
  for (const slug of ['home-cleaning-london', 'cleaning-prices-london']) {
    const page = outcomePages.find(p => p.slug === slug);
    assert.deepEqual(page.related.at(-1), { label: 'Book Essential Clean™', href: '/book-essential-clean/' }, slug);
    assert.equal(page.related.length, 4, slug);
  }
  const { destinationThumbnails } = await import('../src/data/card-imagery.ts').catch(async () => {
    const { build } = await import('esbuild');
    const out = await build({ entryPoints: [new URL('../src/data/card-imagery.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node' });
    return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  });
  assert.ok(destinationThumbnails['book-essential-clean']?.length > 0, 'booking related card has a thumbnail');
  const quote = await read('src/pages/request-a-quote.astro');
  assert.match(quote, /<p id="essential-booking-note"[^>]*>Looking to request an Essential Clean™ booking directly\? <a [^>]*href="\/book-essential-clean\/">Open the Essential Clean™ booking form →<\/a><\/p>/);
  assert.match(quote, /getElementById\('essential-booking-note'\)\?\.classList\.toggle\('hidden', route !== 'residential'\)/);
});

test('the feedback reference placeholder does not show an example address', async () => {
  const feedback = await read('src/pages/feedback.astro');
  assert.match(feedback, /placeholder="Service address or booking reference"/);
  assert.doesNotMatch(feedback, /Example Street|Booking #1234/);
});
