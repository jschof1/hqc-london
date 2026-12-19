import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const source = (await readFile(new URL('../src/scripts/posthog.ts', import.meta.url), 'utf8'))
  .replace("import('posthog-js')", 'loadPostHog()');

async function browser({ hostname = 'highqualityclean.co.uk', token = 'phc_test', delayed = false, fail = false, attribution } = {}) {
  const window = new EventTarget();
  const stored = new Map(attribution === undefined ? [] : [['hqc:attribution', attribution]]);
  window.sessionStorage = { getItem: key => stored.get(key) ?? null };
  window.hqcCookiePreferences = { analytics: false };
  const document = new EventTarget();
  const location = { hostname, origin: `https://${hostname}`, pathname: '/request-a-quote/', search: '?email=private@example.test', hash: '#private' };
  const captures = [];
  let imports = 0;
  let initializes = 0;
  let optedOut = true;
  let options;
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const sdk = {
    init(_token, config) { initializes++; options = config; return sdk; },
    opt_in_capturing() { optedOut = false; },
    opt_out_capturing() { optedOut = true; },
    set_config(settings) { Object.assign(options, settings); },
    reset() {},
    capture(event, properties = {}) {
      if (optedOut) return;
      const result = options.before_send({ event, properties: {
        token: 'phc_test', distinct_id: 'anonymous-browser', $lib: 'web',
        $current_url: location.origin + location.pathname + location.search + location.hash,
        $referrer: 'https://example.test/private?email=private@example.test',
        $initial_current_url: 'https://example.test/private', $set: { email: 'private@example.test' },
        utm_campaign: 'private@example.test', gclid: 'advertising-id', ...properties,
      } });
      if (result) captures.push(JSON.parse(JSON.stringify(result)));
    },
  };
  const { outputFiles } = await build({
    stdin: { contents: source, loader: 'ts', resolveDir: new URL('../src/scripts/', import.meta.url).pathname },
    bundle: true, write: false, format: 'iife', target: 'es2022',
    define: {
      'import.meta.env.PUBLIC_POSTHOG_PROJECT_TOKEN': JSON.stringify(token),
      'import.meta.env.PUBLIC_POSTHOG_HOST': JSON.stringify('https://eu.i.posthog.com'),
    },
  });
  class HTMLFormElement {}
  vm.runInNewContext(outputFiles[0].text, {
    HTMLFormElement,
    window, document, location, URL,
    loadPostHog: async () => { imports++; if (delayed) await hold; if (fail) throw new Error('blocked'); return { default: sdk }; },
  });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const consent = async analytics => {
    window.hqcCookiePreferences = { analytics };
    window.dispatchEvent(new Event('hqc:cookie-preferences-updated'));
    await settle();
  };
  const interaction = (name, props) => window.dispatchEvent(new CustomEvent('hqc:analytics-interaction', { detail: { name, props } }));
  return { window, document, location, HTMLFormElement, sdk, captures, consent, release, settle, interaction,
    get imports() { return imports; }, get initializes() { return initializes; }, get options() { return options; } };
}

test('no SDK import or queued events before consent, or after rejection', async () => {
  const b = await browser();
  b.window.dispatchEvent(new CustomEvent('hqc:conversion', { detail: { event: 'phone_click' } }));
  b.interaction('quote_route_selected', { route: 'property' });
  await b.consent(false);
  assert.equal(b.imports, 0);
  assert.equal(b.captures.length, 0);
  await b.consent(true);
  assert.deepEqual(b.captures.map(e => e.event), ['$pageview']);
  assert.equal(b.options.disable_session_recording, true);
  assert.equal(b.options.autocapture, false);
  assert.equal(b.options.person_profiles, 'never');
});

test('withdrawal stops capture immediately, and reacceptance resumes once', async () => {
  const b = await browser();
  await b.consent(true);
  await b.consent(false);
  assert.equal(b.options.disable_persistence, true);
  b.sdk.capture('quote_submitted', { route: 'residential' });
  assert.equal(b.captures.length, 1);
  await b.consent(true);
  assert.equal(b.initializes, 1);
  assert.equal(b.options.disable_persistence, false);
  assert.equal(b.imports, 1);
  assert.equal(b.captures.length, 2);
});

