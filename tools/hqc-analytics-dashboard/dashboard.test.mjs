import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handle } from './worker.mjs';
import { resetJwksCache } from './auth.mjs';
import { addDays, buildQueries, clearCache, periodFor, QUERY_URL, safePath, STALE_MS } from './analytics.mjs';
import { escapeHtml } from './page.mjs';

const TEAM = 'hqc-test.cloudflareaccess.com';
const AUD = 'a'.repeat(64);
const NOW = Date.parse('2026-12-03T12:00:00Z');
const env = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ALLOWED_EMAILS: 'pedro@example.test, Owner@Example.test', POSTHOG_QUERY_TOKEN: 'phx_secret_token' };

const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const keys = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
const otherKeys = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
const publicJwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'kid-1' };
const b64 = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

async function token(claims = {}, { kid = 'kid-1', alg = 'RS256', key = keys.privateKey } = {}) {
  const head = b64({ alg, kid, typ: 'JWT' });
  const body = b64({ iss: `https://${TEAM}`, aud: [AUD], email: 'pedro@example.test', exp: NOW / 1000 + 600, iat: NOW / 1000 - 10, nbf: NOW / 1000 - 10, type: 'app', ...claims });
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${Buffer.from(signature).toString('base64url')}`;
}

const ZERO = { summary: [[0, 0, 0, 0]], trend: [], paths: [], sources: [], enquiries: [], actions: [] };

function provider({ data = ZERO, status = 200, certs = 200, throws = false, shape } = {}) {
  const calls = { certs: 0, queries: [] };
  const fetchImpl = async (url, init = {}) => {
    if (url === `https://${TEAM}/cdn-cgi/access/certs`) {
      calls.certs++;
      return new Response(JSON.stringify({ keys: [publicJwk] }), { status: certs });
    }
    assert.equal(url, QUERY_URL);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.authorization, 'Bearer phx_secret_token');
    const sql = JSON.parse(init.body).query.query;
    calls.queries.push(sql);
    if (throws) throw new Error('network down phx_secret_token');
    const name = sql.includes('previous_visitors') ? 'summary' : sql.includes('AS day') ? 'trend' : sql.includes('AS path') ? 'paths'
      : sql.includes('AS source') ? 'sources' : sql.includes('AS stage') ? 'enquiries' : 'actions';
    return new Response(shape ?? JSON.stringify({ results: data[name] ?? [], columns: [] }), { status });
  };
  return { fetchImpl, calls };
}

async function request(path = '/', { jwt, method = 'GET', env: override = env, ...opts } = {}) {
  resetJwksCache();
  clearCache();
  const p = provider(opts);
  const headers = jwt ? { 'cf-access-jwt-assertion': jwt } : {};
  const response = await handle(new Request(`https://dash.example.test${path}`, { method, headers }), override, { fetchImpl: p.fetchImpl, now: NOW });
  return { response, html: method === 'HEAD' ? '' : await response.text(), calls: p.calls };
}

test('valid Access token for an allowlisted email shows the dashboard', async () => {
  const { response, html, calls } = await request('/', { jwt: await token({ email: 'OWNER@example.test' }) });
  assert.equal(response.status, 200);
  assert.match(html, /Website activity/);
  assert.match(html, /Signed in as owner@example.test/);
  assert.equal(calls.queries.length, 6);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.doesNotMatch(html, /<script|phx_|posthog\.com/i);
});

test('missing, malformed, forged, expired and wrong-claim tokens are refused before any data query', async () => {
  const cases = [
    undefined,
    'not-a-jwt',
    'a.b.c',
    await token({}, { key: otherKeys.privateKey }),
    await token({}, { alg: 'HS256' }),
    await token({}, { kid: 'unknown' }),
    await token({ exp: NOW / 1000 - 1 }),
    await token({ nbf: NOW / 1000 + 3600 }),
    await token({ iss: 'https://other.cloudflareaccess.com' }),
    await token({ aud: ['b'.repeat(64)] }),
    await token({ email: 'stranger@example.test' }),
    await token({ email: undefined }),
    await token({ type: 'org' }),
    (await token()).replace(/\.[^.]+$/, '.AAAA'),
  ];
  for (const jwt of cases) {
    const { response, html, calls } = await request('/?range=7', { jwt });
    assert.equal(response.status, 403, `expected 403 for ${String(jwt).slice(0, 20)}`);
    assert.equal(calls.queries.length, 0);
    assert.doesNotMatch(html, /Visitors|Signed in/);
  }
});

