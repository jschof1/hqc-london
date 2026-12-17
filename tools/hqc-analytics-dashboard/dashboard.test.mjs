import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { handle } from './worker.mjs';
import { COOKIE, MAX_AGE_S, sha256Hex } from './auth.mjs';
import { addDays, buildQueries, clearCache, periodFor, QUERY_URL, safePath, STALE_MS } from './analytics.mjs';
import { escapeHtml } from './page.mjs';

// A date well after tracking began (10 December 2026), so comparisons and
// daily zeros are real. Coverage before tracking began is tested separately.
const NOW = Date.parse('2027-12-03T12:00:00Z');
const SECRET = 's'.repeat(40);
const LINK_KEY = 'k'.repeat(43);
const OWNER_KEY = 'o'.repeat(43);
const sha = value => createHash('sha256').update(value).digest('hex');
const SIGNIN_KEYS = JSON.stringify({ [sha(LINK_KEY)]: { name: 'Pedro', email: 'pedro@example.test' }, [sha(OWNER_KEY)]: { name: 'Owner', email: 'Owner@Example.test' } });
const env = { SESSION_SECRET: SECRET, SIGNIN_KEYS, POSTHOG_QUERY_TOKEN: 'phx_secret_token' };
const FORM = { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin' };
const post = (key, { headers = FORM, ...rest } = {}) => request('/signin', { method: 'POST', headers, body: `key=${encodeURIComponent(key)}`, ...rest });
const b64 = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

// A session cookie header as the Worker would issue it, optionally altered.
function session({ now = NOW, key = LINK_KEY, sub = sha(key), exp = Math.floor(now / 1000) + MAX_AGE_S, secret = SECRET, payload } = {}) {
  const body = payload ?? b64({ sub, exp });
  return `${COOKIE}=${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

const ZERO = { summary: [[0, 0, 0, 0]], trend: [], paths: [], sources: [], enquiries: [], actions: [], campaigns: [] };

function provider({ data = ZERO, status = 200, throws = false, shape } = {}) {
  const calls = { queries: [] };
  const fetchImpl = async (url, init = {}) => {
    assert.equal(url, QUERY_URL);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.authorization, 'Bearer phx_secret_token');
    const sql = JSON.parse(init.body).query.query;
    calls.queries.push(sql);
    if (throws) throw new Error('network down phx_secret_token');
    const name = sql.includes('previous_visitors') ? 'summary' : sql.includes('AS day') ? 'trend' : sql.includes('AS path') ? 'paths'
      : sql.includes('AS source') ? 'sources' : sql.includes('AS stage') ? 'enquiries' : sql.includes('AS tag_source') ? 'campaigns' : 'actions';
    return new Response(shape ?? JSON.stringify({ results: data[name] ?? [], columns: [] }), { status });
  };
  return { fetchImpl, calls };
}

async function request(path = '/', { cookie, method = 'GET', env: override = env, now = NOW, headers: extra = {}, body, ...opts } = {}) {
  clearCache();
  const p = provider(opts);
  const headers = { ...(cookie ? { cookie } : {}), ...extra };
  const response = await handle(new Request(`https://dash.example.test${path}`, { method, headers, body, redirect: 'manual', ...(body instanceof ReadableStream ? { duplex: 'half' } : {}) }), override, { fetchImpl: p.fetchImpl, now });
  return { response, html: method === 'HEAD' ? '' : await response.text(), calls: p.calls };
}

test('a valid session for a listed person shows the dashboard', async () => {
  const { response, html, calls } = await request('/', { cookie: session({ key: OWNER_KEY }) });
  assert.equal(response.status, 200);
  assert.match(html, /Website activity/);
  assert.match(html, /Signed in as owner@example.test/);
  assert.match(html, /<form method="post" action="\/signout">/);
  assert.equal(calls.queries.length, 7);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('referrer-policy'), 'same-origin');
  assert.doesNotMatch(html, /<script|phx_|posthog\.com/i);
});

test('the sign-in page reads the key from the fragment and runs only its own hashed script', async () => {
  const { response, html, calls } = await request('/signin');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('referrer-policy'), 'same-origin');
  const script = html.match(/<script>([^<]+)<\/script>/)[1];
  assert.match(script, /location\.hash/);
  assert.match(script, /history\.replaceState/);
  assert.match(script, /addEventListener\('hashchange',r\)/);
  const hash = createHash('sha256').update(script).digest('base64');
  assert.match(response.headers.get('content-security-policy'), new RegExp(`^default-src 'none'; script-src 'sha256-${hash.replace(/[+/]/g, '\\$&')}';`));
  assert.match(html, /<form id="go" method="post" action="\/signin" hidden>/);
  assert.equal(calls.queries.length, 0);
  assert.equal((await request('/')).html.includes('<script'), false);
});

test('a valid key posted from the sign-in page sets a 400-day HttpOnly session and redirects home', async () => {
  for (const headers of [FORM, { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://dash.example.test' }]) {
    const { response, calls } = await post(LINK_KEY, { headers });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, new RegExp(`^${COOKIE}=[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE_S}$`));
    assert.doesNotMatch(cookie, new RegExp(LINK_KEY));
    assert.equal(calls.queries.length, 0);
    const home = await request('/', { cookie: cookie.split(';')[0] });
    assert.equal(home.response.status, 200);
    assert.match(home.html, /Signed in as pedro@example.test/);
  }
});

test('unknown, malformed, cross-site and key-in-URL sign-ins are refused without a cookie', async () => {
  const attempts = [
    post('x'.repeat(43)),
    post('short'),
    post(sha(LINK_KEY) + 'x'),
    post(LINK_KEY, { headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'cross-site' } }),
    post(LINK_KEY, { headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-site' } }),
    post(LINK_KEY, { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example.test' } }),
    post(LINK_KEY, { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'null' } }),
    post(LINK_KEY, { headers: { 'content-type': 'application/x-www-form-urlencoded' } }),
    post(LINK_KEY, { headers: { ...FORM, 'content-type': 'text/plain' } }),
    request('/signin', { method: 'POST', headers: FORM, body: `key=${LINK_KEY}&pad=${'a'.repeat(600)}` }),
    request(`/signin/${LINK_KEY}`),
    request('/signin', { method: 'POST', headers: FORM, body: new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode(`key=${LINK_KEY}&`.padEnd(400, 'a'))); } }) }),
    request(`/signin?key=${LINK_KEY}`, { method: 'PUT', headers: FORM }),
  ];
  for (const attempt of attempts) {
    const { response, calls } = await attempt;
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(calls.queries.length, 0);
  }
});

