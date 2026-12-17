import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import vm from 'node:vm';

// Bundle the real Astro route, with only its provider fetch replaced in each test.
const routes = {};
for (const kind of ['quote', 'contact', 'quick-form', 'discount', 'feedback']) {
  const result = await build({
    entryPoints: [new URL(`../src/pages/api/${kind}.ts`, import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'esm',
  });
  routes[kind] = (await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)).POST;
}

const quote = {
  route: 'residential', service: 'Deep Clean™', name: 'Intake Test',
  email: 'intake@example.test', phone: '020 7946 0999', postcode: 'SW1A 1AA',
  details: 'Test condition and access', privacy_consent: 'yes',
};
const env = {
  CONTACT_FORM_WEBHOOK: 'https://receiver.example.test/contact',
  QUOTE_FORM_WEBHOOK: 'https://receiver.example.test/quote',
  QUICK_FORM_WEBHOOK: 'https://receiver.example.test/quick',
  DISCOUNT_FORM_WEBHOOK: 'https://receiver.example.test/discount',
  FEEDBACK_WEBHOOK: 'https://receiver.example.test/feedback',
};
const request = (kind, body, host = 'highqualityclean.co.uk') => new Request(`https://${host}/api/${kind}/`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
async function withProvider(provider, run) {
  const original = globalThis.fetch;
  globalThis.fetch = provider;
  try { await run(); } finally { globalThis.fetch = original; }
}

test('HTTP 200 with application rejection must return 502, never form success', async () => {
  let calls = 0;
  await withProvider(async () => {
    calls++;
    return Response.json({ ok: false, error: 'rejected' });
  }, async () => {
    const response = await routes.quote({ request: request('quote', quote), locals: { runtime: { env } } });
    assert.equal(response.status, 502);
    assert.notEqual((await response.json()).ok, true);
    assert.equal(calls, 1);
  });
});

const invoke = (kind, body, options = {}) => routes[kind]({
  request: options.request ?? request(kind, body, options.host),
  locals: { runtime: { env: options.env ?? env } },
});
async function capture(run) {
  const calls = [];
  await withProvider(async (url, options) => {
    calls.push({ url, ...options, payload: JSON.parse(options.body) });
    return Response.json({ success: true });
  }, () => run(calls));
}
async function noFetch(run) {
  let calls = 0;
  await withProvider(async () => { calls++; throw new Error('Unexpected fetch'); }, run);
  assert.equal(calls, 0, 'invalid or preview submissions must not reach a receiver');
}

test('current routed quote maps dates, legacy notes and server-owned metadata', async () => capture(async calls => {
  const input = { ...quote, desired_date: '2026-11-03', checkout_date: '2026-11-02',
    address: '1 Test Street', service_context: 'deep-clean', buyer: 'homeowner', size: '800 sq ft',
    area: 'London', intent: 'moving', utm_source: 'test', source_page: '/request-a-quote/',
    source: 'forged', form_type: 'feedback', enquiry_type: 'contact', timestamp: 'forged',
    submission_id: 'forged', stage: 'won', privacy_notice_version: 'phase8-forged',
  };
  const response = await invoke('quote', input);
  assert.equal(response.status, 200);
  const result = await response.json();
  const { payload, signal, redirect, method, url } = calls[0];
  assert.equal(url, env.QUOTE_FORM_WEBHOOK);
  assert.equal(method, 'POST');
  assert.equal(redirect, 'manual');
  assert.ok(signal instanceof AbortSignal);
  assert.equal(payload.required_service_date, '2026-11-03');
  assert.equal(payload.checkout_date, '2026-11-02');
  assert.equal(payload.inspection_date, '');
  assert.equal(payload.move_in_date, '');
  assert.equal(payload.desired_date, payload.required_service_date);
  assert.equal('property_type' in payload, false, 'do not invent a building type from the sales route');
  for (const value of ['Test condition and access', 'Deep Clean™', '1 Test Street', '2026-11-03', 'deep-clean', 'homeowner', '800 sq ft', 'London', 'moving']) {
    assert.ok(payload.details.includes(value), `legacy details must retain ${value}`);
  }
  assert.equal(payload.form_type, 'quote');
  assert.equal(payload.source, 'request_a_quote');
  assert.equal(payload.enquiry_type, 'residential');
  assert.equal(payload.utm_source, 'test');
  assert.equal(payload.privacy_consent, 'yes');
  assert.equal('stage' in payload, false);
  assert.equal(payload.privacy_notice_version, 'phase8-batch6-2026-09-28');
  assert.equal(payload.email_marketing_consent, 'no');
  assert.match(payload.timestamp, /^\d{4}-\d\d-\d\dT/);
  assert.match(payload.submission_id, /^[0-9a-f-]{36}$/);
  assert.ok(payload.details.includes(payload.submission_id));
  assert.ok(payload.details.includes(payload.timestamp));
  assert.equal(result.submission_id, payload.submission_id);
  assert.equal(result.ok, true);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  await invoke('quote', input);
  assert.notEqual(calls[1].payload.submission_id, payload.submission_id, 'UUIDs correlate attempts, not deduplicate delivery');
}));

test('legacy detailed quote allows optional notes and keeps property and room fields', async () => capture(async calls => {
  const legacy = { name: quote.name, email: quote.email, phone: quote.phone, postcode: quote.postcode,
    service: 'office', property_type: 'flat', frequency: 'weekly', bedrooms: 'studio', bathrooms: '1', details: '',
  };
  assert.equal((await invoke('quote', legacy)).status, 200);
  const { payload } = calls[0];
  assert.equal(payload.source, 'website_detailed_quote_page');
  assert.equal(payload.property_type, 'flat');
  assert.equal(payload.bedrooms, 'studio');
  assert.equal(payload.bathrooms, '1');
  assert.equal(payload.frequency, 'weekly');
  assert.equal(payload.enquiry_type, 'commercial');
  assert.equal('operating_hours' in payload, false, 'legacy page does not require routed commercial fields');
}));

test('current commercial, property and complex routes follow current conditional requirements', async () => capture(async calls => {
  for (const buyer of ['', 'agency', 'property']) {
    const response = await invoke('quote', { ...quote, route: 'commercial', buyer, service: 'Office Cleaning',
      frequency: 'Weekly', operating_hours: 'After 6pm', mobilisation_requirements: 'Start next month', tupe_context: 'Unknown',
    });
    assert.equal(response.status, 200);
    assert.equal(calls.at(-1).payload.enquiry_type, buyer ? 'property' : 'commercial');
    assert.ok(calls.at(-1).payload.details.includes('After 6pm'));
  }
  assert.equal((await invoke('quote', { ...quote, route: 'complex', service: 'Large or Executive Property' })).status, 200);
  assert.equal(calls.at(-1).payload.enquiry_type, 'complex');
}));

test('date conflicts and non-ISO or impossible dates fail before fetch', async () => noFetch(async () => {
  for (const dates of [
    { desired_date: '2026-11-02', required_service_date: '2026-11-03' },
    { desired_date: '2026-02-30' }, { required_service_date: '03/11/2026' },
    { checkout_date: '2026-13-01' }, { inspection_date: 'tomorrow' }, { move_in_date: '2026-11-03T00:00:00Z' },
  ]) assert.equal((await invoke('quote', { ...quote, ...dates })).status, 400);
}));

test('matching aliases and leap days normalize to one canonical date envelope', async () => capture(async calls => {
  assert.equal((await invoke('quote', { ...quote, desired_date: '2028-02-29', required_service_date: '2028-02-29' })).status, 200);
  assert.equal(calls[0].payload.required_service_date, '2028-02-29');
  assert.equal(calls[0].payload.desired_date, '2028-02-29');
}));

test('invalid JSON, non-object input, field types and current required fields fail without fetch', async () => noFetch(async () => {
  const invalidJSON = new Request('https://highqualityclean.co.uk/api/quote/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken' });
  assert.equal((await invoke('quote', null, { request: invalidJSON })).status, 400);
  for (const body of [null, [], 'string', { ...quote, name: {} }, { ...quote, email: 'invalid' },
    { ...quote, phone: 'abc' }, { ...quote, postcode: '' }, { ...quote, details: '' },
 { ...quote, route: 'bad' },
    { ...quote, service: 'Essential Clean™ suitability', frequency: 'One-off' },
    { ...quote, route: 'commercial' },
    { ...quote, details: 'a'.repeat(8001) },
  ]) assert.equal((await invoke('quote', body)).status, 400);
}));

test('JSON media type, same-origin and streamed byte limits are enforced without fetch', async () => noFetch(async () => {
  for (const [headers, body, expected] of [
    [{ 'Content-Type': 'text/plain' }, JSON.stringify(quote), 415],
    [{ 'Content-Type': 'application/json-malformed' }, JSON.stringify(quote), 415],
    [{ 'Content-Type': 'application/json', Origin: 'https://other.example.test' }, JSON.stringify(quote), 403],
    [{ 'Content-Type': 'application/json', 'Content-Length': '32769' }, '{}', 413],
    [{ 'Content-Type': 'application/json' }, JSON.stringify({ ignored: 'a'.repeat(32768) }), 413],
    [{ 'Content-Type': 'application/json' }, JSON.stringify({ ignored: 'é'.repeat(17000) }), 413],
  ]) {
    const req = new Request('https://highqualityclean.co.uk/api/quote/', { method: 'POST', headers, body });
    assert.equal((await invoke('quote', null, { request: req })).status, expected);
  }
}));

test('missing or invalid receiver fails closed and does not leak configuration', async () => noFetch(async () => {
  for (const webhook of [undefined, '', 'not a URL', 'http://receiver.example.test/private-token']) {
    const response = await invoke('quote', quote, { env: { QUOTE_FORM_WEBHOOK: webhook } });
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /receiver|private-token/);
  }
  const response = await routes.quote({ request: request('quote', quote), locals: {} });
  assert.equal(response.status, 503);
}));