test('tampered payload with a valid signature from another token is refused', async () => {
  const good = (await token()).split('.');
  const forged = [good[0], b64({ iss: `https://${TEAM}`, aud: [AUD], email: 'stranger@example.test', exp: NOW / 1000 + 600 }), good[2]].join('.');
  const { response } = await request('/', { jwt: forged });
  assert.equal(response.status, 403);
});

test('missing or invalid Access configuration fails closed', async () => {
  const jwt = await token();
  for (const override of [{}, { ...env, ACCESS_AUD: 'short' }, { ...env, ACCESS_TEAM_DOMAIN: 'evil.example.com' }, { ...env, ALLOWED_EMAILS: '' }, { ...env, ALLOWED_EMAILS: 'not-an-email' }]) {
    const { response, calls } = await request('/', { jwt, env: override });
    assert.equal(response.status, 503);
    assert.equal(calls.queries.length, 0);
  }
});

test('unavailable signing keys fail closed', async () => {
  const { response, calls } = await request('/', { jwt: await token(), certs: 500 });
  assert.equal(response.status, 503);
  assert.equal(calls.queries.length, 0);
});

test('unauthenticated callers cannot discover other paths or methods', async () => {
  for (const [path, method] of [['/admin', 'GET'], ['/', 'POST'], ['/api', 'GET']]) {
    const { response } = await request(path, { method });
    assert.equal(response.status, 403);
  }
  const jwt = await token();
  assert.equal((await request('/api', { jwt })).response.status, 404);
  assert.equal((await request('/', { jwt, method: 'POST' })).response.status, 405);
});

test('range accepts only 7, 30 and 90 days and everything else uses 30', async () => {
  const jwt = await token();
  for (const [query, days] of [['7', 7], ['30', 30], ['90', 90], ['365', 30], ['1;DROP', 30], ['', 30]]) {
    const { html, calls } = await request(`/?range=${encodeURIComponent(query)}`, { jwt });
    assert.ok(calls.queries.every(sql => sql.includes(`INTERVAL ${days * 2 + 2} DAY`) && !sql.includes('DROP')));
    assert.match(html, new RegExp(`<option value="${days}" selected>`));
  }
  assert.throws(() => periodFor(365, NOW));
  assert.throws(() => buildQueries({ ...periodFor(7, NOW), start: "2026-01-01'); DROP" }));
});