test('withdrawal during SDK download prevents initialization', async () => {
  const b = await browser({ delayed: true });
  await b.consent(true);
  await b.consent(false);
  b.release();
  await b.settle();
  assert.equal(b.initializes, 0);
  assert.equal(b.captures.length, 0);
  await b.consent(true);
  assert.equal(b.initializes, 1);
});

test('SDK-added and supplied personal fields are removed from every allowed event', async () => {
  const b = await browser();
  await b.consent(true);
  b.sdk.capture('quote_submitted', {
    route: 'commercial', quote_flow: 'routed', service: 'private@example.test',
    email: 'private@example.test', href: 'tel:0123456789', name: 'Private Name',
  });
  b.sdk.capture('$exception', { message: 'private@example.test' });
  const event = b.captures.at(-1);
  assert.equal(event.event, 'quote_submitted');
  assert.equal(event.properties.route, 'commercial');
  assert.equal(event.properties.$current_url, 'https://highqualityclean.co.uk/request-a-quote/');
  assert.equal(event.properties.site_environment, 'production');
  assert.equal(/private|advertising-id|0123456789/.test(JSON.stringify(b.captures)), false);
  assert.equal(b.captures.length, 2);
});

test('navigation records one pageview per path and custom actions are not duplicated', async () => {
  const b = await browser();
  await b.consent(true);
  b.document.dispatchEvent(new Event('astro:page-load'));
  b.window.dispatchEvent(new Event('popstate'));
  assert.equal(b.captures.length, 1);
  b.location.pathname = '/contact/';
  b.document.dispatchEvent(new Event('astro:page-load'));
  b.window.dispatchEvent(new CustomEvent('hqc:conversion', { detail: { event: 'phone_click', href: 'tel:123' } }));
  b.window.dispatchEvent(new CustomEvent('hqc:conversion', { detail: { event: 'enquiry_route_selected', route: 'commercial' } }));
  assert.deepEqual(b.captures.map(e => e.event), ['$pageview', '$pageview', 'phone_click', 'enquiry_route_selected']);
});

test('previews, localhost, other clients and missing configuration stay disabled', async () => {
  for (const options of [{ hostname: 'analytics-check.hqc-london.pages.dev' }, { hostname: 'localhost' }, { hostname: 'other-client.pages.dev' }, { token: '' }]) {
    const b = await browser(options);
    await b.consent(true);
    b.interaction('quote_route_selected', { route: 'property' });
    assert.equal(b.imports, 0);
    assert.equal(b.captures.length, 0);
  }
});

test('one receipt per attempt and no conversion for previews or withdrawn consent', async () => {
  const b = await browser();
  const form = new b.HTMLFormElement();
  form.id = 'contact-form';
  const stage = value => b.window.dispatchEvent(new CustomEvent('hqc:form-stage', { detail: { form, stage: value } }));
  await b.consent(true);
  for (const value of ['attempted', 'preview', 'receipt', 'attempted', 'error', 'receipt', 'attempted', 'receipt', 'receipt']) stage(value);
  stage('attempted');
  await b.consent(false);
  await b.consent(true);
  stage('receipt');
  assert.deepEqual(b.captures.map(e => e.event), ['$pageview', 'contact_form_submitted', '$pageview']);
});

test('an unavailable SDK fails quietly without creating events', async () => {
  const b = await browser({ fail: true });
  await b.consent(true);
  assert.equal(b.captures.length, 0);
  assert.equal(b.initializes, 0);
});