test('provider failures return sanitized 502 once and log only a bounded diagnostic', async () => {
  const providers = [
    () => Response.json({ success: false }), () => Response.json({ accepted: false }),
    () => Response.json({ error: 'private customer at secret receiver' }),
    () => Response.json({ statusCode: 422, message: ['Invalid field value'] }),
    () => Response.json({ status: 'error', message: 'Submission rejected' }),
    () => Response.json({ status: 'failed' }),
    () => Response.json({ errors: ['Submission rejected'] }),
    () => new Response('private receiver error', { status: 500 }),
    () => new Response(null, { status: 302, headers: { Location: 'https://other.example.test' } }),
    () => { throw new TypeError('redirect or network failure https://receiver.example.test/private-token'); },
    () => ({ ok: true, text: async () => { throw new TypeError('private body read failure'); } }),
  ];
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    for (const provider of providers) {
      let calls = 0;
      await withProvider(async () => { calls++; return provider(); }, async () => {
        const response = await invoke('quote', quote);
        assert.equal(response.status, 502);
        assert.doesNotMatch(await response.text(), /private|secret|receiver\.example/);
        assert.equal(calls, 1);
      });
    }
    assert.equal(logs.length, providers.length);
    for (const entry of logs) {
      assert.equal(entry[0], 'HQC form delivery failed');
      assert.deepEqual(Object.keys(entry[1]).sort(), ['category', 'form', 'provider_status']);
      assert.equal(entry[1].form, 'quote');
      assert.ok(['fetch', 'http', 'body', 'rejected'].includes(entry[1].category));
      assert.doesNotMatch(JSON.stringify(entry), /private|secret|receiver\.example|intake@example/);
    }
    assert.equal(logs[7][1].provider_status, 500);
    assert.equal(logs[9][1].category, 'fetch');
  } finally { console.error = originalError; }
});

test('ten-second timeout covers fetch and response body, without retries', async () => {
  const originalTimeout = AbortSignal.timeout;
  const delays = [];
  AbortSignal.timeout = delay => { delays.push(delay); return originalTimeout(5); };
  try {
    for (const duringBody of [false, true]) {
      let calls = 0;
      await withProvider(async (_url, { signal }) => {
        calls++;
        if (duringBody) return {
          ok: true,
          text: () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
        };
        return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      }, async () => {
        // Node's timeout signal is unref'd; hold this isolated test process alive.
        const hold = setTimeout(() => {}, 1000);
        try { assert.equal((await invoke('quote', quote)).status, 502); }
        finally { clearTimeout(hold); }
        assert.equal(calls, 1);
      });
    }
    assert.deepEqual(delays, [10_000, 10_000]);
  } finally { AbortSignal.timeout = originalTimeout; }
});

test('valid previews return no-send 202, preserve validation and never need a receiver', async () => noFetch(async () => {
  const forms = {
    quote,
    'quick-form': { name: quote.name, email: quote.email, service: 'supplier', message: 'Question', privacy_consent: 'yes' },
    discount: { name: quote.name, email: quote.email, type: 'home', message: '' },
    feedback: { name: quote.name, email: quote.email, feedback: 'Test', rating: '3' },
  };
  for (const host of ['localhost', '127.0.0.1', '[::1]', 'review.hqc-london.pages.dev']) {
    for (const [kind, body] of Object.entries(forms)) {
      const response = await invoke(kind, body, { host, env: {} });
      assert.equal(response.status, 202);
      const result = await response.json();
      assert.equal(result.preview, true);
      assert.match(result.message, /no notification was sent/);
    }
    assert.equal((await invoke('quote', { ...quote, email: 'invalid' }, { host })).status, 400);
  }
}));

test('discount page and embedded offer retain their distinct required fields and type compatibility', async () => capture(async calls => {
  for (const [type, expected] of [['home', 'Residential'], ['commercial', 'Commercial'], ['Residential', 'Residential'], ['Commercial', 'Commercial']]) {
    assert.equal((await invoke('discount', { name: quote.name, email: quote.email, phone: quote.phone, type, summary: 'Weekly clean', source: 'forged' })).status, 200);
    const { payload } = calls.at(-1);
    assert.equal(payload.type, expected);
    assert.equal(payload.summary, 'Weekly clean');
    assert.equal(payload.tag, 'discount offer');
    assert.equal(payload.source, 'discount_page');
    assert.equal(payload.form_type, 'discount');
  }
  assert.equal((await invoke('discount', { name: quote.name, email: quote.email, type: 'home', message: '' })).status, 200);
  assert.equal(calls.at(-1).payload.source, 'offer_component');
  assert.equal(calls.at(-1).payload.summary, '');
  assert.equal((await invoke('discount', { name: quote.name, email: quote.email, type: 'commercial', message: 'Office clean', page_url: 'https://highqualityclean.co.uk/' })).status, 200);
  assert.equal(calls.at(-1).payload.summary, 'Office clean');
  assert.equal(calls.at(-1).payload.page_url, 'https://highqualityclean.co.uk/');
}));

test('invalid discount and feedback values do not reach a receiver', async () => noFetch(async () => {
  for (const type of ['bad', '__proto__', '']) {
    assert.equal((await invoke('discount', { name: quote.name, email: quote.email, type, message: '' })).status, 400);
  }
  assert.equal((await invoke('discount', { name: quote.name, email: quote.email, type: 'home', summary: 'Test' })).status, 400);
  assert.equal((await invoke('feedback', { name: quote.name, email: quote.email, feedback: 'Test', rating: '6' })).status, 400);
  assert.equal((await invoke('feedback', { name: quote.name, email: quote.email, feedback: '' })).status, 400);
}));

test('legacy contact uses isolated receiver with a normalized discriminator and no sales fields', async () => capture(async calls => {
  for (const service of ['general-inquiry', 'existing-client', 'supplier', 'partnership', 'administrative', 'other']) {
    const response = await invoke('quick-form', { name: quote.name, email: quote.email, phone: '', postcode: '',
      service, message: 'Test contact message', privacy_consent: 'yes', source: 'forged',
      form_type: 'quote', enquiry_type: 'commercial', route: 'commercial', stage: 'won', details: 'sales details',
    });
    assert.equal(response.status, 200);
    const { url, payload } = calls.at(-1);
    assert.equal(url, env.CONTACT_FORM_WEBHOOK);
    assert.equal(payload.form_type, 'contact');
    assert.equal(payload.source, 'contact_page');
    assert.equal(payload.enquiry_type, 'contact');
    assert.equal(payload.message, 'Test contact message');
    for (const field of ['route', 'stage', 'details']) assert.equal(field in payload, false);
  }
}));

test('current quick forms allow missing phone and notes and retain their page sources', async () => capture(async calls => {
  for (const [page, source] of [['areas', 'areas_page'], ['process', 'process_page'], ['services', 'services_page'], ['why-us', 'why_us_page']]) {
    const body = { name: quote.name, email: quote.email, postcode: 'SW1', property_type: 'Apartment', privacy_consent: 'yes', source: 'forged', page_url: `https://highqualityclean.co.uk/${page}/`,
      ...(page === 'areas' ? { area: 'Chelsea' } : { service: 'Signature Clean™' }),
    };
    const req = request('quick-form', body);
    req.headers.set('Referer', `https://highqualityclean.co.uk/${page}/`);
    assert.equal((await invoke('quick-form', null, { request: req })).status, 200);
    assert.equal(calls.at(-1).payload.source, source);
    assert.equal(calls.at(-1).payload.form_type, 'quick-form');
    assert.equal(calls.at(-1).payload.enquiry_type, 'quick_form');
    assert.equal(calls.at(-1).payload.page_url, body.page_url);
  }
  assert.equal((await invoke('feedback', { name: quote.name, email: quote.email, feedback: 'Test', reference: 'TEST-1', rating: '4' })).status, 200);
  assert.equal(calls.at(-1).url, env.FEEDBACK_WEBHOOK);
  assert.equal(calls.at(-1).payload.enquiry_type, 'private_feedback');
}));

const classification = (type, service, discount = false) => [
  'hqc - source - website', ...(discount ? ['hqc - source - discount offer'] : []),
  `hqc - type - ${type}`, `hqc - service - ${service}`,
].join(',');

