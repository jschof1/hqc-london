// Aggregate-only PostHog queries for High Quality Clean (EU project 381052).
// The only interpolated values are a day count from a fixed set, London
// calendar dates computed here, and fixed lists (the site's page allowlist and
// known source names). Results are grouped categories and counts; no row
// identifies a visitor.
import sitePaths from '../../src/data/analytics-paths.json' with { type: 'json' };
import { channelOf, cleanTag } from '../../src/lib/attribution.js';

export const PROJECT_ID = 381052;
export const QUERY_URL = `https://eu.posthog.com/api/projects/${PROJECT_ID}/query/`;
export const RANGES = new Map([['7', 7], ['30', 30], ['90', 90]]);
export const DEFAULT_RANGE = 30;
export const TOP_LIMIT = 10;
const STAGE_LIMIT = 300;
const ACTION_LIMIT = 30;
const CACHE_MS = 2 * 60 * 1000;
export const STALE_MS = 24 * 60 * 60 * 1000;
const TIME_ZONE = 'Europe/London';
const LOCAL_DAY = `toDate(toTimeZone(timestamp, '${TIME_ZONE}'))`;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseRange(url) {
  const value = new URL(url).searchParams.get('range');
  return RANGES.get(value ?? '') ?? DEFAULT_RANGE;
}

// The site's canonical path allowlist (shared with the browser tracker). The
// entries are interpolated into HogQL, so each must be a plain lowercase path.
const SAFE_LITERAL = /^\/(?:[a-z0-9-]+\/)*$/;
if (!sitePaths.length || !sitePaths.every(path => typeof path === 'string' && SAFE_LITERAL.test(path))) {
  throw new Error('Unsafe analytics path allowlist');
}
const KNOWN_PATHS = new Set(sitePaths);
export function safePath(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/other/';
  const clean = value.toLowerCase().replace(/\/+$/, '') + '/';
  return KNOWN_PATHS.has(clean) ? clean : '/other/';
}

// Only these site-established enquiry forms count towards headline enquiries.
export const HEADLINE_FORMS = ['quote', 'quick', 'discount'];
const STAGES = ['form_started', 'form_attempted', 'form_receipt'];
const FAILURES = ['form_validation', 'form_error', 'form_abandoned'];
const NAMED_ACTIONS = ['phone_click', 'whatsapp_click', 'request_quote', 'primary_cta', 'secondary_cta', 'find_my_service', 'google_review_started'];
const INTERACTION_ACTIONS = ['booking_page_viewed', 'booking_fallback_clicked', 'quote_route_selected', 'offer_clicked'];
const list = values => values.map(value => `'${value}'`).join(', ');
// London calendar date of the first production event of the current website
// tracking (project 381052). Earlier days have no figures here (unavailable,
// not zero) and this first day is partial.
export const TRACKING_START_DATE = '2026-12-10';

// London calendar dates, stepped on the calendar rather than in 24-hour
// instants, so DST changes never shift or merge a day.
export function londonDate(ms) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function periodFor(days, now = Date.now()) {
  if (![...RANGES.values()].includes(days)) throw new Error('Unsupported range');
  const end = londonDate(now);
  const start = addDays(end, -(days - 1));
  return { days, start, end, priorStart: addDays(start, -days), priorEnd: addDays(start, -1) };
}