test('only consented interactions survive SDK startup, and withdrawal discards pending diagnostics', async () => {
  const b = await browser({ delayed: true });
  b.interaction('quote_route_selected', { route: 'residential' });
  await b.consent(true);
  b.interaction('form_started', { form: 'quote', route: 'residential' });
  await b.consent(false);
  b.interaction('form_receipt', { form: 'quote', route: 'residential' });
  await b.consent(true);
  b.interaction('quote_route_selected', { route: 'commercial' });
  b.interaction('quote_service_selected', { service: 'office' });
  b.release();
  await b.settle();
  assert.deepEqual(b.captures.map(e => e.properties.interaction ?? e.event), [
    '$pageview', 'quote_route_selected', 'quote_service_selected',
  ]);
  assert.equal(b.captures[1].properties.route, 'commercial');
});

test('interaction transport revalidates names, properties, page and referrer classifications', async () => {
  const b = await browser();
  b.location.pathname = '/private@example.test';
  b.document.referrer = 'https://www.google.co.uk/private?q=private@example.test#secret';
  await b.consent(true);
  b.interaction('form_preview', { form: 'quote' });
  b.interaction('invented_event', { form: 'quote' });
  b.interaction('form_validation', { form: 'quote', route: 'property', service: 'portfolio', step: 'identity',
    reason: 'required', email: 'private@example.test', destination: '/private@example.test', acquisition_source: 'fake' });
  b.sdk.capture('hqc_interaction', { interaction: 'navigation_clicked', destination: '/contact/', placement: 'header',
    category: 'internal', referrer: 'private@example.test', page_type: 'fake', seconds: 'unbounded' });
  b.sdk.capture('hqc_interaction', { interaction: 'invented_event' });
  assert.equal(b.captures.length, 3);
  assert.deepEqual(b.captures[1].properties, {
    token: 'phc_test', distinct_id: 'anonymous-browser', $lib: 'web', $current_url: 'https://highqualityclean.co.uk/other/',
    $pathname: '/other/', $geoip_disable: true, page_type: 'other', acquisition_source: 'google',
    site_environment: 'production', tracking_version: 'hqc-posthog-v3', interaction: 'form_validation',
    form: 'quote', route: 'property', service: 'portfolio', step: 'identity', reason: 'required',
  });
  assert.equal(b.captures[2].properties.destination, '/contact/');
  assert.equal(b.captures[2].properties.seconds, undefined);
  assert.equal(/private|advertising-id/.test(JSON.stringify(b.captures)), false);
});


test('candidate CTA controls emit each existing named click once', async () => {
  const b = await browser();
  const click = (name, href) => {
    const link = Object.assign(new URL(href), {dataset: {track: name}});
    const event = new Event('click');
    Object.defineProperty(event, 'target', {value: {closest: selector => selector === 'a' ? link : null}});
    b.document.dispatchEvent(event);
  };
  click('find_my_service', 'https://highqualityclean.co.uk/#find-my-service');
  await b.consent(true);
  for (const [name, path] of [['find_my_service', '/#find-my-service'], ['request_quote', '/request-a-quote/'], ['primary_cta', '/request-a-quote/'], ['secondary_cta', '/contact/']]) {
    const href = 'https://highqualityclean.co.uk' + path;
    click(name, href);
    click(name, href);
    b.window.dispatchEvent(new CustomEvent('hqc:conversion', {detail: {event: name}}));
  }
  assert.deepEqual(b.captures.map(e => e.event), ['$pageview', 'find_my_service', 'request_quote', 'primary_cta', 'secondary_cta']);
});

test('later pages keep the consented landing source as a fixed category only', async () => {
  const landing = JSON.stringify({ landingPage: 'https://highqualityclean.co.uk/', referrer: 'https://www.google.co.uk',
    utm: { utm_source: 'private@example.test', utm_campaign: 'private-campaign' } });
  const b = await browser({ attribution: landing });
  b.document.referrer = 'https://highqualityclean.co.uk/services/';
  await b.consent(true);
  b.window.dispatchEvent(new CustomEvent('hqc:conversion', { detail: { event: 'enquiry_route_selected', route: 'commercial' } }));
  assert.deepEqual(b.captures.map(e => e.properties.acquisition_source), ['google', 'google']);
  // The slug-shaped campaign name is kept on every event; the address-shaped source never is.
  assert.deepEqual(b.captures.map(e => [e.properties.utm_source, e.properties.utm_campaign]), [[undefined, 'private-campaign'], [undefined, 'private-campaign']]);
  assert.equal(/@|example\.test|https:\/\/www\.google/.test(JSON.stringify(b.captures)), false);
});