test('classification preserves every existing quote field and normalizes metadata before tagging', async () => capture(async calls => {
  const input = { ...quote, service: '  Deep Clean™  ', buyer: 'home', service_context: 'deep-clean',
    address: '1 Test Street', area: 'London', size: '800 sq ft', frequency: 'One-off',
    desired_date: '2026-11-03', required_service_date: '2026-11-03', checkout_date: '2026-11-01',
    inspection_date: '2026-11-02', move_in_date: '2026-11-04', operating_hours: 'Evenings',
    mobilisation_requirements: 'Access arranged', tupe_context: 'Unknown', property_type: 'flat',
    bedrooms: '2', bathrooms: '1', source_page: '/request-a-quote/', landing_page: 'https://highqualityclean.co.uk/deep-cleaning-london/',
    referrer: 'https://example.test', utm_source: 'test', utm_medium: 'paid', utm_campaign: 'test',
    utm_content: 'test', utm_term: 'clean', utm_id: '123', intent: 'moving',
    source: 'forged', form_type: 'contact', enquiry_type: 'complex',
  };
  assert.equal((await invoke('quote', input)).status, 200);
  const { payload } = calls[0];
  for (const [key, value] of Object.entries(input)) {
    if (['details', 'source', 'form_type', 'enquiry_type'].includes(key)) continue;
    assert.equal(payload[key], value.trim(), key);
  }
  assert.ok(payload.details.startsWith(quote.details));
  assert.equal(payload.source, 'request_a_quote');
  assert.equal(payload.form_type, 'quote');
  assert.equal(payload.enquiry_type, 'residential');
  assert.equal(payload.classification_tags, classification('residential', 'deep clean'));
  assert.deepEqual(Object.keys(payload).sort(), [...new Set([...Object.keys(input),
    'classification_tags', 'timestamp', 'submission_id', 'privacy_notice_version', 'email_marketing_consent',
  ])].sort());
}));

// 14-day early-start request (T23_EARLYSTART). Dates are Europe/London calendar dates.
const londonToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const shiftDate = (iso, days) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
const earlyStartLine = 'Early start requested within 14-day cancellation period: yes';
const volatileKeys = ['timestamp', 'submission_id'];
const stablePayload = ({ payload }) => JSON.stringify(Object.fromEntries(Object.entries(payload).filter(([key]) => !volatileKeys.includes(key))))
  .replace(/Submission reference: [^\\]+\\nReceived: [^"]+/, '');

test('early-start helper uses the Europe/London calendar day, today through today + 14 inclusive', async () => {
  const lib = await build({ entryPoints: [new URL('../src/lib/form-submission.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm' });
  const { earlyStartEligible } = await import(`data:text/javascript;base64,${Buffer.from(lib.outputFiles[0].text).toString('base64')}`);
  const cases = [
    // 23:30 UTC on 29 March 2026 is 00:30 BST on 30 March in London.
    ['2026-03-29T23:30:00Z', { '2026-03-29': false, '2026-03-30': true, '2026-04-13': true, '2026-04-14': false }],
    // Late evening GMT stays on the same London day.
    ['2026-11-23T23:59:00Z', { '2026-11-22': false, '2026-11-23': true, '2026-12-07': true, '2026-12-08': false }],
    ['2026-10-24T23:30:00Z', { '2026-10-24': false, '2026-10-25': true, '2026-11-08': true, '2026-11-09': false }],
  ];
  for (const [now, dates] of cases) for (const [date, expected] of Object.entries(dates)) {
    assert.equal(earlyStartEligible(date, new Date(now)), expected, `${date} at ${now}`);
  }
  for (const invalid of ['', '2026-02-30', '23/11/2026']) assert.equal(earlyStartEligible(invalid, new Date('2026-11-23T12:00:00Z')), false, invalid);
});

test('server forwards early_start_request only on an eligible home quote and otherwise drops it silently', async () => capture(async calls => {
  const today = londonToday();
  const dates = { yesterday: shiftDate(today, -1), today, day14: shiftDate(today, 14), day15: shiftDate(today, 15), empty: '' };
  const eligible = new Set(['today', 'day14']);
  for (const [label, desired_date] of Object.entries(dates)) {
    const base = { ...quote, desired_date };
    assert.equal((await invoke('quote', base)).status, 200, label);
    assert.equal((await invoke('quote', { ...base, early_start_request: 'yes' })).status, 200, label);
    assert.equal((await invoke('quote', { ...base, early_start_request: 'forged text' })).status, 200, label);
    const [without, withRequest, forged] = calls.slice(-3);
    assert.equal('early_start_request' in without.payload, false, label);
    assert.ok(!without.payload.details.includes('Early start'), label);
    assert.equal(stablePayload(forged), stablePayload(without), `${label}: non-yes value is dropped`);
    if (eligible.has(label)) {
      assert.equal(withRequest.payload.early_start_request, 'yes', label);
      const strip = ({ payload }) => payload.details.replace(/\nSubmission reference:[\s\S]*$/, '');
      assert.equal(strip(withRequest), `${strip(without)}\n${earlyStartLine}`, label);
      const rest = (call) => JSON.stringify(Object.fromEntries(Object.entries(call.payload).filter(([key]) => ![...volatileKeys, 'details', 'early_start_request'].includes(key))));
      assert.equal(rest(withRequest), rest(without), label);
    } else {
      assert.equal(stablePayload(withRequest), stablePayload(without), `${label}: ineligible date is dropped silently`);
    }
  }
  // Non-home routes and the legacy quote never carry the request, even with an eligible date.
  const commercial = { service: 'Office Cleaning', frequency: 'Weekly', operating_hours: 'After 6pm', mobilisation_requirements: 'Start next month' };
  const others = {
    commercial: { ...quote, route: 'commercial', ...commercial },
    property: { ...quote, route: 'commercial', buyer: 'property', service: 'Communal Area Cleaning' },
    complex: { ...quote, route: 'complex', service: 'Large or Executive Property' },
    legacy: { name: 'Legacy Test', email: 'legacy@example.test', phone: '020 7946 0999', postcode: 'SW1A 1AA', service: 'deep', property_type: 'flat', frequency: 'one-off' },
  };
  for (const [label, input] of Object.entries(others)) {
    const base = { ...input, desired_date: today };
    assert.equal((await invoke('quote', base)).status, 200, label);
    assert.equal((await invoke('quote', { ...base, early_start_request: 'yes' })).status, 200, label);
    const [without, withRequest] = calls.slice(-2);
    assert.equal(stablePayload(withRequest), stablePayload(without), `${label} drops the request silently`);
    assert.ok(!withRequest.payload.details.includes('Early start'), label);
  }
}));

test('malformed early_start_request values are ignored silently, as the baseline accepted them', async () => capture(async calls => {
  const base = { ...quote, desired_date: londonToday() };
  assert.equal((await invoke('quote', base)).status, 200);
  for (const value of [true, false, null, 1, ['yes'], { yes: true }, 'YES', ' yes ', 'yes'.padEnd(5000, 'x')]) {
    const response = await invoke('quote', { ...base, early_start_request: value });
    assert.equal(response.status, 200, JSON.stringify(value).slice(0, 40));
    assert.equal(stablePayload(calls.at(-1)), stablePayload(calls[0]), JSON.stringify(value).slice(0, 40));
  }
}));

test('submit handler re-checks the early-start box when the London date changes while the page is open', async () => {
  const page = await readFile(new URL('../src/pages/request-a-quote.astro', import.meta.url), 'utf8');
  const extract = (name) => {
    const start = page.indexOf(`  function ${name}(`);
    return page.slice(start, page.indexOf('\n  }\n', start) + 4);
  };
  const submitStart = page.indexOf("  form?.addEventListener('submit', async");
  const submitHandler = page.slice(submitStart, page.indexOf('\n  });', submitStart) + 6);
  assert.match(page, /document\.addEventListener\('visibilitychange', \(\) => \{ if \(document\.visibilityState === 'visible'\) updateEarlyStart\(\); \}\);\s*window\.addEventListener\('pageshow', updateEarlyStart\);/);
  const { code } = await transform(`${extract('londonDaysUntil')}\n${extract('updateEarlyStart')}\n${submitHandler}`, { loader: 'ts' });
  let clock = Date.parse('2026-03-29T22:59:00Z'); // 23:59 BST on 29 March
  const RealDate = Date;
  class MockDate extends RealDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } }
  const classes = new Set(['hidden']);
  const checkbox = { disabled: true, required: false, checked: false };
  const dateInput = { value: '2026-04-13' };
  const fetches = [];
  let handler, validityChecks = 0;
  const node = () => ({ disabled: false, textContent: '', className: '', innerHTML: '', focus() {} });
  const form = {
    reportValidity: () => { validityChecks++; return !(checkbox.required && !checkbox.checked); },
    elements: { namedItem: () => null }, reset() {}, append() {},
    addEventListener: (_type, fn) => { handler = fn; },
  };
  const context = {
    Date: MockDate, form, submit: node(), message: node(),
    earlyStart: { classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } },
    earlyStartInput: checkbox, routeInput: { value: 'residential' }, desiredDateInput: dateInput,
    FormData: class { entries() { return Object.entries({ route: 'residential', desired_date: dateInput.value, ...(!checkbox.disabled && checkbox.checked ? { early_start_request: 'yes' } : {}) }); } },
    fetch: async (_url, options) => { fetches.push(JSON.parse(options.body)); return Response.json({ ok: true, submission_id: 'x' }); },
    window: { dispatchEvent() {} }, CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    tabs: [], routes: { residential: {} }, setRoute() {}, populateContext() {}, initialService: '', HTMLElement: class {}, Response,
  };
  vm.runInNewContext(`${code}\nthis.updateEarlyStart = updateEarlyStart;`, context);
  context.updateEarlyStart();
  assert.equal(classes.has('hidden'), true, 'day 15 at 23:59 is not eligible');
  // The clock crosses London midnight before the visitor submits: 13 April is now day 14.
  clock = Date.parse('2026-03-29T23:01:00Z');
  await handler.call(form, { preventDefault() {} });
  assert.equal(validityChecks, 1);
  assert.equal(fetches.length, 0, 'submission stops so the now-required box can be answered');
  assert.equal(classes.has('hidden'), false);
  assert.equal(checkbox.required, true);
  checkbox.checked = true;
  await handler.call(form, { preventDefault() {} });
  assert.equal(fetches.length, 1);
  assert.equal(fetches[0].early_start_request, 'yes');
  // Reverse: a ticked box for today becomes ineligible once today becomes yesterday.
  dateInput.value = '2026-03-30';
  clock = Date.parse('2026-03-30T22:59:00Z');
  context.updateEarlyStart();
  assert.equal(checkbox.checked, true);
  clock = Date.parse('2026-03-30T23:01:00Z');
  await handler.call(form, { preventDefault() {} });
  assert.equal(fetches.length, 2);
  assert.equal('early_start_request' in fetches[1], false);
  assert.deepEqual({ ...checkbox, hidden: classes.has('hidden') }, { disabled: true, required: false, checked: false, hidden: true });
  // An unticked, required box for today must not block the quote once today becomes yesterday:
  // native validation is deferred to the handler so eligibility is refreshed first.
  assert.match(page, /if \(form\) form\.noValidate = true;/);
  dateInput.value = '2026-03-31';
  clock = Date.parse('2026-03-31T22:59:00Z');
  context.updateEarlyStart();
  assert.deepEqual({ required: checkbox.required, checked: checkbox.checked }, { required: true, checked: false });
  clock = Date.parse('2026-03-31T23:01:00Z');
  await handler.call(form, { preventDefault() {} });
  assert.equal(fetches.length, 3, 'expired unticked box no longer blocks the enquiry');
  assert.equal('early_start_request' in fetches[2], false);
});

test('quote page early-start checkbox follows the home route and London date window without touching other fields', async () => {
  const page = await readFile(new URL('../src/pages/request-a-quote.astro', import.meta.url), 'utf8');
  assert.match(page, /<label id="early-start-field" class="hidden [^"]*">\s*<input class="mt-1" type="checkbox" name="early_start_request" value="yes" disabled \/>\s*<span>If my first clean is within 14 days of booking, I ask High Quality Clean to start the service within my 14-day cancellation period\. I understand that if I cancel after work has started I will pay for the service provided up to that point, and that I lose the right to cancel once the service has been fully performed\.<\/span>/);
  const extract = (name) => {
    const start = page.indexOf(`  function ${name}(`);
    assert.notEqual(start, -1, name);
    return page.slice(start, page.indexOf('\n  }\n', start) + 4);
  };
  const conditional = extract('updateConditionalFields');
  assert.ok(!/earlyStart|desiredDate/.test(conditional), 'frequency/commercial logic stays independent of the early-start checkbox');
  assert.match(page, /desiredDateInput\?\.addEventListener\('change', updateEarlyStart\);\s*desiredDateInput\?\.addEventListener\('input', updateEarlyStart\);/);
  assert.match(extract('setRoute'), /updateConditionalFields\(\);\s*updateEarlyStart\(\);/);
  const { code } = await transform(`${extract('londonDaysUntil')}\n${extract('updateEarlyStart')}`, { loader: 'ts' });
  const classes = new Set(['hidden']);
  const context = {
    earlyStart: { classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } },
    earlyStartInput: { disabled: true, required: false, checked: false },
    routeInput: { value: 'residential' }, desiredDateInput: { value: '' },
    frequencyInput: { value: 'Weekly', innerHTML: '<option>Weekly</option>' },
  };
  vm.runInNewContext(`${code}\nthis.londonDaysUntil = londonDaysUntil; this.updateEarlyStart = updateEarlyStart;`, context);
  assert.equal(context.londonDaysUntil('2026-03-30', new Date('2026-03-29T23:30:00Z')), 0);
  assert.equal(context.londonDaysUntil('2026-03-29', new Date('2026-03-29T23:30:00Z')), -1);
  assert.equal(context.londonDaysUntil('2026-12-07', new Date('2026-11-23T23:59:00Z')), 14);
  assert.equal(context.londonDaysUntil('2026-02-30'), null);
  const today = londonToday();
  const run = (route, date, checked = true) => {
    Object.assign(context, { routeInput: { value: route }, desiredDateInput: { value: date } });
    context.earlyStartInput.checked = checked;
    context.updateEarlyStart();
    return { shown: !classes.has('hidden'), disabled: context.earlyStartInput.disabled, required: context.earlyStartInput.required, checked: context.earlyStartInput.checked };
  };
  const shown = { shown: true, disabled: false, required: true, checked: true };
  const hidden = { shown: false, disabled: true, required: false, checked: false };
  assert.deepEqual(run('residential', today), shown);
  assert.deepEqual(run('residential', shiftDate(today, 14)), shown);
  assert.deepEqual(run('residential', shiftDate(today, -1)), hidden);
  assert.deepEqual(run('residential', shiftDate(today, 15)), hidden);
  assert.deepEqual(run('residential', ''), hidden);
  for (const route of ['commercial', 'complex']) assert.deepEqual(run(route, today), hidden, route);
  assert.deepEqual(context.frequencyInput, { value: 'Weekly', innerHTML: '<option>Weekly</option>' });
});