test('missing, forged, expired, revoked and tampered sessions are refused before any data query', async () => {
  const good = session();
  const [name, value] = good.split('=');
  const cases = [
    undefined,
    `${COOKIE}=not-a-session`,
    `${COOKIE}=a.b.c`,
    session({ secret: 'x'.repeat(40) }),
    session({ exp: NOW / 1000 - 1 }),
    session({ exp: NOW / 1000 + MAX_AGE_S * 2 }),
    session({ sub: sha('removed-link-key-removed-link-key-00') }),
    session({ sub: 'a'.repeat(64) }),
    session({ payload: b64({ sub: sha(LINK_KEY) }) }),
    session({ payload: b64('null') }),
    `${name}=${b64({ sub: sha(OWNER_KEY), exp: NOW / 1000 + 600 })}.${value.split('.')[1]}`,
    `hqc_session=${value}`,
    `${good}; ${good}`,
    `${COOKIE}=${'a'.repeat(2000)}.b`,
  ];
  for (const cookie of cases) {
    const { response, html, calls } = await request('/?range=7', { cookie });
    assert.equal(response.status, 403, `expected 403 for ${String(cookie).slice(0, 40)}`);
    assert.equal(calls.queries.length, 0);
    assert.doesNotMatch(html, /Visitors|Signed in/);
    assert.match(html, /Open the personal sign-in link you were sent/);
  }
});

test('removing a link from SIGNIN_KEYS ends its existing sessions', async () => {
  const cookie = session();
  assert.equal((await request('/', { cookie })).response.status, 200);
  const without = { ...env, SIGNIN_KEYS: JSON.stringify({ [sha(OWNER_KEY)]: { name: 'Owner' } }) };
  assert.equal((await request('/', { cookie, env: without })).response.status, 403);
  assert.equal((await post(LINK_KEY, { env: without })).response.status, 403);
});

test('a session more than a day old is renewed for another 400 days; a fresh one is not rewritten', async () => {
  const old = await request('/', { cookie: session({ exp: NOW / 1000 + MAX_AGE_S - 2 * 86400 }) });
  assert.equal(old.response.status, 200);
  const renewed = old.response.headers.get('set-cookie');
  assert.match(renewed, new RegExp(`^${COOKIE}=.+; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE_S}$`));
  const claims = JSON.parse(Buffer.from(renewed.split('=')[1].split('.')[0], 'base64url'));
  assert.deepEqual(claims, { sub: sha(LINK_KEY), exp: NOW / 1000 + MAX_AGE_S });
  assert.equal((await request('/', { cookie: session({ exp: NOW / 1000 + MAX_AGE_S - 600 }) })).response.headers.get('set-cookie'), null);
});