test('campaign sources map to known categories and everything else stays unattributed', async () => {
  const cases = [
    [{ referrer: '', utm: { utm_source: 'Facebook' } }, 'facebook', { utm_source: 'facebook' }],
    // Raw whitespace and phone-like values are dropped, not trimmed or repaired.
    [{ referrer: '', utm: { utm_source: ' facebook ' } }, 'unattributed'],
    [{ referrer: '', utm: { utm_source: '020-7946-0999', utm_medium: 'tel_07824_390336', utm_campaign: ' a ' } }, 'unattributed'],
    [{ referrer: '', utm: { utm_source: 'ig' } }, 'instagram', { utm_source: 'ig' }],
    [{ referrer: 'https://unknown.example', utm: { utm_source: 'newsletter' } }, 'unattributed', { utm_source: 'newsletter' }],
    [{ referrer: 'https://evil.example/?email=private@example.test' }, 'unattributed'],
    ['not json', 'unattributed'],
    [undefined, 'unattributed'],
  ];
  for (const [value, expected, tags = {}] of cases) {
    const b = await browser({ attribution: value === undefined || typeof value === 'string' ? value : JSON.stringify(value) });
    await b.consent(true);
    assert.equal(b.captures[0].properties.acquisition_source, expected);
    const { utm_source, utm_medium, utm_campaign } = b.captures[0].properties;
    assert.deepEqual(JSON.parse(JSON.stringify({ utm_source, utm_medium, utm_campaign })), tags);
    assert.equal(/private|unknown|evil/.test(JSON.stringify(b.captures)), false);
  }
});

test('the tab keeps its stored first touch when a later referrer is also recognised', async () => {
  const b = await browser({ attribution: JSON.stringify({ referrer: 'https://www.bing.com', utm: {} }) });
  b.document.referrer = 'https://l.facebook.com/l.php?u=private';
  await b.consent(true);
  assert.equal(b.captures[0].properties.acquisition_source, 'bing');
});

test('stored attribution is ignored before consent and on previews', async () => {
  const value = JSON.stringify({ referrer: 'https://www.google.com', utm: {} });
  const pre = await browser({ attribution: value });
  pre.sdk.capture('$pageview');
  assert.equal(pre.captures.length, 0);
  const preview = await browser({ attribution: value, hostname: 'analytics-check.hqc-london.pages.dev' });
  await preview.consent(true);
  assert.equal(preview.imports, 0);
  assert.equal(preview.captures.length, 0);
});

test('tagged Google Business Profile and partner links name their own channel', async () => {
  const cases = [
    [{ referrer: '', utm: { utm_source: 'google', utm_medium: 'organic', utm_campaign: 'gbp_listing' } }, 'gbp'],
    [{ referrer: 'https://www.google.com', utm: { utm_source: 'google', utm_medium: 'organic', utm_campaign: 'gbp-post' } }, 'gbp'],
    [{ referrer: '', utm: { utm_source: 'google', utm_campaign: 'gbp' } }, 'gbp'],
    [{ referrer: 'https://www.facebook.com', utm: { utm_source: 'clapham-lettings', utm_medium: 'referral' } }, 'partner'],
    [{ referrer: '', utm: { utm_source: 'clapham-lettings', utm_medium: 'Partner' } }, 'partner'],
    // Not a GBP prefix, and an unclean campaign cannot select a channel.
    [{ referrer: '', utm: { utm_source: 'gmb', utm_campaign: 'gbpx' } }, 'unattributed'],
    [{ referrer: '', utm: { utm_source: 'gmb', utm_campaign: 'gbp listing' } }, 'unattributed'],
    // Without a GBP campaign, a google source keeps the existing google category.
    [{ referrer: '', utm: { utm_source: 'google', utm_campaign: 'gbpx' } }, 'google'],
    [{ referrer: '', utm: { utm_source: 'someone@example.test', utm_medium: 'referral@example.test' } }, 'unattributed'],
  ];
  for (const [value, expected] of cases) {
    const b = await browser({ attribution: JSON.stringify(value) });
    await b.consent(true);
    assert.equal(b.captures[0].properties.acquisition_source, expected, JSON.stringify(value));
  }
});