export function buildQueries(period) {
  const { days, start, end, priorStart } = period;
  if (![...RANGES.values()].includes(days) || ![start, end, priorStart].every(d => ISO_DATE.test(d))) throw new Error('Unsupported range');
  // Coarse UTC bound keeps the scan small; the London calendar bounds decide.
  const scan = `timestamp >= now() - INTERVAL ${days * 2 + 2} DAY`;
  const current = `${LOCAL_DAY} >= toDate('${start}') AND ${LOCAL_DAY} <= toDate('${end}')`;
  const both = `${LOCAL_DAY} >= toDate('${priorStart}') AND ${LOCAL_DAY} <= toDate('${end}')`;
  const production = `properties.site_environment = 'production'`;
  const views = `event = '$pageview' AND ${production}`;
  return {
    summary: `SELECT
  uniqIf(distinct_id, ${LOCAL_DAY} >= toDate('${start}')) AS visitors,
  countIf(${LOCAL_DAY} >= toDate('${start}')) AS views,
  uniqIf(distinct_id, ${LOCAL_DAY} < toDate('${start}')) AS previous_visitors,
  countIf(${LOCAL_DAY} < toDate('${start}')) AS previous_views
FROM events
WHERE ${views} AND ${scan} AND ${both}`,
    trend: `SELECT toString(${LOCAL_DAY}) AS day, uniq(distinct_id) AS visitors, count() AS views
FROM events
WHERE ${views} AND ${scan} AND ${current}
GROUP BY day ORDER BY day LIMIT ${days + 2}`,
    // Paths and sources are reduced to their displayed bucket before counting,
    // so each visitor counts once per row and variants cannot crowd the list.
    paths: `SELECT ${PATH_BUCKET} AS path, count() AS views, uniq(distinct_id) AS visitors
FROM events
WHERE ${views} AND ${scan} AND ${current}
GROUP BY path ORDER BY views DESC, path LIMIT ${TOP_LIMIT + 1}`,
    sources: `SELECT ${SOURCE_BUCKET} AS source, uniq(distinct_id) AS visitors, count() AS views
FROM events
WHERE ${views} AND ${scan} AND ${current}
GROUP BY source ORDER BY visitors DESC, source LIMIT ${TOP_LIMIT + 1}`,
    // Forms and reasons are reduced to their fixed displayed values before
    // grouping and the limit, so unexpected values share one Other row and can
    // never crowd out the headline forms. Start, send and receipt rows carry no
    // reason, so each form has exactly one row per stage.
    enquiries: `SELECT properties.interaction AS stage, ${FORM_BUCKET} AS form, if(properties.interaction IN (${list(STAGES)}), '', ${REASON_BUCKET}) AS reason, count() AS total
FROM events
WHERE event = 'hqc_interaction' AND ${production} AND ${scan} AND ${current}
  AND properties.interaction IN (${list([...STAGES, ...FAILURES])})
GROUP BY stage, form, reason ORDER BY total DESC LIMIT ${STAGE_LIMIT + 1}`,
    actions: `SELECT if(event = 'hqc_interaction', properties.interaction, event) AS action, count() AS total
FROM events
WHERE ${production} AND ${scan} AND ${current}
  AND (event IN (${list(NAMED_ACTIONS)}) OR (event = 'hqc_interaction' AND properties.interaction IN (${list(INTERACTION_ACTIONS)})))
GROUP BY action ORDER BY total DESC LIMIT ${ACTION_LIMIT + 1}`,
    // Tracked links: the site sends only cleaned campaign slugs; anything else
    // is blanked here before grouping, so a crafted value can never be shown.
    campaigns: `SELECT ${TAG.utm_source} AS tag_source, ${TAG.utm_medium} AS tag_medium, ${TAG.utm_campaign} AS tag_campaign,
  uniqIf(distinct_id, event = '$pageview') AS visitors,
  countIf(event = '$pageview') AS views,
  countIf(event = 'hqc_interaction' AND properties.interaction = 'form_receipt' AND properties.form IN (${list(HEADLINE_FORMS)})) AS enquiries
FROM events
WHERE ${production} AND ${scan} AND ${current}
  AND (event = '$pageview' OR (event = 'hqc_interaction' AND properties.interaction = 'form_receipt'))
  AND concat(${TAG.utm_source}, ${TAG.utm_medium}, ${TAG.utm_campaign}) != ''
GROUP BY tag_source, tag_medium, tag_campaign
ORDER BY visitors DESC, enquiries DESC, tag_source, tag_medium, tag_campaign LIMIT ${TOP_LIMIT + 1}`,
  };
}

