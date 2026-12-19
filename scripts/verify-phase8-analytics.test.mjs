import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { canonicalSitemapPaths } from './sitemap-routes.mjs';

const bundle = async path => (await build({ entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'esm' })).outputFiles[0].text;
const contract = await import(`data:text/javascript;base64,${Buffer.from(await bundle('src/scripts/analytics-contract.js')).toString('base64')}`);
const adapter = (await build({ entryPoints: ['src/scripts/analytics.js'], bundle: true, write: false, format: 'iife' })).outputFiles[0].text;

test('Phase8 analytics preserves known paths and removes customer values, queries and unknown properties', () => {
  for (const path of canonicalSitemapPaths) assert.equal(contract.safePath(path), path);
  const poison = 'private-person@example.invalid';
  const data = contract.payload('cta_clicked', { category: 'phone', email: poison, destination: '/contact/', reason: poison },
    { hostname: contract.previewDomain, pathname: `/unknown/${poison}` }, `https://www.google.com/?q=${poison}`);
  assert.equal(data.u, `https://${contract.previewDomain}/other/`);
  assert.equal(data.r, 'https://www.google.com/');
  assert.deepEqual(data.p, { category: 'phone', destination: '/contact/', page_type: 'other', environment: 'staging' });
  assert.ok(!JSON.stringify(data).includes(poison));
  for (const host of ['localhost', 'other.hqc-london.pages.dev', 'unknown.example']) assert.equal(contract.dataset(host), null);
  assert.equal(contract.payload('form_preview', {}, { hostname: 'highqualityclean.co.uk', pathname: '/' }), null);
  assert.equal(contract.payload('invented_event', {}, { hostname: contract.previewDomain, pathname: '/' }), null);
});

function fixture(host = contract.previewDomain) {
  const events = [], interactions = [], listeners = {}, documentListeners = {};
  class Element {}
  class Form {
    id = 'routed-quote-form';
    dataset = { analyticsRouteReady: 'property' };
    querySelector() { return { value: 'Agency or Portfolio Support' }; }
  }
  const form = new Form();
  const window = { hqcCookiePreferences: { analytics: false }, addEventListener: (name, fn) => { listeners[name] = fn; },
    dispatchEvent: event => { interactions.push({ type: event.type, detail: JSON.parse(JSON.stringify(event.detail)) }); } };
  vm.runInNewContext(adapter, {
    location: { hostname: host, pathname: '/request-a-quote/', href: `https://${host}/request-a-quote/?private=ignored` },
    window, document: { referrer: '', addEventListener: (name, fn) => { documentListeners[name] = fn; }, getElementById: () => form,
      querySelector: () => ({ dataset: { route: 'property' } }), querySelectorAll: () => [] },
    HTMLFormElement: Form, Element, CustomEvent, localStorage: { getItem: () => null }, navigator: {}, performance: { now: () => 1 },
    IntersectionObserver: class { observe() {} disconnect() {} }, setInterval() {}, AbortController, URL,
    fetch: async (url, options) => { events.push({ url, options, body: JSON.parse(options.body) }); },
  });
  return {
    events, interactions, window,
    emit: (name, detail) => listeners[name]?.({ detail }),
    click: (href, parent) => {
      const target = new Element();
      target.getAttribute = () => href;
      target.hasAttribute = () => false;
      target.closest = selector => selector === 'a[href]' ? target : selector === parent ? target : null;
      documentListeners.click?.({ target });
    },
    // Clicks a link with its real ancestor chain (outermost first, the link last),
    // so the adapter's closest() placement checks see the actual markup.
    clickChain: chain => {
      const link = chain.at(-1);
      const target = new Element();
      target.getAttribute = name => link.attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? null;
      target.hasAttribute = name => new RegExp(`(?:^|\\s)${name}(?:=|\\s|$)`).test(link.attrs);
      target.closest = selector => {
        const parts = selector.split(',').map(part => part.trim());
        const hit = [...chain].reverse().some(el => parts.some(part => part === 'a[href]' ? el === link
          : part.startsWith('#') ? el.id === part.slice(1) : el.name === part));
        return hit ? target : null;
      };
      documentListeners.click?.({ target });
    },
  };
}