for (const service of ['never-seen-before', 'Office Cleaning']) {
  test(`residential route with ${service} forwards unconfirmed tags without rejecting intake`, async () => capture(async calls => {
    assert.equal((await invoke('quote', { ...quote, service, property_type: 'flat' })).status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].payload.enquiry_type, 'residential');
    assert.equal(calls[0].payload.service, service);
    assert.equal(calls[0].payload.classification_tags, classification('unconfirmed', 'unconfirmed'));
  }));
}

test('current route aliases map to fixed service families without rewriting the submitted service', async () => capture(async calls => {
  const aliases = {
    residential: {
      'regular cleaning': ['essential-clean', 'essential'], 'deep clean': ['deep-clean', 'deep-cleaning'],
      'move in': ['move-in', 'move-in-cleaning'], 'end of tenancy': ['end-of-tenancy', 'end-of-tenancy-cleaning'],
      'post construction': ['post-construction', 'post-construction-cleaning'],
    },
    commercial: {
      office: ['office', 'office-cleaning'], commercial: ['commercial', 'commercial-cleaning'],
      'deep clean': ['commercial-deep', 'commercial-deep-cleaning'],
      communal: ['communal', 'communal-area', 'communal-area-cleaning'],
      'property portfolio': ['portfolio'], 'move in out': ['void', 'move-in-void'],
    },
    complex: {
      office: ['office'], 'deep clean': ['commercial-deep'], communal: ['communal'],
      assessment: ['large-property', 'complex-property'], 'post construction': ['post-construction'],
      'property portfolio': ['portfolio', 'multi-site'],
    },
  };
  for (const [route, families] of Object.entries(aliases)) {
    for (const [family, values] of Object.entries(families)) {
      for (const alias of values) {
        assert.equal((await invoke('quote', { ...quote, route, service: ` ${alias.toUpperCase()} `,
          frequency: 'Weekly', operating_hours: 'Evenings', mobilisation_requirements: 'Next month',
        })).status, 200);
        const { payload } = calls.at(-1);
        assert.equal(payload.classification_tags, classification(route, family));
        assert.equal(payload.service, alias.toUpperCase());
      }
    }
  }
}));