export const SOURCE_LABELS = {
  google: 'Google', bing: 'Bing', facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn',
  gbp: 'Google Business Profile', partner: 'Partner websites',
  unattributed: 'Direct or unknown',
};
// HogQL mirrors of safePath and known(SOURCE_LABELS, ...). Every value they
// produce is already canonical, so the JavaScript pass is a second guard.
const RAW_PATH = `coalesce(properties.$pathname, '')`;
const CANONICAL_PATH = `concat(replaceRegexpAll(lower(${RAW_PATH}), '/+$', ''), '/')`;
const PATH_BUCKET = `if(${RAW_PATH} LIKE '/%' AND ${CANONICAL_PATH} IN (${list(sitePaths)}), ${CANONICAL_PATH}, '/other/')`;
const RAW_SOURCE = `coalesce(properties.acquisition_source, '')`;
// HogQL mirror of cleanTag (src/lib/attribution.js): a slug with no run of
// six digits, even split by hyphens or underscores (a phone number), or ''.
const tagBucket = key => {
  const raw = `coalesce(properties.${key}, '')`;
  return `if(match(${raw}, '^[a-z0-9][a-z0-9_-]{0,47}$') AND NOT match(${raw}, '([0-9][-_]*){6}'), ${raw}, '')`;
};
const TAG = { utm_source: tagBucket('utm_source'), utm_medium: tagBucket('utm_medium'), utm_campaign: tagBucket('utm_campaign') };
const SOURCE_BUCKET = `if(${RAW_SOURCE} IN (${list(Object.keys(SOURCE_LABELS))}), ${RAW_SOURCE}, 'other')`;
// Form and reason keys mirror the site tracker's allowlist
// (src/scripts/analytics-contract.js); '' means the property was not sent.
export const FORM_LABELS = {
  quote: 'Quote form', quick: 'Quick enquiry', discount: 'Introductory offer form', contact: 'Contact form',
  feedback: 'Feedback form', legacy_quote: 'Older quote form', '': 'Not recorded',
};
export const FAILURE_LABELS = {
  form_validation: 'Needed correcting', form_error: 'Send or receipt problem', form_abandoned: 'Left before sending',
};
export const REASON_LABELS = {
  required: 'A required answer was missing', format: 'An answer was in the wrong format',
  constraint: 'An answer was outside the allowed range', receipt_unconfirmed: 'Sent, but no confirmation came back',
  server_validation: 'The server rejected an answer', route_changed: 'Changed the type of enquiry',
  page_exit: 'Left the page', '': 'No reason recorded',
};
const bucket = (raw, labels) => `if(${raw} IN (${list(Object.keys(labels))}), ${raw}, 'other')`;
const FORM_BUCKET = bucket(`coalesce(properties.form, '')`, FORM_LABELS);
const REASON_BUCKET = bucket(`coalesce(properties.reason, '')`, REASON_LABELS);
export const ACTION_LABELS = {
  phone_click: 'Tapped to call', whatsapp_click: 'Clicked the WhatsApp link', request_quote: 'Clicked “Request a quote”',
  primary_cta: 'Clicked a main call to action', secondary_cta: 'Clicked a secondary call to action', find_my_service: 'Used “Find my service”',
  google_review_started: 'Clicked the Google review link', booking_page_viewed: 'Viewed the booking page',
  booking_fallback_clicked: 'Clicked the booking system link', quote_route_selected: 'Viewed a quote type',
  offer_clicked: 'Clicked the introductory offer link',
};