// Every Launch27 link on a page with its ancestor elements, read from the page source.
function launch27Chains(page) {
  const markup = page.replace(/^---[\s\S]*?---/, '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
  const voids = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'embed', 'track', 'area', 'col', 'base', 'param']);
  const stack = [], chains = [];
  for (const [, closing, rawName, attrs] of markup.matchAll(/<(\/?)([A-Za-z][\w.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    const name = rawName.toLowerCase();
    if (closing) {
      const index = stack.map(el => el.name).lastIndexOf(name);
      if (index >= 0) stack.length = index;
      continue;
    }
    const element = { name, id: attrs.match(/(?:^|\s)id="([^"]+)"/)?.[1] ?? '', attrs: attrs.trim() };
    if (name === 'a' && /(?:^|\s)href="https:\/\/highqualitycleanlimited\.launch27\.com\//.test(attrs)) chains.push([...stack, element]);
    if (!attrs.trim().endsWith('/') && !voids.has(name)) stack.push(element);
  }
  return chains;
}

test('real adapter gates consent, isolates previews, deduplicates receipts and honours withdrawal', () => {
  const f = fixture();
  const stage = value => f.emit('hqc:form-stage', { id: 'routed-quote-form', stage: value });
  stage('attempted'); stage('receipt');
  assert.equal(f.events.length, 0);
  f.window.hqcCookiePreferences.analytics = true;
  f.emit('hqc:cookie-preferences-updated');
  f.emit('hqc:cookie-preferences-updated');
  assert.equal(f.events.filter(e => e.body.n === 'pageview').length, 1);
  assert.equal(f.events.find(e => e.body.n === 'quote_route_selected').body.p.route, 'property');
  stage('attempted'); stage('preview'); stage('receipt');
  assert.equal(f.events.filter(e => e.body.n === 'form_preview').length, 1);
  assert.equal(f.events.filter(e => e.body.n === 'form_receipt').length, 0);
  stage('attempted'); stage('error');
  assert.equal(f.events.filter(e => e.body.n === 'form_error').length, 1);
  stage('attempted'); stage('receipt'); stage('receipt');
  assert.equal(f.events.filter(e => e.body.n === 'form_receipt').length, 1);
  for (const event of f.events) {
    assert.equal(event.url, contract.endpoint);
    assert.equal(event.options.credentials, 'omit');
    assert.equal(event.options.referrerPolicy, 'no-referrer');
    assert.equal(event.body.d, contract.previewDomain);
  }
  f.window.hqcCookiePreferences.analytics = false;
  f.emit('hqc:cookie-preferences-updated');
  const count = f.events.length;
  stage('attempted'); stage('receipt');
  assert.equal(f.events.length, count);
  assert.deepEqual(f.interactions, []);
  const unknown = fixture('unknown.example');
  unknown.window.hqcCookiePreferences.analytics = true;
  unknown.emit('hqc:cookie-preferences-updated');
  assert.equal(unknown.events.length, 0);
  assert.deepEqual(unknown.interactions, []);
});

test('consented production clicks and accepted enquiries emit only the existing named goals', () => {
  const f = fixture('highqualityclean.co.uk');
  f.click('mailto:hello@example.test', 'footer');
  assert.equal(f.events.length, 0);
  f.window.hqcCookiePreferences.analytics = true;
  f.emit('hqc:cookie-preferences-updated');
  f.click('mailto:hello@example.test', 'footer');
  f.click('mailto:hello@example.test', 'main');
  f.click('tel:+44208703925', 'footer');
  f.click('https://wa.me/44208703925', 'main');
  const stage = value => f.emit('hqc:form-stage', { id: 'routed-quote-form', stage: value });
  stage('attempted'); stage('preview'); stage('receipt');
  stage('attempted'); stage('receipt'); stage('receipt');
  assert.deepEqual(f.events.map(e => e.body.n).filter(name => name.startsWith('Website ')), [
    'Website Email Click', 'Website Phone Click', 'Website WhatsApp Click', 'Website Enquiry Accepted',
  ]);
  assert.equal(f.events.some(e => ['cta_clicked', 'form_receipt', 'form_preview'].includes(e.body.n)), false);
});

test('production bridge forwards safe original interaction names after consent and deduplication', () => {
  const f = fixture('highqualityclean.co.uk');
  const stage = (value, reason) => f.emit('hqc:form-stage', { id: 'routed-quote-form', stage: value, reason });
  stage('attempted');
  f.window.hqcCookiePreferences.analytics = true;
  f.emit('hqc:cookie-preferences-updated');
  f.emit('hqc:cookie-preferences-updated');
  stage('receipt');
  f.click('tel:+44208703925', 'footer');
  f.click('tel:+44208703925', 'footer');
  stage('attempted'); stage('attempted'); stage('error', 'private@example.test'); stage('receipt');
  stage('attempted'); stage('receipt'); stage('receipt');
  f.emit('hqc:conversion', { event: 'essential_offer_cta_book' });
  f.emit('hqc:conversion', { event: 'essential_offer_cta_book' });
  f.window.hqcCookiePreferences.analytics = false;
  f.emit('hqc:cookie-preferences-updated');
  f.click('https://highqualityclean.co.uk/contact/', 'main');
  stage('attempted'); stage('receipt');
  assert.ok(f.interactions.every(event => event.type === 'hqc:analytics-interaction'));
  assert.deepEqual(f.interactions.map(event => event.detail.name), [
    'quote_route_selected', 'quote_service_selected', 'cta_clicked', 'form_started', 'form_attempted',
    'form_error', 'form_attempted', 'form_receipt', 'offer_clicked',
  ]);
  const receipt = f.events.find(event => event.body.n === 'Website Enquiry Accepted').body;
  assert.deepEqual(f.interactions.find(event => event.detail.name === 'form_receipt').detail.props, receipt.p);
  assert.equal(receipt.p.service, 'portfolio');
  assert.equal(f.interactions.find(event => event.detail.name === 'cta_clicked').detail.props.placement, 'footer');
  assert.equal(JSON.stringify(f.interactions).includes('private@example.test'), false);
});

test('first touch is captured at landing-page opt-in, preserved across pages and cleared on withdrawal', async () => {
  const layout = await readFile(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  const source = layout.match(/<script is:inline>([\s\S]*?applyAttributionConsent[\s\S]*?)<\/script>/)[1];
  const preference = new Map(), session = new Map(), listeners = new Map();
  const storage = values => ({ getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) });
  const window = {
    addEventListener: (name, fn) => listeners.set(name, fn),
    localStorage: storage(preference), sessionStorage: storage(session),
    location: {href: 'https://highqualityclean.co.uk/?utm_source=landing&utm_private=ignored&email=private#fragment'},
  };
  const preferenceKey = 'hqc:cookie-preferences:v1', key = 'hqc:attribution';
  const save = analytics => preference.set(preferenceKey, JSON.stringify({version: 1, analytics}));
  const context = {window, URL, document: {referrer:'https://www.google.com/?q=private'}};
  vm.runInNewContext(source, context);
  assert.equal(session.has(key), false);
  save(true);
  listeners.get('hqc:cookie-preferences-updated')();
  const landing = session.get(key);
  assert.deepEqual(JSON.parse(landing), {landingPage:'https://highqualityclean.co.uk/',referrer:'https://www.google.com',utm:{utm_source:'landing'}});
  window.location.href = 'https://highqualityclean.co.uk/request-a-quote/?utm_source=other';
  vm.runInNewContext(source, context);
  assert.equal(session.get(key), landing);
  save(false);
  listeners.get('storage')({key:preferenceKey});
  assert.equal(session.has(key), false);
  save(true);
  listeners.get('hqc:cookie-preferences-updated')();
  assert.equal(JSON.parse(session.get(key)).utm.utm_source, 'other');
  save(false);
  listeners.get('hqc:cookie-preferences-updated')();
  assert.equal(session.has(key), false);
});

test('the booking page resizes its Launch27 frame from either height message, only from that frame, within bounds', async () => {
  const page = await readFile(new URL('../src/pages/book-essential-clean.astro', import.meta.url), 'utf8');
  const source = page.match(/<script is:inline>([\s\S]*?)<\/script>/)[1];
  const listeners = {};
  const frameWindow = {}, otherWindow = {};
  const iframe = { contentWindow: frameWindow, style: {} };
  const conversions = [];
  const window = {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    dispatchEvent: event => conversions.push(event.detail.event),
  };
  vm.runInNewContext(source, { window, document: { getElementById: id => (id === 'booking-widget-iframe' ? iframe : null) }, CustomEvent });
  const origin = 'https://highqualitycleanlimited.launch27.com';
  const send = (data, { from = origin, source: sender = frameWindow } = {}) => {
    iframe.style.height = 'unset';
    listeners.message({ origin: from, source: sender, data });
    return iframe.style.height;
  };
  assert.equal(send({ type: 'iframeHeight', height: 1234.2 }), '1235px');
  assert.equal(send({ value: 12559, iframeId: 'launch27-widget' }), '12559px');
  assert.equal(send({ value: '900', iframeId: 'x' }), '900px');
  assert.equal(send({ value: ' 900.4 ', iframeId: 'x' }), '901px');
  assert.equal(send({ type: 'iframeHeight', height: 20000 }), '20000px');
  assert.equal(send({ type: 'iframeHeight', height: 300 }), '300px');
  for (const data of [{ type: 'iframeHeight', height: 20001 }, { value: 299, iframeId: 'x' }, { value: 1200 }, { height: 1200 },
    { type: 'iframeHeight', height: 'tall' }, { type: 'iframeHeight', height: Infinity }, { value: null, iframeId: 'x' },
    { value: '', iframeId: 'x' }, 'iframeHeight:1200', null, 1200,
    // Arrays, objects and loose strings are never coerced into a height.
    { value: [900], iframeId: 'x' }, { type: 'iframeHeight', height: [900] }, { value: { toString: 1 }, iframeId: 'x' },
    { value: { valueOf: () => 900 }, iframeId: 'x' }, { value: '0x400', iframeId: 'x' }, { value: '1e3', iframeId: 'x' },
    { value: '900px', iframeId: 'x' }, { value: '-900', iframeId: 'x' }, { value: true, iframeId: 'x' }, { value: NaN, iframeId: 'x' }]) {
    assert.equal(send(data), 'unset', JSON.stringify(data));
  }
  assert.equal(send({ type: 'iframeHeight', height: 1200 }, { from: 'https://evil.example' }), 'unset');
  assert.equal(send({ type: 'iframeHeight', height: 1200 }, { from: 'https://highqualitycleanlimited.launch27.com.evil.example' }), 'unset');
  assert.equal(send({ type: 'iframeHeight', height: 1200 }, { source: otherWindow }), 'unset');
  listeners.load();
  assert.deepEqual(conversions, ['booking_request_started']);
});

test('the booking page offers a new-tab link and a phone jump to the form, both tracked as the existing booking link', async () => {
  const page = await readFile(new URL('../src/pages/book-essential-clean.astro', import.meta.url), 'utf8');
  const bar = page.match(/<div class="utility-book-bar[^"]*" role="group" aria-label="Essential Clean booking quick actions">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(bar, 'utility bar');
  assert.match(bar, /<a class="[^"]*" href="https:\/\/highqualitycleanlimited\.launch27\.com\/\?w_cleaning" target="_blank" rel="noopener noreferrer">Open booking form in a new tab /);
  assert.match(bar, /<a class="[^"]*\butility-book-jump\b[^"]*" href="#booking-form">Jump to booking form /);
  assert.match(page, /<style>[\s\S]*@media \(min-width: 1024px\) \{\s*\.utility-book-jump \{ display: none; \}/);
  assert.match(page, /<div id="booking-form" class="[^"]*\bscroll-mt-24\b[^"]*">\s*<iframe\s+id="booking-widget-iframe"/);
  // The bottom fallback is kept. Both Launch27 links share the analytics adapter's per-page booking dedup.
  assert.equal((page.match(/href="https:\/\/highqualitycleanlimited\.launch27\.com\/\?w_cleaning" target="_blank"/g) ?? []).length, 2);
  // The two real links, each with its actual ancestors: the top bar is a labelled group in main, not a nav,
  // so both resolve to placement main and share one dedup key.
  const chains = launch27Chains(page);
  assert.equal(chains.length, 2);
  assert.match(chains[0].at(-1).attrs, /class="hm-cta-link utility-inline-cta"/);
  assert.ok(chains[0].some(el => el.name === 'div' && /role="group"/.test(el.attrs)), 'top link sits in the group');
  for (const chain of chains) {
    assert.ok(chain.some(el => el.name === 'main'), 'inside main');
    assert.ok(!chain.some(el => ['nav', 'header', 'footer'].includes(el.name)), 'no nav, header or footer ancestor');
  }
  const clicked = clicks => {
    const f = fixture('highqualityclean.co.uk');
    f.window.hqcCookiePreferences.analytics = true;
    f.emit('hqc:cookie-preferences-updated');
    clicks.forEach(chain => f.clickChain(chain));
    return f.interactions.filter(event => event.detail.name.startsWith('booking')).map(event => [event.detail.name, event.detail.props.placement]);
  };
  assert.deepEqual(clicked([chains[0], chains[1], chains[0], chains[1]]), [['booking_fallback_clicked', 'main']]);
  assert.deepEqual(clicked([chains[1], chains[0]]), [['booking_fallback_clicked', 'main']]);
  // Guard: the same links under a nav would be counted twice, which is why the bar is not a nav.
  const navTop = [...chains[0].slice(0, -1), { name: 'nav', id: '', attrs: '' }, chains[0].at(-1)];
  assert.equal(clicked([navTop, chains[1]]).length, 2);
});