test('queries are aggregate, HQC production only and never select identifiers', () => {
  for (const sql of Object.values(buildQueries(periodFor(30, NOW)))) {
    assert.match(sql, /site_environment = 'production'/);
    assert.match(sql, /GROUP BY|uniqIf/);
    assert.match(sql, /LIMIT \d+|uniqIf/);
    assert.doesNotMatch(sql.replace(/uniq(If)?\(distinct_id/g, ''), /distinct_id|person|\$ip|email|\$current_url|\$referrer|utm_/);
  }
});

test('provider errors and network failures show an error state without provider details', async () => {
  const jwt = await token();
  for (const opts of [{ status: 500 }, { status: 401 }, { throws: true }, { shape: '{"results":"nope"}' }, { shape: 'not json' }]) {
    const { response, html } = await request('/', { jwt, ...opts });
    assert.equal(response.status, 502);
    assert.match(html, /Figures could not load/);
    assert.match(html, /role="alert"/);
    assert.doesNotMatch(html, /phx_|network down|500|401/);
  }
});

test('missing query token shows a not-connected state', async () => {
  const { response, html, calls } = await request('/', { jwt: await token(), env: { ...env, POSTHOG_QUERY_TOKEN: '' } });
  assert.equal(response.status, 503);
  assert.match(html, /Not connected yet/);
  assert.equal(calls.queries.length, 0);
});

test('zero data shows clear empty states', async () => {
  const { response, html } = await request('/', { jwt: await token() });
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
    trend: [['2026-12-02', 10, 30], ['2026-12-03', 12, 40]],
    paths: [['<script>alert(1)</script>', 500, 1], ...many.slice(0, 10)],
    sources: [['google', 60, 200], ['unattributed', 40, 150], ['"><img src=x>', 5, 5]],
    enquiries: [['form_started', 'quote', '', 20], ['form_attempted', 'quote', '', 12], ['form_receipt', 'quote', '', 10],
      ['form_validation', 'quote', 'required', 4], ['form_error', 'contact', 'server_validation', 1], ['form_error', 'x<y>', 'y', 999]],
    actions: [['phone_click', 7], ['booking_page_viewed', 3]],
  };
  const { html } = await request('/?range=7', { jwt: await token(), data });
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
  assert.match(html, /27 Nov to 3 Dec 2026, London time/);
  assert.match(html, /<h2 id="sources-title">Where visitors came from<\/h2>/);
  assert.match(html, /<th scope="col" class="n">Visitors<\/th>/);
  assert.equal((html.match(/<rect /g) ?? []).length, 2);
});