// Provider rows must match the query's columns exactly. Anything else is a
// provider fault and must never be rendered as zero activity.
const isCount = value => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isText = value => value === null || typeof value === 'string';
const oneOf = values => value => values.includes(value);
const isTag = value => value === null || (typeof value === 'string' && (value === '' || cleanTag(value) === value));
const COLUMNS = {
  summary: [isCount, isCount, isCount, isCount],
  trend: [value => typeof value === 'string' && ISO_DATE.test(value), isCount, isCount],
  paths: [isText, isCount, isCount],
  sources: [isText, isCount, isCount],
  enquiries: [oneOf([...STAGES, ...FAILURES]), isText, isText, isCount],
  actions: [oneOf([...NAMED_ACTIONS, ...INTERACTION_ACTIONS]), isCount],
  campaigns: [isTag, isTag, isTag, isCount, isCount, isCount],
};
export function validateResults(raw, period) {
  for (const [name, checks] of Object.entries(COLUMNS)) {
    const rows = raw?.[name];
    if (!Array.isArray(rows)) throw new Error(`Missing ${name}`);
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== checks.length || !checks.every((check, i) => check(row[i]))) {
        throw new Error(`Unexpected ${name} row`);
      }
    }
  }
  if (raw.summary.length !== 1) throw new Error('Unexpected summary rows');
  if (raw.trend.some(([day]) => day < period.start || day > period.end)) throw new Error('Trend day outside period');
}

const known = (labels, value) => (typeof value === 'string' && Object.hasOwn(labels, value) ? value : 'other');

// Counts of distinct visitors cannot be added across rows, so two provider rows
// landing in one displayed bucket are a fault, never a combined figure.
function unique(rows, keyOf, name) {
  const seen = new Set();
  for (const row of rows) {
    const key = keyOf(row);
    if (seen.has(key)) throw new Error(`Duplicate ${name} bucket`);
    seen.add(key);
  }
  return rows;
}

function merge(rows, keyOf, fields) {
  const merged = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    const entry = merged.get(key) ?? { key, ...Object.fromEntries(fields.map(f => [f, 0])) };
    for (const field of fields) entry[field] += row[field];
    merged.set(key, entry);
  }
  return [...merged.values()];
}