test('only cleaned source, medium and campaign slugs travel with events, including interactions', async () => {
  const b = await browser({ attribution: JSON.stringify({ landingPage: 'https://highqualityclean.co.uk/?utm_source=x', referrer: '',
    utm: { utm_source: 'Clapham-Lettings', utm_medium: 'referral', utm_campaign: '020-7946-0999', utm_term: 'term', utm_content: 'content', utm_id: 'id' } }) });
  await b.consent(true);
  b.interaction('booking_page_viewed', {});
  b.sdk.capture('hqc_interaction', { interaction: 'booking_fallback_clicked', category: 'booking', placement: 'main', utm_source: 'injected' });
  assert.deepEqual(b.captures.map(e => e.properties.interaction ?? e.event), ['$pageview', 'booking_page_viewed', 'booking_fallback_clicked']);
  for (const event of b.captures) {
    assert.equal(event.properties.utm_source, 'clapham-lettings');
    assert.equal(event.properties.utm_medium, 'referral');
    assert.equal(event.properties.utm_campaign, undefined);
    for (const key of ['utm_term', 'utm_content', 'utm_id', 'gclid', 'landingPage', 'referrer']) assert.equal(event.properties[key], undefined, key);
    assert.equal(event.properties.acquisition_source, 'partner');
    assert.equal(event.properties.tracking_version, 'hqc-posthog-v3');
  }
  assert.equal(/7946|0999|injected|Clapham|term|content/.test(JSON.stringify(b.captures)), false);
});

test('phone numbers split by hyphens or underscores and raw whitespace never reach PostHog', async () => {
  for (const utm of [
    { utm_source: '020-7946-0999', utm_medium: 'referral', utm_campaign: 'tel_07824_390336' },
    { utm_source: 'tel-020-8870-3925', utm_medium: 'referral', utm_campaign: '44_7824_390336' },
    { utm_source: ' a ', utm_medium: 'referral', utm_campaign: 'spring offer' },
  ]) {
    const b = await browser({ attribution: JSON.stringify({ referrer: '', utm }) });
    await b.consent(true);
    const [event] = b.captures;
    assert.equal(event.properties.utm_source, undefined, JSON.stringify(utm));
    assert.equal(event.properties.utm_campaign, undefined, JSON.stringify(utm));
    assert.equal(event.properties.utm_medium, 'referral');
    assert.doesNotMatch(JSON.stringify(b.captures), /7946|0999|7824|390336|8870|3925|spring|" a "/);
  }
});

test('the booking page start signal is not a PostHog event; page views and booking-link clicks are', async () => {
  const b = await browser();
  await b.consent(true);
  b.window.dispatchEvent(new CustomEvent('hqc:conversion', { detail: { event: 'booking_request_started' } }));
  b.interaction('booking_request_started', {});
  b.interaction('booking_page_viewed', {});
  b.interaction('booking_fallback_clicked', { category: 'booking', placement: 'main' });
  assert.deepEqual(b.captures.map(e => e.properties.interaction ?? e.event), ['$pageview', 'booking_page_viewed', 'booking_fallback_clicked']);
});