test('escapeHtml covers every HTML-significant character', () => {
  assert.equal(escapeHtml(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('page meets small-screen and accessibility layout rules', async () => {
  const { html } = await request('/', { jwt: await token(), data: { ...ZERO, summary: [[1, 1, 0, 0]], trend: [['2026-12-03', 1, 1]] } });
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

const jwtFor = () => token();
const page = async (data, path = '/?range=7') => (await request(path, { jwt: await jwtFor(), data })).html;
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
  // 25 Oct 2026 is the 25-hour day. Seven days to 31 Oct must be seven distinct dates, gaps filled with zero.
  const now = Date.parse('2026-10-31T23:30:00Z');
  clearCache(); resetJwksCache();
  const p = provider({ data: { ...ZERO, summary: [[2, 3, 0, 0]], trend: [['2026-10-25', 1, 2], ['2026-10-31', 1, 1]] } });
  const response = await handle(new Request('https://dash.example.test/?range=7', { headers: { 'cf-access-jwt-assertion': await token({ exp: now / 1000 + 600, iat: now / 1000 - 10, nbf: now / 1000 - 10 }) } }), env, { fetchImpl: p.fetchImpl, now });
  const html = await response.text();
  const days = [...html.matchAll(/<tr><th scope="row">(\d+ \w+)<\/th><td class="n">(\d+)<\/td><td class="n">(\d+)</g)].map(m => m.slice(1).join(' '));
  assert.deepEqual(days, ['25 Oct 1 2', '26 Oct 0 0', '27 Oct 0 0', '28 Oct 0 0', '29 Oct 0 0', '30 Oct 0 0', '31 Oct 1 1']);
  assert.match(html, /None from 18 Oct to 24 Oct/);
  assert.match(html, /25 Oct to 31 Oct 2026, London time/);
});

test('wrong provider row shapes fail as unavailable instead of rendering zeros', async () => {
  const jwt = await jwtFor();
  for (const data of [
    { ...ZERO, summary: [] },
    { ...ZERO, summary: [[1, 2, 3]] },
    { ...ZERO, summary: [['1', 2, 3, 4]] },
    { ...ZERO, summary: [[1, 2, 3, 4]], trend: [['2026-12-03', null, 1]] },
    { ...ZERO, trend: [['2026-11-01', 1, 1]] },
    { ...ZERO, trend: [['3 Dec', 1, 1]] },
    { ...ZERO, paths: [['/', -1, 1]] },
    { ...ZERO, sources: [['google', 1.5, 1]] },
    { ...ZERO, enquiries: [['form_receipt', 'quote', '', 1, 'extra']] },
    { ...ZERO, enquiries: [['form_bogus', 'quote', '', 1]] },
    { ...ZERO, actions: [['<b>x</b>', 2]] },
    { ...ZERO, actions: [{ action: 'phone_click', total: 1 }] },
  ]) {
    const { response, html } = await request('/?range=7', { jwt, data });
    assert.equal(response.status, 502, JSON.stringify(data));
    assert.match(html, /Figures could not load/);
    assert.doesNotMatch(html, /At a glance|No activity yet/);
  }
});

test('a provider failure after a good load shows labelled stale figures, then unavailable after a day', async () => {
  clearCache(); resetJwksCache();
  const good = provider({ data: { ...ZERO, summary: [[4, 9, 0, 0]] } });
  const bad = provider({ status: 500 });
  const call = async (fetchImpl, now) => {
    const jwt = await token({ exp: now / 1000 + 600, iat: now / 1000 - 10, nbf: now / 1000 - 10 });
    resetJwksCache();
    const response = await handle(new Request('https://dash.example.test/?range=30', { headers: { 'cf-access-jwt-assertion': jwt } }), env, { fetchImpl, now });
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
  for (const title of ['At a glance', 'Enquiry journey', 'Visits over time', 'Where visitors came from', 'Most viewed pages', 'Calls, clicks and booking interest', 'Where enquiries got stuck']) {
    assert.match(html, new RegExp(`<h2 id="[a-z-]+">${title}</h2>`));
  }
  const sections = html.match(/<section aria-labelledby="([a-z-]+)"/g).map(m => m.match(/"(.+)"/)[1]);
  for (const id of sections) assert.match(html, new RegExp(`<h2 id="${id}">`));
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const status of [403, 503]) {
    const message = (await request('/', { env: status === 503 ? {} : env, jwt: status === 503 ? await jwtFor() : undefined })).html;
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
  assert.match(sql.sources, /^SELECT if\(coalesce\(properties\.acquisition_source, ''\) IN \('google', 'bing', 'facebook', 'instagram', 'linkedin', 'unattributed'\), coalesce\(properties\.acquisition_source, ''\), 'other'\) AS source, uniq\(distinct_id\) AS visitors/);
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
  const jwt = await jwtFor();
  for (const data of [
    { ...ZERO, paths: [['/admin/', 2, 1], ['/private/', 1, 1]] },
    { ...ZERO, paths: [['/contact/', 2, 1], ['/Contact', 1, 1]] },
    { ...ZERO, sources: [['tiktok', 1, 1], ['<x>', 1, 1]] },
    { ...ZERO, sources: [['google', 3, 3], ['google', 1, 1]] },
  ]) {
    const { response, html } = await request('/?range=7', { jwt, data });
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
  assert.match(html, /27 Nov to 3 Dec 2026, London time, including today so far/);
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
  const html = await page({ ...ZERO, summary: [[1, 1, 0, 0]], trend: [['2026-12-03', 1, 1]],
    actions: [['whatsapp_click', 4], ['google_review_started', 3], ['booking_fallback_clicked', 2], ['offer_clicked', 1]],
    enquiries: [['form_receipt', 'quote', '', 2], ['form_error', 'quote', 'receipt_unconfirmed', 1]] });
  for (const text of ['Clicked the WhatsApp link', 'Clicked the Google review link', 'Clicked the booking system link', 'Clicked the introductory offer link']) assert.match(html, new RegExp(text));
  assert.match(html, /Accepted by the website: 2</);
  assert.match(html, /Send or receipt problem<\/th><td>Quote form<\/td><td>Sent, but no confirmation came back/);
  assert.doesNotMatch(html, /Received by HQC|Could not send|Opened WhatsApp/);
  assert.match(html, /summary::before\{content:""/);
  assert.match(html, /details\[open\]>summary::before\{transform:rotate\(45deg\)\}/);
});