export function shapeModel(period, raw) {
  validateResults(raw, period);
  const { days } = period;
  const [[visitors, views, previousVisitors, previousViews]] = raw.summary;
  const summary = { visitors, views, previousVisitors, previousViews };

  // A tracked day with no row is a measured zero; a day before tracking began
  // is unavailable and carries no figures at all.
  const byDay = new Map(raw.trend.map(([day, v, pv]) => [day, { visitors: v, views: pv }]));
  const trend = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(period.start, i);
    const available = day >= TRACKING_START_DATE;
    trend.push({ day, available, partial: day === TRACKING_START_DATE,
      ...(available ? byDay.get(day) ?? { visitors: 0, views: 0 } : { visitors: null, views: null }) });
  }
  // Previous-period comparisons need a fully tracked earlier period: one that
  // starts after the partial first day. Until then none is shown.
  const coverage = { complete: period.start > TRACKING_START_DATE, comparable: period.priorStart > TRACKING_START_DATE };

  const paths = unique(raw.paths.map(([path, v, u]) => ({ path: safePath(path), views: v, visitors: u })), r => r.path, 'path')
    .slice(0, TOP_LIMIT).sort((a, b) => b.views - a.views);

  const sources = unique(raw.sources.map(([source, v, u]) => ({ source: known(SOURCE_LABELS, source), visitors: v, views: u })), r => r.source, 'source')
    .slice(0, TOP_LIMIT).sort((a, b) => b.visitors - a.visitors);

  const journey = Object.fromEntries(STAGES.map(stage => [stage, 0]));
  const blankForm = form => ({ form, form_started: 0, form_attempted: 0, form_receipt: 0 });
  const headlineForms = new Map(HEADLINE_FORMS.map(form => [form, blankForm(form)]));
  const otherForms = new Map();
  const failures = new Map();
  for (const [stage, rawForm, rawReason, total] of raw.enquiries.slice(0, STAGE_LIMIT)) {
    const form = known(FORM_LABELS, rawForm ?? '');
    if (STAGES.includes(stage)) {
      const headline = HEADLINE_FORMS.includes(form);
      const target = headline ? headlineForms : otherForms;
      const entry = target.get(form) ?? blankForm(form);
      entry[stage] += total;
      target.set(form, entry);
      if (headline) journey[stage] += total;
    } else {
      const reason = known(REASON_LABELS, rawReason ?? '');
      const key = `${stage}:${form}:${reason}`;
      const entry = failures.get(key) ?? { kind: stage, form, reason, total: 0 };
      entry.total += total;
      failures.set(key, entry);
    }
  }

  const actions = merge(raw.actions.slice(0, ACTION_LIMIT).map(([action, total]) => ({ action, total })), r => r.action, ['total'])
    .sort((a, b) => b.total - a.total).map(r => ({ action: r.key, total: r.total }));
  // Shown even at zero: booking-page visits and clicks on the external Launch27 link.
  const actionTotal = name => actions.find(r => r.action === name)?.total ?? 0;
  const booking = { pageViews: actionTotal('booking_page_viewed'), fallbackClicks: actionTotal('booking_fallback_clicked') };

  const campaigns = unique(raw.campaigns.map(([source, medium, campaign, visitors, views, enquiries]) => {
    const tags = { utm_source: source ?? '', utm_medium: medium ?? '', utm_campaign: campaign ?? '' };
    return { source: tags.utm_source, medium: tags.utm_medium, campaign: tags.utm_campaign, channel: channelOf(tags), visitors, views, enquiries };
  }), r => `${r.source}|${r.medium}|${r.campaign}`, 'campaign').slice(0, TOP_LIMIT);

  const anyForms = raw.enquiries.length > 0;
  return {
    days, period, coverage, summary, trend, paths, sources, campaigns, booking, journey,
    forms: [...headlineForms.values()],
    otherForms: [...otherForms.values()].sort((a, b) => b.form_started - a.form_started),
    failures: [...failures.values()].sort((a, b) => b.total - a.total),
    actions,
    truncated: {
      paths: raw.paths.length > TOP_LIMIT, sources: raw.sources.length > TOP_LIMIT,
      enquiries: raw.enquiries.length > STAGE_LIMIT, actions: raw.actions.length > ACTION_LIMIT,
      campaigns: raw.campaigns.length > TOP_LIMIT,
    },
    empty: summary.views === 0 && !anyForms && actions.length === 0,
  };
}

async function runQuery(token, sql, fetchImpl) {
  const response = await fetchImpl(QUERY_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query: sql }, name: 'hqc-client-dashboard' }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`PostHog query failed with ${response.status}`);
  const body = await response.json();
  if (!Array.isArray(body?.results)) throw new Error('PostHog query returned an unexpected shape');
  return body.results;
}

let cache = new Map();
let lastGood = new Map();
export function clearCache() {
  cache = new Map();
  lastGood = new Map();
}

export async function loadDashboard(env, days, { fetchImpl = fetch, now = Date.now() } = {}) {
  const token = typeof env?.POSTHOG_QUERY_TOKEN === 'string' ? env.POSTHOG_QUERY_TOKEN.trim() : '';
  if (!token) return { state: 'unconfigured' };
  const period = periodFor(days, now);
  const key = `${days}:${period.end}`;
  const cached = cache.get(key);
  if (cached && now - cached.at < CACHE_MS) return cached.result;
  try {
    const queries = buildQueries(period);
    const names = Object.keys(queries);
    const results = await Promise.all(names.map(name => runQuery(token, queries[name], fetchImpl)));
    const model = shapeModel(period, Object.fromEntries(names.map((name, i) => [name, results[i]])));
    const result = { state: model.empty ? 'empty' : 'ok', model, generatedAt: now };
    cache.set(key, { at: now, result });
    lastGood.set(days, result);
    return result;
  } catch {
    // Provider details stay server-side. Recent good figures are shown as
    // stale with their own time and dates; otherwise the page says unavailable.
    const previous = lastGood.get(days);
    if (previous && now - previous.generatedAt < STALE_MS) return { ...previous, stale: true };
    return { state: 'error' };
  }
}