test('sign-out is a same-origin post that clears the session cookie', async () => {
  for (const [method, headers] of [['GET', {}], ['POST', { 'sec-fetch-site': 'cross-site' }], ['POST', { origin: 'https://evil.example.test' }], ['POST', {}]]) {
    const refused = await request('/signout', { cookie: session(), method, headers });
    assert.equal(refused.response.status, 405);
    assert.equal(refused.response.headers.get('set-cookie'), null);
  }
  for (const headers of [{ origin: 'https://dash.example.test' }, { origin: 'null' }]) {
    const fallback = await request('/signout', { cookie: session(), method: 'POST', headers });
    assert.equal(fallback.response.status, headers.origin === 'null' ? 405 : 200);
  }
  const { response, html } = await request('/signout', { cookie: session(), method: 'POST', headers: { 'sec-fetch-site': 'same-origin' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  assert.match(html, /Signed out/);
});

test('missing or invalid sign-in configuration fails closed', async () => {
  const cookie = session();
  for (const override of [
    {},
    { ...env, SESSION_SECRET: 'short' },
    { ...env, SIGNIN_KEYS: '' },
    { ...env, SIGNIN_KEYS: '{}' },
    { ...env, SIGNIN_KEYS: '[]' },
    { ...env, SIGNIN_KEYS: 'not json' },
    { ...env, SIGNIN_KEYS: JSON.stringify({ [LINK_KEY]: { name: 'Plain key, not a hash' } }) },
    { ...env, SIGNIN_KEYS: JSON.stringify({ [sha(LINK_KEY)]: {} }) },
  ]) {
    const { response, calls } = await request('/', { cookie, env: override });
    assert.equal(response.status, 503);
    assert.equal(calls.queries.length, 0);
    assert.equal((await post(LINK_KEY, { env: override })).response.status, 503);
  }
});

test('the hash helper matches the operator script', async () => {
  assert.equal(await sha256Hex(LINK_KEY), sha(LINK_KEY));
});

test('signed-out callers cannot discover other paths or methods', async () => {
  for (const [path, method] of [['/admin', 'GET'], ['/', 'POST'], ['/api', 'GET'], ['/cdn-cgi/access/logout', 'GET']]) {
    const { response } = await request(path, { method });
    assert.equal(response.status, 403);
  }
  const cookie = session();
  assert.equal((await request('/api', { cookie })).response.status, 404);
  assert.equal((await request('/', { cookie, method: 'POST' })).response.status, 405);
});

test('range accepts only 7, 30 and 90 days and everything else uses 30', async () => {
  const cookie = session();
  for (const [query, days] of [['7', 7], ['30', 30], ['90', 90], ['365', 30], ['1;DROP', 30], ['', 30]]) {
    const { html, calls } = await request(`/?range=${encodeURIComponent(query)}`, { cookie });
    assert.ok(calls.queries.every(sql => sql.includes(`INTERVAL ${days * 2 + 2} DAY`) && !sql.includes('DROP')));
    assert.match(html, new RegExp(`<option value="${days}" selected>`));
  }
  assert.throws(() => periodFor(365, NOW));
  assert.throws(() => buildQueries({ ...periodFor(7, NOW), start: "2026-01-01'); DROP" }));
});

test('queries are aggregate, HQC production only and never select identifiers', () => {
  for (const [name, sql] of Object.entries(buildQueries(periodFor(30, NOW)))) {
    assert.match(sql, /site_environment = 'production'/);
    assert.match(sql, /GROUP BY|uniqIf/);
    assert.match(sql, /LIMIT \d+|uniqIf/);
    assert.doesNotMatch(sql.replace(/uniq(If)?\(distinct_id/g, ''), /distinct_id|person|\$ip|email|\$current_url|\$referrer/);
    // Campaign tags are read only by the tracked-links query, and only through the slug filter.
    if (name !== 'campaigns') assert.doesNotMatch(sql, /utm_/, name);
  }
});

test('the tracked-links query reads only the three campaign tags, filtered to the site slug rule before grouping', () => {
  const sql = buildQueries(periodFor(30, NOW)).campaigns;
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const raw = `coalesce(properties.${key}, '')`.replace(/[.()$]/g, '\\$&');
    assert.match(sql, new RegExp(`if\\(match\\(${raw}, '\\^\\[a-z0-9\\]\\[a-z0-9_-\\]\\{0,47\\}\\$'\\) AND NOT match\\(${raw}, '\\(\\[0-9\\]\\[-_\\]\\*\\)\\{6\\}'\\), ${raw}, ''\\) AS tag_${key.slice(4)}`));
  }
  assert.doesNotMatch(sql, /utm_(content|term|id)|gclid|fbclid/);
  assert.match(sql, /GROUP BY tag_source, tag_medium, tag_campaign\nORDER BY visitors DESC, enquiries DESC, tag_source, tag_medium, tag_campaign LIMIT 11$/);
  assert.match(sql, /properties\.form IN \('quote', 'quick', 'discount'\)\) AS enquiries/);
  assert.match(sql, /\) != ''\n/);
});

test('provider errors and network failures show an error state without provider details', async () => {
  const cookie = session();
  for (const opts of [{ status: 500 }, { status: 401 }, { throws: true }, { shape: '{"results":"nope"}' }, { shape: 'not json' }]) {
    const { response, html } = await request('/', { cookie, ...opts });
    assert.equal(response.status, 502);
    assert.match(html, /Figures could not load/);
    assert.match(html, /role="alert"/);
    assert.doesNotMatch(html, /phx_|network down|500|401/);
  }
});

test('missing query token shows a not-connected state', async () => {
  const { response, html, calls } = await request('/', { cookie: session(), env: { ...env, POSTHOG_QUERY_TOKEN: '' } });
  assert.equal(response.status, 503);
  assert.match(html, /Not connected yet/);
  assert.equal(calls.queries.length, 0);
});

test('zero data shows clear empty states', async () => {
  const { response, html } = await request('/', { cookie: session() });
  assert.equal(response.status, 200);
  assert.match(html, /No activity yet/);
  assert.match(html, /No quote, quick enquiry or offer forms were started/);
  assert.match(html, /No pages were viewed/);
  assert.match(html, /No form problems were recorded/);
});

test('populated and truncated data render labelled, escaped aggregates', async () => {
  const real = ['/contact/', '/faq/', '/offer/', '/discount/', '/feedback/', '/how-we-work/', '/case-studies/', '/cleaning-faqs/', '/areas/', '/disclaimer/', '/about-high-quality-clean/'];
  const many = real.map((path, i) => [path, 100 - i, 50 - i]);
  const data = {
    summary: [[120, 400, 100, 380]],
    trend: [['2027-12-02', 10, 30], ['2027-12-03', 12, 40]],
    paths: [['<script>alert(1)</script>', 500, 1], ...many.slice(0, 10)],
    sources: [['google', 60, 200], ['unattributed', 40, 150], ['"><img src=x>', 5, 5]],
    enquiries: [['form_started', 'quote', '', 20], ['form_attempted', 'quote', '', 12], ['form_receipt', 'quote', '', 10],
      ['form_validation', 'quote', 'required', 4], ['form_error', 'contact', 'server_validation', 1], ['form_error', 'x<y>', 'y', 999]],
    actions: [['phone_click', 7], ['booking_page_viewed', 3]],
  };
  const { html } = await request('/?range=7', { cookie: session(), data });
  assert.doesNotMatch(html, /<script>alert|<img src=x|x<y>|No activity yet/);
  assert.match(html, /Other pages/);
  assert.match(html, /Top 10 shown/);
  assert.match(html, /Google/);
  assert.match(html, /Direct or unknown/);
  assert.match(html, /Accepted by the website: 10</);
  assert.doesNotMatch(html, /\d%( of|<)/);
  assert.match(html, /A required answer was missing/);
  assert.match(html, /Tapped to call/);
  assert.match(html, /Up 20% on 20 Nov to 26 Nov/);
  assert.match(html, /27 Nov to 3 Dec 2027, London time/);
  assert.match(html, /<h2 id="sources-title">Where visitors came from<\/h2>/);
  assert.match(html, /<th scope="col" class="n">Visitors<\/th>/);
  assert.equal((html.match(/<rect /g) ?? []).length, 2);
});

test('escapeHtml covers every HTML-significant character', () => {
  assert.equal(escapeHtml(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('page meets small-screen and accessibility layout rules', async () => {
  const { html } = await request('/', { cookie: session(), data: { ...ZERO, summary: [[1, 1, 0, 0]], trend: [['2027-12-03', 1, 1]] } });
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<html lang="en-GB">/);
  assert.match(html, /class="skip" href="#main"/);
  assert.match(html, /<label for="range">/);
  assert.match(html, /:focus-visible\{outline:3px/);
  assert.match(html, /@media \(max-width:40rem\)/);
  assert.match(html, /overflow-wrap:anywhere/);
  assert.match(html, /role="img" aria-labelledby="trend-title trend-desc"/);
  assert.doesNotMatch(html, /animation|transition|@import|https?:\/\/(?!www\.w3)/);
  assert.match(html, /min-height:44px/);
});

test('wrangler config keeps public URLs off and declares no routes', async () => {
  const text = (await readFile(new URL('./wrangler.jsonc', import.meta.url), 'utf8')).replace(/\/\/.*$/gm, '');
  const config = JSON.parse(text);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.main, 'worker.mjs');
  assert.equal(config.routes, undefined);
  assert.equal(config.route, undefined);
  assert.equal(config.vars, undefined);
});

const cookieFor = () => session();
const page = async (data, path = '/?range=7') => (await request(path, { cookie: cookieFor(), data })).html;
const tile = html => html.match(/Enquiries accepted<\/dt><dd><span class="figure">([\d,]+)</)?.[1];

test('headline enquiries count only quote, quick and offer forms, other forms are shown apart', async () => {
  const html = await page({ ...ZERO, enquiries: [
    ['form_started', 'quote', '', 5], ['form_receipt', 'quote', '', 2], ['form_receipt', 'quick', '', 3],
    ['form_receipt', 'discount', '', 1], ['form_started', 'contact', '', 40], ['form_receipt', 'contact', '', 30],
    ['form_receipt', 'feedback', '', 20], ['form_receipt', 'legacy_quote', '', 10], ['form_receipt', '', '', 9],
  ] });
  assert.equal(tile(html), '6');
  assert.match(html, /Accepted by the website: 6</);
  assert.match(html, /Started a form: 5</);
  assert.match(html, /<h3 id="other-forms-title">Other forms, not counted as enquiries<\/h3>/);
  const other = html.slice(html.indexOf('other-forms-title'));
  assert.match(other, /Contact form<\/th><td class="n">40<\/td><td class="n">0<\/td><td class="n">30</);
  assert.match(other, /Feedback form/);
  assert.match(other, /Older quote form/);
  assert.doesNotMatch(html, /of starts|of forms started|conversion/i);
});

test('current, prior and daily windows share London calendar dates across DST and empty days', async () => {
  for (const [instant, today] of [
    ['2026-03-29T00:30:00Z', '2026-03-29'], ['2026-03-29T23:30:00Z', '2026-03-30'],
    ['2026-10-25T00:30:00Z', '2026-10-25'], ['2026-10-25T23:30:00Z', '2026-10-25'],
    ['2026-06-30T23:30:00Z', '2026-07-01'], ['2026-12-31T23:59:00Z', '2026-12-31'],
  ]) {
    for (const days of [7, 30, 90]) {
      const period = periodFor(days, Date.parse(instant));
      assert.equal(period.end, today);
      assert.equal(addDays(period.start, days - 1), period.end);
      assert.equal(addDays(period.priorEnd, 1), period.start);
      assert.equal(addDays(period.priorStart, days - 1), period.priorEnd);
      const sql = buildQueries(period);
      assert.match(sql.summary, new RegExp(`>= toDate\\('${period.priorStart}'\\).*<= toDate\\('${period.end}'\\)`));
      for (const name of ['trend', 'paths', 'sources', 'enquiries', 'actions']) {
        assert.ok(sql[name].includes(`>= toDate('${period.start}')`) && sql[name].includes(`<= toDate('${period.end}')`), name);
      }
    }
  }
  // 31 Oct 2027 is the 25-hour day. Seven days to 6 Nov must be seven distinct dates, gaps filled with zero.
  const now = Date.parse('2027-11-06T23:30:00Z');
  clearCache();
  const p = provider({ data: { ...ZERO, summary: [[2, 3, 0, 0]], trend: [['2027-10-31', 1, 2], ['2027-11-06', 1, 1]] } });
  const response = await handle(new Request('https://dash.example.test/?range=7', { headers: { cookie: session({ now }) } }), env, { fetchImpl: p.fetchImpl, now });
  const html = await response.text();
  const days = [...html.matchAll(/<tr><th scope="row">(\d+ \w+)<\/th><td class="n">(\d+)<\/td><td class="n">(\d+)</g)].map(m => m.slice(1).join(' '));
  assert.deepEqual(days, ['31 Oct 1 2', '1 Nov 0 0', '2 Nov 0 0', '3 Nov 0 0', '4 Nov 0 0', '5 Nov 0 0', '6 Nov 1 1']);
  assert.match(html, /None from 24 Oct to 30 Oct/);
  assert.match(html, /31 Oct to 6 Nov 2027, London time/);
});

test('wrong provider row shapes fail as unavailable instead of rendering zeros', async () => {
  const cookie = cookieFor();
  for (const data of [
    { ...ZERO, summary: [] },
    { ...ZERO, summary: [[1, 2, 3]] },
    { ...ZERO, summary: [['1', 2, 3, 4]] },
    { ...ZERO, summary: [[1, 2, 3, 4]], trend: [['2027-12-03', null, 1]] },
    { ...ZERO, trend: [['2027-11-01', 1, 1]] },
    { ...ZERO, trend: [['3 Dec', 1, 1]] },
    { ...ZERO, paths: [['/', -1, 1]] },
    { ...ZERO, sources: [['google', 1.5, 1]] },
    { ...ZERO, enquiries: [['form_receipt', 'quote', '', 1, 'extra']] },
    { ...ZERO, enquiries: [['form_bogus', 'quote', '', 1]] },
    { ...ZERO, actions: [['<b>x</b>', 2]] },
    { ...ZERO, actions: [{ action: 'phone_click', total: 1 }] },
  ]) {
    const { response, html } = await request('/?range=7', { cookie, data });
    assert.equal(response.status, 502, JSON.stringify(data));
    assert.match(html, /Figures could not load/);
    assert.doesNotMatch(html, /At a glance|No activity yet/);
  }
});

test('a provider failure after a good load shows labelled stale figures, then unavailable after a day', async () => {
  clearCache();
  const good = provider({ data: { ...ZERO, summary: [[4, 9, 0, 0]] } });
  const bad = provider({ status: 500 });
  const call = async (fetchImpl, now) => {
    const cookie = session({ now });
        const response = await handle(new Request('https://dash.example.test/?range=30', { headers: { cookie } }), env, { fetchImpl, now });
    return { status: response.status, html: await response.text() };
  };
  assert.equal((await call(good.fetchImpl, NOW)).status, 200);
  const stale = await call(bad.fetchImpl, NOW + 5 * 60 * 1000);
  assert.equal(stale.status, 200);
  assert.match(stale.html, /Showing earlier figures/);
  assert.match(stale.html, /role="alert" aria-labelledby="stale-title"/);
  assert.match(stale.html, /class="figure">9</);
  const expired = await call(bad.fetchImpl, NOW + STALE_MS + 1);
  assert.equal(expired.status, 502);
  assert.match(expired.html, /Figures could not load/);
  clearCache();
});

test('page paths are shaped through the canonical site allowlist', async () => {
  assert.equal(safePath('/locations/london/battersea/'), '/locations/london/battersea/');
  assert.equal(safePath('/Contact'), '/contact/');
  for (const value of ['/admin/', '/contact/?email=a@b.c', '/quote/abc123/', null, 42, '']) assert.equal(safePath(value), '/other/');
  // The query already buckets paths; a stray raw path is still shown as Other.
  const html = await page({ ...ZERO, summary: [[1, 4, 0, 0]], paths: [['/admin/', 3, 1], ['/locations/london/battersea/', 1, 1]] });
  assert.match(html, /Other pages<span class="mini"[^>]*><span style="width:100%"><\/span><\/span><\/td><td class="n">3</);
  assert.match(html, /\/locations\/london\/battersea\//);
  assert.doesNotMatch(html, /\/admin\/|\/private\//);
});

test('zero values draw no bar and empty actions describe link and booking intent', async () => {
  const html = await page({ ...ZERO, enquiries: [['form_started', 'quote', '', 5]] });
  assert.match(html, /Pressed send: 0<\/span><span class="bar" aria-hidden="true"><\/span>/);
  assert.match(html, /Started a form: 5<\/span><span class="bar" aria-hidden="true"><span style="width:100%">/);
  assert.doesNotMatch(html, /width:2%/);
  assert.match(html, /No calls or link, button or booking clicks were recorded in this period\./);
});

test('every page has one h1 and every dashboard section is headed for navigation', async () => {
  const html = await page({ ...ZERO, summary: [[1, 1, 0, 0]], actions: [['phone_click', 1]], enquiries: [['form_receipt', 'contact', '', 1]] });
  assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1);
  for (const title of ['At a glance', 'Enquiry journey', 'Essential Clean™ booking interest', 'Visits over time', 'Where visitors came from', 'Most viewed pages', 'Calls, clicks and booking interest', 'Where enquiries got stuck', 'Tracked links and partners']) {
    assert.match(html, new RegExp(`<h2 id="[a-z-]+">${title}</h2>`));
  }
  const sections = html.match(/<section aria-labelledby="([a-z-]+)"/g).map(m => m.match(/"(.+)"/)[1]);
  for (const id of sections) assert.match(html, new RegExp(`<h2 id="${id}">`));
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const status of [403, 503]) {
    const message = (await request('/', { env: status === 503 ? {} : env, cookie: status === 503 ? cookieFor() : undefined })).html;
    assert.equal((message.match(/<h1[ >]/g) ?? []).length, 1);
  }
});

test('paths and sources are grouped into their displayed bucket inside the query, before counting and the top limit', () => {
  const sql = buildQueries(periodFor(30, NOW));
  // The grouped column is the canonical bucket, not the raw property.
  assert.match(sql.paths, /^SELECT if\(coalesce\(properties\.\$pathname, ''\) LIKE '\/%' AND concat\(replaceRegexpAll\(lower\(coalesce\(properties\.\$pathname, ''\)\), '\/\+\$', ''\), '\/'\) IN \('\/', /);
  assert.match(sql.paths, /, '\/other\/'\) AS path, count\(\) AS views, uniq\(distinct_id\) AS visitors/);
  assert.match(sql.paths, /GROUP BY path ORDER BY views DESC, path LIMIT 11$/);
  assert.ok(sql.paths.includes("'/locations/london/battersea/'"));
  assert.doesNotMatch(sql.paths, /GROUP BY properties/);
  assert.match(sql.sources, /^SELECT if\(coalesce\(properties\.acquisition_source, ''\) IN \('google', 'bing', 'facebook', 'instagram', 'linkedin', 'gbp', 'partner', 'unattributed'\), coalesce\(properties\.acquisition_source, ''\), 'other'\) AS source, uniq\(distinct_id\) AS visitors/);
  assert.match(sql.sources, /GROUP BY source ORDER BY visitors DESC, source LIMIT 11$/);
});

test('a visitor seen on several unknown pages or sources is counted once in the Other row', async () => {
  // Provider already grouped: one Other row whose distinct-visitor count is 1.
  const html = await page({ ...ZERO, summary: [[1, 3, 0, 0]],
    paths: [['/other/', 3, 1]], sources: [['other', 1, 3]] });
  assert.match(html, /Other pages<span class="mini"[^>]*><span style="width:100%"><\/span><\/span><\/td><td class="n">3<\/td><td class="n">1</);
  assert.match(html, /<th scope="row">Other<span class="mini"[^>]*><span style="width:100%"><\/span><\/span><\/th><td class="n">1<\/td><td class="n">3</);
});

test('two provider rows for one displayed bucket fail rather than add distinct visitors', async () => {
  const cookie = cookieFor();
  for (const data of [
    { ...ZERO, paths: [['/admin/', 2, 1], ['/private/', 1, 1]] },
    { ...ZERO, paths: [['/contact/', 2, 1], ['/Contact', 1, 1]] },
    { ...ZERO, sources: [['tiktok', 1, 1], ['<x>', 1, 1]] },
    { ...ZERO, sources: [['google', 3, 3], ['google', 1, 1]] },
  ]) {
    const { response, html } = await request('/?range=7', { cookie, data });
    assert.equal(response.status, 502, JSON.stringify(data));
    assert.match(html, /Figures could not load/);
  }
});

test('ten real pages stay listed when Other is among the top rows', async () => {
  const real = ['/contact/', '/faq/', '/offer/', '/discount/', '/feedback/', '/how-we-work/', '/case-studies/', '/cleaning-faqs/', '/areas/', '/disclaimer/'];
  const html = await page({ ...ZERO, summary: [[50, 200, 0, 0]],
    paths: [['/other/', 90, 30], ...real.map((path, i) => [path, 50 - i, 5])] });
  const listed = [...html.matchAll(/<td class="path">([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(listed, ['Other pages', ...real.slice(0, 9)]);
  assert.match(html, /Top 10 shown/);
});

test('comparison copy says the current period includes today so far and the earlier one is complete', async () => {
  const html = await page({ ...ZERO, summary: [[120, 400, 100, 380]] });
  assert.match(html, /Up 20% on 20 Nov to 26 Nov/);
  assert.match(html, /Compared with 20 Nov to 26 Nov, which is complete\. This period includes today so far, so it can still rise\./);
  assert.match(html, /27 Nov to 3 Dec 2027, London time, including today so far/);
});

test('form and reason are reduced to fixed values inside the query, before grouping and the limit', () => {
  const sql = buildQueries(periodFor(30, NOW)).enquiries;
  assert.match(sql, /^SELECT properties\.interaction AS stage, if\(coalesce\(properties\.form, ''\) IN \('quote', 'quick', 'discount', 'contact', 'feedback', 'legacy_quote', ''\), coalesce\(properties\.form, ''\), 'other'\) AS form, /);
  // Start, send and receipt rows have a blank reason, so one row per form and stage.
  assert.match(sql, /if\(properties\.interaction IN \('form_started', 'form_attempted', 'form_receipt'\), '', if\(coalesce\(properties\.reason, ''\) IN \('required', 'format', 'constraint', 'receipt_unconfirmed', 'server_validation', 'route_changed', 'page_exit', ''\), coalesce\(properties\.reason, ''\), 'other'\)\) AS reason, count\(\) AS total/);
  assert.match(sql, /GROUP BY stage, form, reason ORDER BY total DESC LIMIT 301$/);
  assert.doesNotMatch(sql, /GROUP BY [^\n]*properties\./);
});

test('dashboard form and reason labels cover every value the site tracker can send', async () => {
  const { FORM_LABELS, REASON_LABELS } = await import('./analytics.mjs');
  const contract = await readFile(new URL('../../src/scripts/analytics-contract.js', import.meta.url), 'utf8');
  const allowed = key => contract.match(new RegExp(`\\n  ${key}: \\[([^\\]]+)\\]`))[1].match(/'([^']+)'/g).map(v => v.slice(1, -1));
  for (const form of allowed('form')) assert.ok(Object.hasOwn(FORM_LABELS, form), form);
  for (const reason of allowed('reason')) assert.ok(Object.hasOwn(REASON_LABELS, reason), reason);
});

test('genuine Other forms and reasons stay visible and outside headline enquiries', async () => {
  const html = await page({ ...ZERO, enquiries: [
    ['form_receipt', 'quote', '', 4], ['form_receipt', 'other', '', 7],
    ['form_validation', 'other', 'other', 3], ['form_abandoned', 'quote', 'other', 2],
  ] });
  assert.equal(tile(html), '4');
  const other = html.slice(html.indexOf('other-forms-title'));
  assert.match(other, /<th scope="row">Other<\/th><td class="n">0<\/td><td class="n">0<\/td><td class="n">7</);
  const stuck = html.slice(html.indexOf('failures-title'));
  assert.match(stuck, /Needed correcting<\/th><td>Other<\/td><td>Other<\/td><td class="n">3</);
  assert.match(stuck, /Left before sending<\/th><td>Quote form<\/td><td>Other<\/td><td class="n">2</);
});

test('quote type is described as viewed and action counts as recorded events', async () => {
  const html = await page({ ...ZERO, actions: [['quote_route_selected', 9], ['phone_click', 2]] });
  const actions = html.slice(html.indexOf('actions-title'), html.indexOf('failures-title'));
  assert.match(actions, /Viewed a quote type/);
  assert.doesNotMatch(html, /Chose a quote type/);
  assert.match(actions, /<th scope="col" class="n">Recorded events<\/th>/);
  assert.doesNotMatch(actions, />Times</);
});

test('comparison says Same only on equality and shows a direction for changes that round to 0%', async () => {
  const pick = html => [...html.matchAll(/<span class="change">([^<]*)</g)].map(m => m[1]).slice(0, 2);
  assert.deepEqual(pick(await page({ ...ZERO, summary: [[1001, 400, 1000, 400]] })), ['Up &lt;1% on 20 Nov to 26 Nov', 'Same as 20 Nov to 26 Nov']);
  assert.deepEqual(pick(await page({ ...ZERO, summary: [[999, 100, 1000, 103]] })), ['Down &lt;1% on 20 Nov to 26 Nov', 'Down 3% on 20 Nov to 26 Nov']);
});

test('link clicks, website acceptance, grouped send problems and a visible disclosure marker are labelled', async () => {
  const html = await page({ ...ZERO, summary: [[1, 1, 0, 0]], trend: [['2027-12-03', 1, 1]],
    actions: [['whatsapp_click', 4], ['google_review_started', 3], ['booking_fallback_clicked', 2], ['offer_clicked', 1]],
    enquiries: [['form_receipt', 'quote', '', 2], ['form_error', 'quote', 'receipt_unconfirmed', 1]] });
  for (const text of ['Clicked the WhatsApp link', 'Clicked the Google review link', 'Clicked the booking system link', 'Clicked the introductory offer link']) assert.match(html, new RegExp(text));
  assert.match(html, /Accepted by the website: 2</);
  assert.match(html, /Send or receipt problem<\/th><td>Quote form<\/td><td>Sent, but no confirmation came back/);
  assert.doesNotMatch(html, /Received by HQC|Could not send|Opened WhatsApp/);
  assert.match(html, /summary::before\{content:""/);
  assert.match(html, /details\[open\]>summary::before\{transform:rotate\(45deg\)\}/);
});

test('tracked links and partners list cleaned tags with their channel, escaped, and an empty state', async () => {
  const empty = await page(ZERO);
  assert.match(empty, /<h2 id="campaigns-title">Tracked links and partners<\/h2>\n<p>No tagged links used in this period\.<\/p>/);
  const html = await page({ ...ZERO, summary: [[9, 20, 0, 0]], campaigns: [
    ['google', 'organic', 'gbp_listing', 6, 14, 2],
    ['clapham-lettings', 'referral', 'partner-page', 3, 5, 1],
    ['newsletter', 'email', '', 1, 1, 0],
  ] });
  const section = html.slice(html.indexOf('campaigns-title'), html.indexOf('<section', html.indexOf('campaigns-title')));
  for (const col of ['Link or partner', 'Campaign', 'Visitors', 'Pages viewed', 'Enquiries sent']) assert.match(section, new RegExp(`<th scope="col"( class="n")?>${col}</th>`));
  assert.match(section, /Google Business Profile \(organic\)<small>Source: google<\/small>.*<td>gbp_listing<\/td><td class="n">6<\/td><td class="n">14<\/td><td class="n">2</s);
  assert.match(section, /clapham-lettings<small>Partner website \(referral\)<\/small>.*<td>partner-page<\/td><td class="n">3<\/td><td class="n">5<\/td><td class="n">1</s);
  assert.match(section, /newsletter<small>Medium: email<\/small>.*<td>–<\/td>/s);
  assert.match(section, /not confirmed bookings/);
});

test('campaign rows that are not clean slugs or repeat a tag set fail rather than render', async () => {
  const cookie = cookieFor();
  for (const campaigns of [
    [['<b>x</b>', '', '', 1, 1, 0]],
    [['someone@example.test', '', '', 1, 1, 0]],
    [['call-07123456789', '', '', 1, 1, 0]],
    [['020-7946-0999', '', '', 1, 1, 0]],
    [['google', 'tel_07824_390336', '', 1, 1, 0]],
    [['google', '', 'tel-020-8870-3925', 1, 1, 0]],
    [[' a ', '', '', 1, 1, 0]],
    [['a ', '', '', 1, 1, 0]],
    [['Google', '', '', 1, 1, 0]],
    [['google', '', '', -1, 1, 0]],
    [['google', '', '', 1, 1]],
    [['google', 'cpc', 'x', 1, 1, 0], ['google', 'cpc', 'x', 2, 2, 0]],
  ]) {
    const { response, html } = await request('/?range=7', { cookie, data: { ...ZERO, campaigns } });
    assert.equal(response.status, 502, JSON.stringify(campaigns));
    assert.match(html, /Figures could not load/);
  }
});

test('more than ten tracked links are cut to the top ten with a note', async () => {
  const campaigns = Array.from({ length: 11 }, (_, i) => [`partner-${String.fromCharCode(97 + i)}`, 'referral', '', 20 - i, 20 - i, 0]);
  const html = await page({ ...ZERO, campaigns });
  const section = html.slice(html.indexOf('campaigns-title'), html.indexOf('<section', html.indexOf('campaigns-title')));
  assert.equal((section.match(/<tr><th scope="row">/g) ?? []).length, 10);
  assert.doesNotMatch(section, /partner-k/);
  assert.match(section, /Top 10 shown/);
});

test('booking page views and Launch27 clicks are always shown, with where bookings are recorded and when tracking began', async () => {
  const zero = await page(ZERO);
  const section = zero.slice(zero.indexOf('booking-title'), zero.indexOf('trend-title'));
  assert.match(section, /Booking page views<\/dt><dd><span class="figure">0</);
  assert.match(section, /Launch27 booking link clicks<\/dt><dd><span class="figure">0<\/span><span class="change">Clicks on the external Launch27 booking link<\/span>/);
  assert.doesNotMatch(section, /new tab/);
  assert.match(section, /Completed bookings and payments are recorded separately in Launch27\./);
  assert.match(section, /Current website tracking started on 10 December 2026\. Earlier history is unavailable in this view, not zero\./);
  const html = await page({ ...ZERO, actions: [['booking_page_viewed', 12], ['booking_fallback_clicked', 4]] });
  const filled = html.slice(html.indexOf('booking-title'), html.indexOf('trend-title'));
  assert.match(filled, /Booking page views<\/dt><dd><span class="figure">12</);
  assert.match(filled, /Launch27 booking link clicks<\/dt><dd><span class="figure">4</);
});

test('distinct tag sets that share a source and campaign stay distinguishable by medium', async () => {
  const html = await page({ ...ZERO, campaigns: [
    ['clapham-lettings', 'referral', 'spring', 4, 4, 0], ['clapham-lettings', 'partner', 'spring', 3, 3, 0],
    ['google', 'organic', 'gbp', 2, 2, 0], ['google', '', 'gbp', 1, 1, 0],
  ] });
  const section = html.slice(html.indexOf('campaigns-title'), html.indexOf('<section', html.indexOf('campaigns-title')));
  const labels = [...section.matchAll(/<tr><th scope="row">([^<]*)(?:<small>([^<]*)<\/small>)?<span class="mini"[\s\S]*?<\/th><td>([^<]*)<\/td>/g)].map(m => `${m[1]} | ${m[2] ?? ''} | ${m[3]}`);
  assert.deepEqual(labels, [
    'clapham-lettings | Partner website (referral) | spring', 'clapham-lettings | Partner website (partner) | spring',
    'Google Business Profile (organic) | Source: google | gbp', 'Google Business Profile | Source: google | gbp',
  ]);
  assert.equal(new Set(labels).size, labels.length);
});

// Coverage: tracking began on 10 December 2026 (London). Pages rendered at a given instant.
const pageAt = async (instant, data, range) => {
  const now = Date.parse(instant);
  return (await request(`/?range=${range}`, { cookie: session({ now }), now, data })).html;
};
const dailyRows = html => [...html.matchAll(/<tr><th scope="row">([^<]+)(?:<small>([^<]+)<\/small>)?<\/th><td class="n">([^<]+)<\/td><td class="n">([^<]+)<\/td><\/tr>/g)]
  .map(m => [m[1], m[2] ?? '', m[3], m[4]].filter(Boolean).join(' '));
const changes = html => [...html.matchAll(/<span class="change">([^<]*)</g)].map(m => m[1]);
const ACTIVE = { ...ZERO, summary: [[5, 9, 0, 0]], trend: [['2026-12-10', 1, 2], ['2026-12-17', 4, 7]] };

test('on 17 December 2026 the 7-day view has seven tracked days, real zeros and no comparison', async () => {
  const html = await pageAt('2026-12-17T15:00:00Z', { ...ACTIVE, summary: [[4, 7, 1, 2]], trend: [['2026-12-17', 4, 7]] }, 7);
  assert.deepEqual(dailyRows(html), ['11 Dec 0 0', '12 Dec 0 0', '13 Dec 0 0', '14 Dec 0 0', '15 Dec 0 0', '16 Dec 0 0', '17 Dec 4 7']);
  assert.doesNotMatch(html, /Unavailable|\(partial\)/);
  // The earlier week (4 to 10 Dec) was not fully tracked, so no comparison is shown.
  assert.deepEqual(changes(html), ['Quote, quick enquiry and offer forms the website accepted', 'Clicks on the external Launch27 booking link']);
  assert.doesNotMatch(html, /None from|% on|Same as|which is complete/);
  assert.match(html, /No comparison with 4 Dec to 10 Dec: current tracking started on 10 Dec 2026\. Comparison available once a full prior period is tracked from 10 Dec 2026\./);
  assert.doesNotMatch(html, /These figures cover/);
  assert.equal((html.match(/<rect /g) ?? []).length, 1);
});

test('on 17 December 2026 the 30-day view marks days before 10 Dec unavailable and 10 Dec partial', async () => {
  const html = await pageAt('2026-12-17T15:00:00Z', ACTIVE, 30);
  const rows = dailyRows(html);
  assert.equal(rows.length, 30);
  assert.deepEqual(rows.slice(0, 2), ['18 Nov Unavailable — —', '19 Nov Unavailable — —']);
  assert.equal(rows.slice(0, 22).every(row => / Unavailable — —$/.test(row)), true);
  assert.equal(rows[21], '9 Dec Unavailable — —');
  assert.deepEqual(rows.slice(22), ['10 Dec (partial) 1 2', '11 Dec 0 0', '12 Dec 0 0', '13 Dec 0 0', '14 Dec 0 0', '15 Dec 0 0', '16 Dec 0 0', '17 Dec 4 7']);
  assert.doesNotMatch(html, /18 Nov<\/th><td class="n">0/);
  assert.doesNotMatch(html, /None from|% on|Same as|which is complete/);
  assert.match(html, /No comparison with 19 Oct to 17 Nov: current tracking started on 10 Dec 2026\. Comparison available once a full prior period is tracked from 10 Dec 2026\./);
  assert.match(html, /These figures cover 10 Dec 2026 \(partial\) to today only\. Earlier days are unavailable, not zero\./);
  assert.match(html, /Days before then are marked unavailable and have no bar because no figures exist here, not because there were no visits\./);
  assert.equal((html.match(/<rect /g) ?? []).length, 2);
  assert.match(html, /The busiest day was 17 Dec with 7\./);
});

test('on 17 December 2026 the 90-day view is unavailable for the 82 days before 10 Dec and never compares', async () => {
  const html = await pageAt('2026-12-17T15:00:00Z', ACTIVE, 90);
  const rows = dailyRows(html);
  assert.equal(rows.length, 90);
  assert.match(rows[0], /^19 Sept? Unavailable — —$/);
  assert.equal(rows.filter(row => / Unavailable — —$/.test(row)).length, 82);
  assert.equal(rows[82], '10 Dec (partial) 1 2');
  assert.equal(rows.filter(row => / 0 0$/.test(row)).length, 6);
  assert.doesNotMatch(html, /None from|% on|Same as|which is complete/);
  assert.match(html, /No comparison with 21 Jun to 18 Sept?: current tracking started on 10 Dec 2026\./);
});

test('a window with no tracked visits before 10 Dec says so without implying a measured zero', async () => {
  const html = await pageAt('2026-12-17T15:00:00Z', ZERO, 30);
  assert.match(html, /<p class="note" id="trend-desc">No pages were viewed on the tracked days in this period\.<\/p>/);
});

test('comparisons return once the earlier period starts after the partial first day', async () => {
  const data = { ...ZERO, summary: [[6, 12, 3, 6]] };
  // 18 Dec: the earlier week is 5 to 11 Dec, which includes the partial 10 Dec, so still no comparison.
  assert.doesNotMatch(await pageAt('2026-12-18T12:00:00Z', data, 7), /% on/);
  // 25 Dec: the earlier week is 12 to 18 Dec, fully tracked.
  const html = await pageAt('2026-12-25T12:00:00Z', data, 7);
  assert.deepEqual(changes(html).slice(0, 2), ['Up 100% on 12 Dec to 18 Dec', 'Up 100% on 12 Dec to 18 Dec']);
  assert.match(html, /Compared with 12 Dec to 18 Dec, which is complete\./);
  assert.doesNotMatch(html, /Unavailable|\(partial\)|No comparison/);
});

test('the daily chart explains missing days before tracking began only when the period reaches back that far', async () => {
  const before = await pageAt('2026-12-17T15:00:00Z', ZERO, 30);
  assert.match(before, /Days before then are marked unavailable and have no bar because no figures exist here, not because there were no visits\./);
  const after = await pageAt('2027-01-20T12:00:00Z', ZERO, 7);
  assert.doesNotMatch(after, /Days before then|Unavailable/);
});