test('the layout keeps campaign values with the same slug rule as the shared sanitiser', async () => {
  const { cleanTag, cleanCampaign, channelOf } = await import('../src/lib/attribution.js');
  const layout = await readFile(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  const inline = layout.match(/const cleanTag = (\(value\) => \{[\s\S]*?\n {8}\});/)[1];
  const layoutClean = vm.runInNewContext(`(${inline})`);
  const samples = ['google', ' GBP_Listing ', 'clapham-lettings', 'partner_2026', 'a'.repeat(48), 'a'.repeat(49), '-lead', '_x',
    'gbp listing', 'someone@example.test', 'call-07123456789', 'ref-123456', 'ref-12345', 'https://x.test', '', '   ', 'café', 'x/y', null, undefined, 42, {},
    '020-7946-0999', 'tel_07824_390336', 'tel-020-8870-3925', '44_7824_390336', '1-2-3-4-5-6', '1_2-3__4--5_6', '12345-x', 'spring-2026-12',
    ' a ', 'a ', ' a', '\ta', 'a\nb', 'a\u00a0b', 'GBP_Listing', ['gbp'], '2'.repeat(5)];
  for (const value of samples) assert.equal(layoutClean(value), cleanTag(value), JSON.stringify(value));
  assert.equal(cleanTag('GBP_Listing'), 'gbp_listing');
  // Raw whitespace anywhere is rejected before case folding, never trimmed.
  for (const value of [' GBP_Listing ', ' a ', 'a ', ' a', '\ta', 'a\nb']) assert.equal(cleanTag(value), '', JSON.stringify(value));
  // Six or more digits split by hyphens or underscores (phone numbers) are rejected.
  for (const value of ['020-7946-0999', 'tel_07824_390336', 'tel-020-8870-3925', '44_7824_390336', '1-2-3-4-5-6', '1_2-3__4--5_6', 'spring-2026-12']) {
    assert.equal(cleanTag(value), '', value);
  }
  assert.equal(cleanTag('12345-x'), '12345-x');
  assert.equal(cleanTag('partner_2026'), 'partner_2026');
  assert.equal(cleanTag('a'.repeat(49)), '');
  assert.equal(cleanTag('someone@example.test'), '');
  assert.equal(cleanTag('call-07123456789'), '');
  assert.deepEqual(cleanCampaign({ utm_source: 'Google', utm_term: 'x', utm_campaign: 'gbp' }), { utm_source: 'google', utm_medium: '', utm_campaign: 'gbp' });
  assert.deepEqual(cleanCampaign('not an object'), { utm_source: '', utm_medium: '', utm_campaign: '' });
  assert.equal(channelOf({ utm_campaign: 'gbp_listing' }), 'gbp');
  assert.equal(channelOf({ utm_medium: 'partner' }), 'partner');
  assert.equal(channelOf({ utm_medium: 'referral', utm_campaign: 'gbp' }), 'gbp');
  assert.equal(channelOf({ utm_medium: 'cpc', utm_campaign: 'spring' }), '');
  assert.equal(channelOf(undefined), '');
  // The capture itself goes through cleanTag, not the earlier trim-and-truncate.
  assert.match(layout, /const value = cleanTag\(landing\.searchParams\.get\(key\)\);/);
  assert.doesNotMatch(layout, /\.trim\(\)\.slice\(0, 120\)/);
});

test('the consented head capture never stores a phone-like or space-padded campaign tag', async () => {
  const layout = await readFile(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  const script = layout.match(/<script is:inline>([\s\S]*?applyAttributionConsent[\s\S]*?)<\/script>/)[1];
  const session = new Map();
  const storage = values => ({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) });
  const window = {
    addEventListener() {},
    localStorage: storage(new Map([['hqc:cookie-preferences:v1', JSON.stringify({ version: 1, analytics: true })]])),
    sessionStorage: storage(session),
    location: { href: 'https://highqualityclean.co.uk/?utm_source=020-7946-0999&utm_medium=+referral+&utm_campaign=tel_07824_390336&utm_term=tel-020-8870-3925&utm_id=44_7824_390336&utm_content=flyer' },
  };
  vm.runInNewContext(script, { window, URL, document: { referrer: '' } });
  assert.deepEqual(JSON.parse(session.get('hqc:attribution')).utm, { utm_content: 'flyer' });
});