test('the pure helper excludes non-sales input and returns independent arrays without mutation', async () => {
  const result = await build({ entryPoints: [new URL('../src/lib/enquiry-classification.ts', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'esm',
  });
  const { websiteEnquiryTags } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  const body = Object.freeze({ form_type: 'quote', source: 'request_a_quote', route: 'commercial', enquiry_type: 'property', service: 'Office Cleaning', property_type: 'flat' });
  const first = websiteEnquiryTags(body);
  assert.equal(first.join(','), classification('property', 'office'));
  first.push('modified return value');
  assert.equal(websiteEnquiryTags(body).join(','), classification('property', 'office'));
  for (const form_type of ['contact', 'feedback', 'unknown', '', '__proto__']) {
    assert.deepEqual(websiteEnquiryTags(Object.freeze({ ...body, form_type })), []);
  }
});

test('every current routed service forwards the declared enquiry type and a fixed service family', async () => capture(async calls => {
  const services = {
    residential: [
      ['Essential Clean™ suitability', 'regular cleaning'], ['Deep Clean™', 'deep clean'],
      ['Move-In Reset™', 'move in'], ['End of Tenancy™', 'end of tenancy'],
      ['Post-Construction™', 'post construction'], ['Other residential requirement', 'assessment'],
    ],
    property: [
      ['Communal Area Cleaning', 'communal'], ['Agency or Portfolio Support', 'property portfolio'],
      ['Move-In and Void Property Cleaning', 'move in out'], ['End of Tenancy™', 'end of tenancy'],
      ['Post-Construction™', 'post construction'], ['Other property requirement', 'assessment'],
    ],
    commercial: [
      ['Office Cleaning', 'office'], ['Commercial Cleaning', 'commercial'],
      ['Commercial Deep Cleaning', 'deep clean'], ['Other professional requirement', 'assessment'],
    ],
    complex: [
      ['Large or Executive Property', 'assessment'], ['Office or Workplace Project', 'office'],
      ['Commercial Deep-Clean Project', 'deep clean'], ['Communal Site Assessment', 'communal'],
      ['Post-Construction Project', 'post construction'], ['Multi-Site or Portfolio Project', 'property portfolio'],
      ['Other Complex Requirement', 'assessment'],
    ],
  };
  const source = await readFile(new URL('../src/pages/request-a-quote.astro', import.meta.url), 'utf8');
  const current = [...source.matchAll(/options: \[([^\]]+)\]/g)]
    .flatMap(match => [...match[1].matchAll(/'([^']+)'/g)].map(value => value[1]));
  assert.deepEqual(Object.values(services).flat().map(([service]) => service), current);
  for (const [route, entries] of Object.entries(services)) {
    for (const [service, family] of entries) {
      for (const selected of [service, ` ${service.toUpperCase()} `]) {
        assert.equal((await invoke('quote', { ...quote, route: route === 'property' ? 'commercial' : route,
          buyer: route === 'property' ? 'property' : route, service: selected, property_type: 'flat',
          frequency: 'Weekly', operating_hours: 'Evenings', mobilisation_requirements: 'Next month',
        })).status, 200);
        assert.equal(calls.at(-1).payload.classification_tags, classification(route, family), `${route}: ${selected}`);
        assert.equal(calls.at(-1).payload.service, selected.trim());
      }
    }
  }
  for (const buyer of ['agency', 'property']) {
    assert.equal((await invoke('quote', { ...quote, route: 'commercial', buyer, service: 'Office Cleaning',
      property_type: 'flat', frequency: 'Weekly', operating_hours: 'Evenings', mobilisation_requirements: 'Next month',
    })).status, 200);
    assert.equal(calls.at(-1).payload.classification_tags, classification('property', 'office'));
  }
}));

test('routed membership excludes unrelated global aliases and unknown commercial services even for property buyers', async () => capture(async calls => {
  for (const [route, services] of Object.entries({
    residential: ['office', 'office-cleaning', 'communal', 'signature', 'essentials', 'airbnb'],
    commercial: ['never-seen-before', 'deep-clean', 'post-construction', 'signature', 'wellclean', 'multi-site'],
    complex: ['signature', 'wellclean', 'airbnb', 'post-construction-cleaning', 'office-cleaning', 'void'],
  })) {
    for (const service of services) {
      for (const buyer of ['', 'agency', 'property']) {
        assert.equal((await invoke('quote', { ...quote, route, service, buyer,
          property_type: 'flat', desired_date: '2026-11-03', details: 'Residential home deep clean',
          frequency: 'Weekly', operating_hours: 'Evenings', mobilisation_requirements: 'Next month',
        })).status, 200);
        assert.equal(calls.at(-1).payload.classification_tags,
          classification(route === 'complex' ? 'complex' : 'unconfirmed', 'unconfirmed'), `${route}: ${service}: ${buyer}`);
      }
    }
  }
}));

test('legacy service IDs retain distinct tiers and never turn office plus flat into residential', async () => capture(async calls => {
  const services = [
    ['signature', 'residential', 'signature cleaning'], ['essentials', 'residential', 'regular cleaning'],
    ['wellclean', 'residential', 'wellness'], ['move-in-out', 'unconfirmed', 'move in out'],
    ['airbnb', 'property', 'airbnb'], ['office', 'commercial', 'office'],
    ['never-seen-before', 'unconfirmed', 'unconfirmed'],
  ];
  const source = await readFile(new URL('../src/pages/quote.astro', import.meta.url), 'utf8');
  const current = [...source.match(/const services = \[([\s\S]*?)\];/)[1].matchAll(/id: "([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(services.slice(0, -1).map(([id]) => id), current);
  for (const [service, type, family] of services) {
    assert.equal((await invoke('quote', { name: quote.name, email: quote.email, phone: quote.phone, postcode: quote.postcode,
      property_type: 'flat', frequency: 'weekly', service,
    })).status, 200);
    assert.equal(calls.at(-1).payload.classification_tags, classification(type, family), service);
  }
}));

test('quick forms require agreeing building and service signals and never guess from an area or free text', async () => capture(async calls => {
  const tiers = [['Essentials Clean™', 'regular cleaning'], ['Signature Clean™', 'signature cleaning'], ['WellClean™', 'wellness']];
  for (const page of ['services', 'process', 'why-us']) {
    const source = await readFile(new URL(`../src/pages/${page}.astro`, import.meta.url), 'utf8');
    const selector = source.match(/<select[^>]*name="service"[^>]*>([\s\S]*?)<\/select>/)[1];
    const current = [...selector.matchAll(/<option>([^<]+)<\/option>/g)].map(match => match[1]);
    assert.deepEqual(tiers.map(([service]) => service), current);
    for (const [service, family] of tiers) {
      const body = { name: quote.name, email: quote.email, postcode: quote.postcode,
        property_type: 'Apartment', service, privacy_consent: 'yes',
      };
      const req = request('quick-form', body);
      req.headers.set('Referer', `https://highqualityclean.co.uk/${page}/`);
      assert.equal((await invoke('quick-form', null, { request: req })).status, 200);
      assert.equal(calls.at(-1).payload.classification_tags, classification('residential', family));
    }
  }
  for (const [property_type, service, type, family] of [
    ['flat', 'Office Cleaning', 'unconfirmed', 'office'],
    ['Office', 'Office Cleaning', 'commercial', 'office'],
    ['Commercial Property', 'commercial', 'commercial', 'commercial'],
    ['Office', 'Essentials Clean™', 'unconfirmed', 'regular cleaning'],
    ['Other', 'Signature Clean™', 'unconfirmed', 'signature cleaning'],
    ['Modern Development', 'WellClean™', 'unconfirmed', 'wellness'],
    ['Apartment', 'Office-looking unknown service', 'unconfirmed', 'unconfirmed'],
    ['Mansion', '', 'unconfirmed', 'unconfirmed'],
  ]) {
    assert.equal((await invoke('quick-form', { name: quote.name, email: quote.email, postcode: quote.postcode,
      property_type, service, area: 'Chelsea', details: 'Commercial office deep clean', privacy_consent: 'yes',
      enquiry_type: 'residential', source: 'services_page',
    })).status, 200);
    assert.equal(calls.at(-1).payload.classification_tags, classification(type, family), `${property_type}: ${service}`);
  }
}));

test('discount classifications use only the normalized type and retain the legacy discount tag', async () => capture(async calls => {
  for (const [type, normalized] of [['home', 'residential'], ['Residential', 'residential'], ['commercial', 'commercial'], ['Commercial', 'commercial']]) {
    for (const variant of [{ message: 'Office deep clean' }, { phone: quote.phone, summary: 'Move in clean' }]) {
      assert.equal((await invoke('discount', { name: quote.name, email: quote.email, type, ...variant,
        service: 'Office Cleaning', enquiry_type: 'complex',
      })).status, 200);
      const { payload } = calls.at(-1);
      assert.equal(payload.classification_tags, classification(normalized, 'unconfirmed', true));
      assert.equal(payload.tag, 'discount offer');
      assert.equal('service' in payload, false);
    }
  }
}));

test('client tag fields cannot reach the receiver and contact or feedback never carry sales classifications', async () => capture(async calls => {
  const forged = { classification_tags: ['forged'], tags: { admin: true }, tag: 'won',
    classification_type: 'commercial', classification_service: 'deep clean', classification_anything: 'lifecycle',
  };
  for (const [kind, body, expected] of [
    ['quote', quote, classification('residential', 'deep clean')],
    ['quick-form', { name: quote.name, email: quote.email, postcode: quote.postcode, property_type: 'Apartment', service: 'WellClean™', privacy_consent: 'yes' }, classification('residential', 'wellness')],
    ['discount', { name: quote.name, email: quote.email, type: 'home', message: '' }, classification('residential', 'unconfirmed', true)],
    ['quick-form', { name: quote.name, email: quote.email, service: 'supplier', message: 'Test', privacy_consent: 'yes' }, ''],
    ['feedback', { name: quote.name, email: quote.email, feedback: 'Test', form_type: 'quote' }, ''],
  ]) {
    assert.equal((await invoke(kind, { ...body, ...forged })).status, 200);
    const { payload } = calls.at(-1);
    assert.equal(payload.classification_tags, expected);
    for (const key of Object.keys(forged).filter(key => !['classification_tags', 'tag'].includes(key))) {
      assert.equal(key in payload, false, key);
    }
    assert.equal(payload.tag, kind === 'discount' ? 'discount offer' : undefined);
    assert.doesNotMatch(JSON.stringify(payload), /forged|lifecycle/);
  }
}));

test('arbitrary accepted service and property strings produce only bounded fallback tags', async () => capture(async calls => {
  for (const service of ['__proto__', 'constructor', 'toString', 'office,won', 'deep', 'hqc - service - custom', 'x'.repeat(2000), ...Array.from({ length: 40 }, (_, i) => `unknown-${i}`)]) {
    for (const kind of ['quote', 'quick-form']) {
      const body = kind === 'quote' ? { ...quote, route: 'complex', service }
        : { name: quote.name, email: quote.email, postcode: quote.postcode, service, property_type: service, privacy_consent: 'yes' };
      assert.equal((await invoke(kind, body)).status, 200);
      assert.equal(calls.at(-1).payload.classification_tags, classification(kind === 'quote' ? 'complex' : 'unconfirmed', 'unconfirmed'));
    }
  }
}));

// Execute each real submit callback without a browser or third-party DOM library.
const frontends = [
  ['src/pages/request-a-quote.astro', '/api/quote/', quote],
  ['src/pages/contact.astro', '/api/contact/', { service: 'supplier' }],
];
async function frontend(path, endpoint, payload, response) {
  const source = await readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const start = /^([ \t]*)(?:form|feedbackForm)\??\.addEventListener\('submit', async/m.exec(source);
  assert.ok(start, `real submit callback in ${path}`);
  const closing = `\n${start[1]}});`;
  const end = source.indexOf(closing, start.index);
  assert.notEqual(end, -1);
  const { code } = await transform(source.slice(start.index, end + closing.length), { loader: 'ts' });
  const captures = [], alerts = [], nodes = [];
  let handler, resets = 0;
  const node = (hidden = false) => {
    const classes = new Set(hidden ? ['hidden'] : []);
    const value = { disabled: false, textContent: 'Submit', innerHTML: 'Submit', style: {}, dataset: {},
      classList: { add: (...v) => v.forEach(c => classes.add(c)), remove: (...v) => v.forEach(c => classes.delete(c)), contains: c => classes.has(c) },
      scrollIntoView() {}, focus() {}, setAttribute() {},
    };
    nodes.push(value);
    return value;
  };
  const button = node(), message = node(), success = node(true), preview = node(true), content = node();
  const form = {
    dataset: { hqcEndpoint: endpoint, hqcSource: 'services_page' },
    elements: { namedItem: () => null }, style: {}, reportValidity: () => true,
    querySelector: selector => selector.includes('button') ? button : null,
    appendChild() {}, reset: () => { resets++; },
    addEventListener: (_type, fn) => { handler = fn; },
  };
  const window = { location: { href: 'https://highqualityclean.co.uk/services/' }, posthog: { capture: (...args) => captures.push(args) },
    dispatchEvent: event => captures.push(event), scrollTo() {},
  };
  vm.runInNewContext(code, {
    form, feedbackForm: form, submit: button, submitBtn: button, message, successMessage: success,
    formContent: content, successContent: success, feedbackStep: content, successStep: success,
    steps: [content], navContainer: node(), progressContainer: node(),
    originalBtnText: 'Submit', originalButtonText: 'Submit', routeInput: { value: 'residential' },
    tabs: [{ dataset: { route: 'residential' }, getAttribute: () => 'true' }], routes: { residential: {} }, initialService: '', setRoute() {}, populateContext() {}, updateEarlyStart() {},
    normalizeDiscountType: type => type === 'home' ? 'Residential' : 'Commercial',
    document: { getElementById: () => preview, createElement: () => node() },
    FormData: class { entries() { return Object.entries(payload); } },
    fetch: async () => response, window, alert: text => alerts.push(text),
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    console: { error() {} }, HTMLElement: class {},
  });
  await handler.call(form, { preventDefault() {} });
  return { captures, alerts, nodes, resets, form, success, preview, button, content, message };
}

for (const [path, endpoint, payload] of frontends) {
  test(`${path}: failures preserve input; preview neither resets nor converts; explicit acceptance converts`, async () => {
    for (const response of [Response.json({ ok: false, error: 'rejected' }), Response.json({}),
      new Response('not JSON'), Response.json({ ok: 'true' }), Response.json({ ok: 1 }), Response.json({ ok: true }, { status: 502 })]) {
      const ui = await frontend(path, endpoint, payload, response);
      assert.equal(ui.resets, 0);
      assert.ok(ui.captures.some(e => e.detail?.stage === 'attempted'));
      assert.ok(ui.captures.some(e => e.detail?.stage === 'error'));
      assert.ok(!ui.captures.some(e => e.detail?.stage === 'receipt'));
      assert.equal(ui.form.style.display, undefined);
      assert.equal(ui.success.classList.contains('hidden'), true);
      assert.equal(ui.button.disabled, false);
    }
    const preview = await frontend(path, endpoint, payload, Response.json({ ok: true, preview: true }, { status: 202 }));
    assert.equal(preview.resets, 0);
    assert.ok(preview.captures.some(e => e.detail?.stage === 'preview'));
    assert.ok(!preview.captures.some(e => e.detail?.stage === 'receipt'));
    assert.equal(preview.form.style.display, undefined);
    assert.equal(preview.success.classList.contains('hidden'), true);
    assert.equal(preview.button.disabled, false);
    assert.ok(preview.alerts.some(text => /preview.*not sent/i.test(text)) ||
      /preview.*not sent/i.test(preview.message.textContent) ||
      preview.nodes.some(n => /preview.*not sent/i.test(n.textContent)) ||
      !preview.preview.classList.contains('hidden'), 'preview must show an accurate state');
    const accepted = await frontend(path, endpoint, payload, Response.json({ ok: true, submission_id: 'correlation' }));
    assert.equal(accepted.captures.filter(e => e.detail?.stage === 'receipt').length, 1);
  });
}

test('Phase8 quote and contact acknowledge privacy visually; optional marketing is normalized and server version wins', async () => capture(async calls => {
  for (const kind of ['quote', 'contact']) {
    for (const consent of [undefined, '', 'no', 'YES', 'yes']) {
      const body = kind === 'quote' ? { ...quote } : { name: quote.name, email: quote.email, service: 'supplier', message: 'Question' };
      delete body.privacy_consent;
      if (consent !== undefined) body.email_marketing_consent = consent;
      body.privacy_notice_version = 'forged';
      assert.equal((await invoke(kind, body)).status, 200);
      const payload = calls.at(-1).payload;
      assert.equal(payload.email_marketing_consent, consent === 'yes' ? 'yes' : 'no');
      assert.equal(payload.privacy_notice_version, 'phase8-batch6-2026-09-28');
      assert.equal(payload.privacy_consent, undefined, 'do not invent a checkbox consent');
    }
  }
}));

test('Phase8 property and agency do not require commercial-only fields; commercial still does', async () => capture(async calls => {
  for (const buyer of ['property', 'agency']) {
    assert.equal((await invoke('quote', { ...quote, route: 'commercial', buyer, service: 'Agency or Portfolio Support' })).status, 200);
    assert.equal(calls.at(-1).payload.enquiry_type, 'property');
    assert.equal(calls.at(-1).payload.classification_tags, classification('property', 'property portfolio'));
    for (const key of ['frequency', 'operating_hours', 'mobilisation_requirements']) assert.equal(calls.at(-1).payload[key], undefined);
  }
  assert.equal((await invoke('quote', { ...quote, route: 'commercial', buyer: 'commercial' })).status, 400);
}));

test('legacy quick forms require actual privacy yes, independent of optional marketing', async () => noFetch(async () => {
  for (const privacy_consent of [undefined, '', 'no', 'true']) {
    assert.equal((await invoke('quick-form', { name: quote.name, email: quote.email, postcode: quote.postcode,
      property_type: 'flat', service: 'Signature Clean™', privacy_consent, email_marketing_consent: 'yes' })).status, 400);
  }
}));

test('all contact topics and private feedback strip the entire sales field union, keeping only contact attribution', async () => capture(async calls => {
  const sales = { ...quote, buyer: 'agency', route: 'commercial', service_context: 'office', address: 'Private',
    area: 'London', size: '500', frequency: 'Weekly', desired_date: '2026-11-03', required_service_date: '2026-11-03',
    checkout_date: '2026-11-02', inspection_date: '2026-11-04', move_in_date: '2026-11-05',
    operating_hours: 'Evenings', mobilisation_requirements: 'Now', tupe_context: 'Unknown',
    property_type: 'office', bedrooms: '2', bathrooms: '1', utm_source: 'sales', landing_page: '/quote/',
    source_page: '/quote/', referrer: 'https://example.test/', intent: 'sale', stage: 'won', type: 'Commercial', tag: 'sale',
  };
  for (const topic of ['general-inquiry', 'existing-client', 'supplier', 'partnership', 'administrative', 'other']) {
    assert.equal((await invoke('contact', { ...sales, service: topic, message: 'Question' })).status, 200);
    assert.equal(calls.at(-1).url, env.CONTACT_FORM_WEBHOOK);
    assert.equal(calls.at(-1).payload.form_type, 'contact');
    assert.equal(calls.at(-1).payload.enquiry_type, 'contact');
    const keys = ['name', 'email', 'phone', 'postcode', 'service', 'message', 'email_marketing_consent',
      'source', 'enquiry_type', 'form_type', 'privacy_notice_version', 'classification_tags', 'timestamp', 'submission_id',
      'landing_page', 'referrer', 'utm_source'];
    for (const key of Object.keys(calls.at(-1).payload)) assert.ok(keys.includes(key), key);
    assert.equal(calls.at(-1).payload.utm_source, 'sales');
    assert.equal(calls.at(-1).payload.classification_tags, '');
  }
  assert.equal((await invoke('feedback', { ...sales, feedback: 'Private', message: 'Sale', rating: '2' })).status, 200);
  const keys = ['name', 'email', 'feedback', 'rating', 'reference', 'email_marketing_consent', 'source',
    'enquiry_type', 'form_type', 'privacy_notice_version', 'classification_tags', 'timestamp', 'submission_id'];
  for (const key of Object.keys(calls.at(-1).payload)) assert.ok(keys.includes(key), key);
  assert.equal(calls.at(-1).payload.classification_tags, '');
}));

test('explicit and legacy contact fail closed for missing or reused sales destinations, including normalized URLs', async () => noFetch(async () => {
  for (const kind of ['contact', 'quick-form']) {
    for (const CONTACT_FORM_WEBHOOK of [undefined, '', env.QUOTE_FORM_WEBHOOK, env.QUICK_FORM_WEBHOOK,
      env.DISCOUNT_FORM_WEBHOOK, 'https://receiver.example.test:443/quote', `${env.QUOTE_FORM_WEBHOOK}#different-name`]) {
      assert.equal((await invoke(kind, { name: quote.name, email: quote.email, service: 'supplier', message: 'Question',
        privacy_consent: 'yes' }, { env: { ...env, CONTACT_FORM_WEBHOOK } })).status, 503);
    }
  }
}));

test('unknown hosts are no-send even when configured with all production receivers', async () => noFetch(async () => {
  for (const host of ['unknown.example', 'highqualityclean.co.uk.evil.test', 'deploy-preview-3.netlify.app']) {
    for (const kind of ['quote', 'contact']) {
      const response = await invoke(kind, kind === 'quote' ? quote : { name: quote.name, email: quote.email, service: 'supplier', message: 'Question' }, { host });
      assert.equal(response.status, 202);
      assert.equal((await response.json()).preview, true);
    }
  }
}));

// A sales form adding optional notes must not silently change receiver/category.
test('quick sales enquiry remains sales when an optional message is present', async () => capture(async calls => {
  const response = await invoke('quick-form', { name: quote.name, email: quote.email, postcode: quote.postcode,
    property_type: 'flat', service: 'office', privacy_consent: 'yes', message: 'Please email first',
  });
  assert.equal(response.status, 200);
  assert.equal(calls[0].url, env.QUICK_FORM_WEBHOOK);
  assert.equal(calls[0].payload.form_type, 'quick-form');
  assert.equal(calls[0].payload.enquiry_type, 'quick_form');
}));

test('contact forwards landing page, referrer and cleaned campaign tags without classifying the enquiry', async () => capture(async calls => {
  const contact = { name: quote.name, email: quote.email, service: 'partnership', message: 'Question', privacy_consent: 'yes' };
  const attribution = { landing_page: 'https://highqualityclean.co.uk/?utm_source=clapham-lettings', referrer: 'https://clapham-lettings.example/',
    utm_source: 'Clapham-Lettings', utm_medium: 'referral', utm_campaign: 'gbp_listing', utm_term: 'dropped', utm_content: 'dropped', utm_id: 'dropped' };
  assert.equal((await invoke('contact', { ...contact, ...attribution })).status, 200);
  const { url, payload } = calls.at(-1);
  assert.equal(url, env.CONTACT_FORM_WEBHOOK);
  // The landing page keeps only its HQC path and the referrer only its origin.
  assert.equal(payload.landing_page, 'https://highqualityclean.co.uk/');
  assert.equal(payload.referrer, 'https://clapham-lettings.example');
  assert.deepEqual([payload.utm_source, payload.utm_medium, payload.utm_campaign], ['clapham-lettings', 'referral', 'gbp_listing']);
  for (const key of ['utm_term', 'utm_content', 'utm_id']) assert.equal(key in payload, false, key);
  // Contact is not a sales enquiry: no source, type, service or channel tags.
  assert.equal(payload.classification_tags, '');
  assert.equal(payload.enquiry_type, 'contact');
  // Contact without attribution is unchanged.
  assert.equal((await invoke('contact', contact)).status, 200);
  for (const key of ['landing_page', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign']) assert.equal(key in calls.at(-1).payload, false, key);
}));

test('campaign values that are not short lowercase slugs are blanked by the server, never rejected', async () => capture(async calls => {
  const unsafe = { utm_source: 'someone@example.test', utm_medium: '07123 456789', utm_campaign: 'call-07123456789',
    utm_content: 'https://evil.example/?q=x', utm_term: 'a'.repeat(49), utm_id: '<script>' };
  for (const [kind, body] of [['quote', quote], ['contact', { name: quote.name, email: quote.email, service: 'supplier', message: 'Question' }]]) {
    const response = await invoke(kind, { ...body, ...unsafe });
    assert.equal(response.status, 200, kind);
    const { payload } = calls.at(-1);
    for (const key of Object.keys(unsafe)) assert.ok(!(key in payload) || payload[key] === '', `${kind} ${key}`);
    assert.doesNotMatch(JSON.stringify(payload), /someone@|07123|evil|<script>|a{49}/);
  }
  assert.equal(calls[0].payload.classification_tags, classification('residential', 'deep clean'));
}));

const contactForm = { name: quote.name, email: quote.email, service: 'supplier', message: 'Question' };

test('phone numbers split by hyphens or underscores and raw whitespace in campaign tags are blanked on both forms', async () => capture(async calls => {
  const unsafe = { utm_source: '020-7946-0999', utm_medium: ' a ', utm_campaign: 'tel_07824_390336' };
  const quoteOnly = { utm_term: 'tel-020-8870-3925', utm_content: '44_7824_390336', utm_id: 'a b' };
  // The customer's own phone field is a different number, so any match below is a leaked tag.
  for (const [kind, body] of [['quote', { ...quote, phone: '020 3000 1111', ...unsafe, ...quoteOnly }], ['contact', { ...contactForm, ...unsafe }]]) {
    const before = calls.length;
    const response = await invoke(kind, body);
    assert.equal(response.status, 200, kind);
    assert.equal(calls.length, before + 1, kind);
    const { payload } = calls.at(-1);
    for (const key of Object.keys(kind === 'quote' ? { ...unsafe, ...quoteOnly } : unsafe)) assert.equal(payload[key], '', `${kind} ${key}`);
    assert.doesNotMatch(JSON.stringify(payload), /7946|0999|7824|390336|8870|3925|" a "|a b/, kind);
  }
  // Neither tag set selects a CRM channel.
  assert.equal(calls[0].payload.classification_tags, classification('residential', 'deep clean'));
  assert.equal(calls[1].payload.classification_tags, '');
}));

test('an overlong or non-text campaign tag is blanked and the enquiry is still delivered once', async () => {
  for (const kind of ['quote', 'contact']) {
    for (const utm_source of ['a'.repeat(2001), 12345, ['google'], { value: 'google' }, null, true]) {
      await capture(async calls => {
        const body = { ...(kind === 'quote' ? quote : contactForm), utm_source, utm_medium: 'referral' };
        assert.ok(JSON.stringify(body).length < 32_768);
        const response = await invoke(kind, body);
        assert.equal(response.status, 200, `${kind} ${JSON.stringify(utm_source).slice(0, 20)}`);
        assert.equal((await response.json()).ok, true);
        assert.equal(calls.length, 1, kind);
        assert.equal(calls[0].payload.utm_source, '', kind);
        assert.equal(calls[0].payload.utm_medium, 'referral', kind);
      });
    }
  }
  // The total body cap and required fields still apply.
  await noFetch(async () => {
    assert.equal((await invoke('contact', { ...contactForm, utm_source: 'a'.repeat(40_000) })).status, 413);
    assert.equal((await invoke('quote', { ...quote, phone: undefined, utm_source: 'a'.repeat(2001) })).status, 400);
  });
});

test('landing page and referrer are reduced to an HQC path and an external origin, never rejected', async () => capture(async calls => {
  const cases = [
    [{ landing_page: 'https://highqualityclean.co.uk/request-a-quote/?email=a@b.com#x', referrer: '"><img src=x>' },
      { landing_page: 'https://highqualityclean.co.uk/request-a-quote/', referrer: '' }],
    [{ landing_page: 'https://user:secret@www.highqualityclean.co.uk/contact/', referrer: 'https://user:secret@partner.example/page?email=a@b.com' },
      { landing_page: 'https://highqualityclean.co.uk/contact/', referrer: 'https://partner.example' }],
    [{ landing_page: 'https://evil.example/?q=1', referrer: 'javascript:alert(1)' }, { landing_page: '', referrer: '' }],
    [{ landing_page: 'http://highqualityclean.co.uk/', referrer: 'ftp://files.example/' }, { landing_page: '', referrer: '' }],
    [{ landing_page: '/a"><img src=x>/', referrer: 'https://a"b.example/' }, { landing_page: '', referrer: '' }],
    [{ landing_page: '/deep-cleaning-london/?utm_source=x', referrer: 'https://www.google.com/search?q=a@b.com' },
      { landing_page: 'https://highqualityclean.co.uk/deep-cleaning-london/', referrer: 'https://www.google.com' }],
    [{ landing_page: `https://highqualityclean.co.uk/${'a'.repeat(2001)}`, referrer: 42 }, { landing_page: '', referrer: '' }],
    [{ landing_page: ['https://highqualityclean.co.uk/'], referrer: { href: 'https://x.example' } }, { landing_page: '', referrer: '' }],
    [{ landing_page: '', referrer: '' }, { landing_page: '', referrer: '' }],
    [{ landing_page: '   ', referrer: '   ' }, { landing_page: '', referrer: '' }],
    [{ landing_page: '?utm_source=x', referrer: '' }, { landing_page: '', referrer: '' }],
    [{ landing_page: '#top', referrer: '' }, { landing_page: '', referrer: '' }],
    [{ landing_page: '//evil.example/path', referrer: '' }, { landing_page: '', referrer: '' }],
    [{ landing_page: '/', referrer: '' }, { landing_page: 'https://highqualityclean.co.uk/', referrer: '' }],
    [{ landing_page: 'https://highqualityclean.co.uk/', referrer: '' }, { landing_page: 'https://highqualityclean.co.uk/', referrer: '' }],
  ];
  for (const kind of ['quote', 'contact']) {
    for (const [input, expected] of cases) {
      const before = calls.length;
      const response = await invoke(kind, { ...(kind === 'quote' ? quote : contactForm), ...input });
      assert.equal(response.status, 200, `${kind} ${JSON.stringify(input).slice(0, 60)}`);
      assert.equal(calls.length, before + 1);
      const { payload } = calls.at(-1);
      assert.deepEqual({ landing_page: payload.landing_page, referrer: payload.referrer }, expected, `${kind} ${JSON.stringify(input).slice(0, 60)}`);
      assert.doesNotMatch(JSON.stringify(payload), /a@b\.com|<img|secret|evil|javascript/, kind);
    }
  }
}));

test('quotes from tagged Google Business Profile and partner links carry one finite channel tag', async () => capture(async calls => {
  for (const [utm, channel] of [
    [{ utm_source: 'google', utm_medium: 'organic', utm_campaign: 'gbp_listing' }, 'gbp'],
    [{ utm_source: 'google', utm_campaign: 'GBP-Post' }, 'gbp'],
    [{ utm_source: 'clapham-lettings', utm_medium: 'referral' }, 'partner'],
    [{ utm_source: 'clapham-lettings', utm_medium: 'partner', utm_campaign: 'spring-offer' }, 'partner'],
    [{ utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'spring' }, ''],
    [{ utm_source: 'google', utm_campaign: 'gbp listing' }, ''],
    [{ utm_medium: 'referral@example.test' }, ''],
    [{}, ''],
  ]) {
    assert.equal((await invoke('quote', { ...quote, ...utm })).status, 200);
    const tags = calls.at(-1).payload.classification_tags.split(',');
    assert.deepEqual(tags.slice(0, 3), classification('residential', 'deep clean').split(','));
    assert.deepEqual(tags.slice(3), channel ? [`hqc - channel - ${channel}`] : [], JSON.stringify(utm));
    // The partner's own name never becomes a CRM tag.
    assert.doesNotMatch(calls.at(-1).payload.classification_tags, /clapham|spring|listing/);
  }
  assert.equal((await invoke('quick-form', { name: quote.name, email: quote.email, postcode: quote.postcode, property_type: 'Apartment',
    service: 'WellClean™', privacy_consent: 'yes', utm_campaign: 'gbp' })).status, 200);
  assert.equal(calls.at(-1).payload.classification_tags, classification('residential', 'wellness'));
  assert.equal('utm_campaign' in calls.at(-1).payload, false);
}));

test('quote and contact hidden fields are filled only from consented, cleaned attribution', async () => {
  const { outputFiles } = await build({
    entryPoints: [new URL('../src/scripts/attribution-fields.js', import.meta.url).pathname],
    bundle: true, write: false, format: 'iife', globalName: 'fields', target: 'es2022',
  });
  const run = (consent, attribution) => {
    const local = new Map(consent === undefined ? [] : [['hqc:cookie-preferences:v1', JSON.stringify(consent)]]);
    const session = new Map(attribution === undefined ? [] : [['hqc:attribution', typeof attribution === 'string' ? attribution : JSON.stringify(attribution)]]);
    const listeners = {};
    const window = {
      localStorage: { getItem: key => local.get(key) ?? null },
      sessionStorage: { getItem: key => session.get(key) ?? null },
      addEventListener: (name, fn) => { (listeners[name] ??= []).push(fn); },
    };
    const names = ['landing_page', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id'];
    const inputs = Object.fromEntries(names.map(name => [name, { value: 'stale' }]));
    const form = { querySelector: selector => inputs[selector.match(/^input\[type="hidden"\]\[name="([a-z_]+)"\]$/)?.[1]] ?? null };
    const context = { window, URL };
    vm.runInNewContext(`${outputFiles[0].text}; this.fields = fields;`, context);
    context.fields.watchAttributionFields(form);
    const values = () => Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.value]));
    return { values, local, listeners };
  };
  const stored = { landingPage: 'https://highqualityclean.co.uk/?utm_source=google', referrer: 'javascript:alert(1)',
    utm: { utm_source: 'Google', utm_medium: 'organic', utm_campaign: 'someone@example.test', utm_term: 'call-07123456789', utm_content: 'flyer', utm_id: 'x y' } };
  const accepted = run({ version: 1, analytics: true }, stored);
  assert.deepEqual(accepted.values(), { landing_page: 'https://highqualityclean.co.uk/', referrer: '', utm_source: 'google', utm_medium: 'organic',
    utm_campaign: '', utm_term: '', utm_content: 'flyer', utm_id: '' });
  // Stored values are re-cleaned: query-borne emails, markup, phone-like and space-padded tags never fill a field.
  const hostile = run({ version: 1, analytics: true }, { landingPage: 'https://highqualityclean.co.uk/contact/?email=a@b.com', referrer: '"><img src=x>',
    utm: { utm_source: '020-7946-0999', utm_medium: ' a ', utm_campaign: 'tel_07824_390336', utm_content: 'flyer' } });
  assert.deepEqual(hostile.values(), { landing_page: 'https://highqualityclean.co.uk/contact/', referrer: '', utm_source: '', utm_medium: '',
    utm_campaign: '', utm_term: '', utm_content: 'flyer', utm_id: '' });
  const external = run({ version: 1, analytics: true }, { landingPage: 'https://evil.example/', referrer: 'https://partner.example/page?x=1', utm: {} });
  assert.deepEqual([external.values().landing_page, external.values().referrer], ['', 'https://partner.example']);
  for (const [consent, attribution] of [[undefined, stored], [{ version: 1, analytics: false }, stored], [{ version: 2, analytics: true }, stored],
    [{ version: 1, analytics: true }, 'not json'], [{ version: 1, analytics: true }, undefined], [{ version: 1, analytics: true }, ['x']]]) {
    assert.ok(Object.values(run(consent, attribution).values()).every(value => value === ''), JSON.stringify(consent));
  }
  // Withdrawal later in the tab clears the fields again.
  accepted.local.set('hqc:cookie-preferences:v1', JSON.stringify({ version: 1, analytics: false }));
  accepted.listeners['hqc:cookie-preferences-updated'].forEach(fn => fn());
  assert.ok(Object.values(accepted.values()).every(value => value === ''));
  // Submitting those blank hidden fields after declined or withdrawn consent must keep attribution blank in both receivers (never invent homepage).
  const declined = run({ version: 1, analytics: false }, stored).values();
  const withdrawn = accepted.values();
  const contactKeys = ['landing_page', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign'];
  const quoteKeys = [...contactKeys, 'utm_term', 'utm_content', 'utm_id'];
  for (const [label, fields] of [['declined', declined], ['withdrawn', withdrawn]]) {
    await capture(async calls => {
      const qRes = await invoke('quote', { ...quote, ...fields });
      assert.equal(qRes.status, 200, `quote ${label}`);
      assert.equal(calls.length, 1, `quote ${label}`);
      for (const key of quoteKeys) assert.equal(calls[0].payload[key], '', `quote ${label} ${key}`);
      const contactFields = Object.fromEntries(contactKeys.map(key => [key, fields[key]]));
      const cRes = await invoke('contact', { ...contactForm, ...contactFields });
      assert.equal(cRes.status, 200, `contact ${label}`);
      assert.equal(calls.length, 2, `contact ${label}`);
      for (const key of contactKeys) assert.equal(calls[1].payload[key], '', `contact ${label} ${key}`);
    });
  }
  const contact = await readFile(new URL('../src/pages/contact.astro', import.meta.url), 'utf8');
  for (const name of ['landing_page', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign']) assert.match(contact, new RegExp(`<input type="hidden" name="${name}" />`));
  assert.match(contact, /watchAttributionFields\(form\);/);
  const quotePage = await readFile(new URL('../src/pages/request-a-quote.astro', import.meta.url), 'utf8');
  assert.match(quotePage, /fillAttributionFields\(document\.getElementById\('routed-quote-form'\)/);
  assert.doesNotMatch(quotePage, /readAttribution/);
});
