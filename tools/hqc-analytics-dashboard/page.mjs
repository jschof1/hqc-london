import { ACTION_LABELS, FAILURE_LABELS, FORM_LABELS, REASON_LABELS, RANGES, SOURCE_LABELS, TOP_LIMIT, TRACKING_START_DATE } from './analytics.mjs';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

const label = (labels, key) => escapeHtml(Object.hasOwn(labels, key) ? labels[key] : 'Other');
const number = value => new Intl.NumberFormat('en-GB').format(value);
const share = (value, max) => (value > 0 && max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0);
const bar = (cls, value, max) => `<span class="${cls}" aria-hidden="true">${share(value, max) ? `<span style="width:${share(value, max)}%"></span>` : ''}</span>`;
const dayLabel = (value, year = false) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const longDay = value => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const span = (from, to, year = false) => `${dayLabel(from)} to ${dayLabel(to, year)}`;

const STYLES = `
:root{color-scheme:light dark;--paper:#f2f4f7;--surface:#fff;--ink:#13294b;--muted:#46566e;--line:#d3dae3;--teal:#0b6e68;--teal-soft:#d7ece9;--brass:#8a6420;--focus:#8a6420;--danger:#9b2c2c}
@media (prefers-color-scheme:dark){:root{--paper:#0d1829;--surface:#14233a;--ink:#edf1f6;--muted:#b4c0d0;--line:#2b3d58;--teal:#5fc9be;--teal-soft:#1c3a45;--brass:#e3bb6c;--focus:#e3bb6c;--danger:#f19b9b}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:1rem/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--teal)}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.skip{position:absolute;left:-999px;top:0;background:var(--surface);padding:.5rem 1rem}
.skip:focus{left:1rem;top:1rem;z-index:2}
.wrap{max-width:68rem;margin:0 auto;padding:0 1rem}
header.top{--focus:#e3bb6c;background:var(--ink);color:var(--paper);border-bottom:4px solid var(--brass)}
@media (prefers-color-scheme:dark){header.top{background:#081221;color:var(--ink)}}
header.top .wrap{display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:end;justify-content:space-between;padding-top:1.5rem;padding-bottom:1.25rem}
.brand{margin:0 0 .25rem;font-size:.95rem;opacity:.85}
h1,h2,.figure{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600}
h1{margin:0;font-size:clamp(1.75rem,4vw,2.4rem);line-height:1.15}
.range{display:flex;flex-wrap:wrap;gap:.5rem;align-items:end}
.range label{display:block;font-size:.9rem;margin-bottom:.25rem}
select,button{font:inherit;min-height:44px;border-radius:6px;border:1px solid var(--line);padding:.45rem .75rem;background:var(--surface);color:var(--ink)}
button{background:var(--brass);border-color:var(--brass);color:#fff;font-weight:600;cursor:pointer}
@media (prefers-color-scheme:dark){button{color:#14233a}}
main{padding:1.5rem 0 3rem}
.meta{margin:0 0 1.5rem;color:var(--muted)}
section{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:1.25rem;margin-bottom:1.25rem}
h2{font-size:1.35rem;margin:0 0 .75rem}
.totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:1rem;margin:0}
.totals div{border-left:3px solid var(--teal);padding-left:.75rem}
.totals dt{color:var(--muted);font-size:.95rem}
.totals dd{margin:0}
td small,th small{display:block;color:var(--muted);font-weight:400;font-size:.85rem}
h3{font-size:1.05rem;margin:1.25rem 0 .5rem}
.figure{font-size:2rem;line-height:1.1;font-variant-numeric:tabular-nums}
.change{display:block;color:var(--muted);font-size:.9rem}
.journey{list-style:none;margin:0;padding:0;display:grid;gap:.9rem}
.journey li{display:grid;grid-template-columns:minmax(9rem,14rem) 1fr;gap:.25rem 1rem;align-items:center}
.journey .name{font-weight:600}
.journey .name small{display:block;font-weight:400;color:var(--muted)}
.bar{height:1.5rem;background:var(--teal-soft);border-radius:4px;overflow:hidden}
.bar span{display:block;height:100%;background:var(--teal)}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,26rem),1fr));gap:0 1.25rem}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
caption{text-align:left;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;font-size:1.35rem;margin-bottom:.5rem}
th,td{padding:.55rem .5rem;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
thead th{font-size:.9rem;color:var(--muted);font-weight:600}
td.n,th.n{text-align:right;white-space:nowrap}
td.path{overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9rem}
.mini{display:block;height:.35rem;margin-top:.3rem;background:var(--teal-soft);border-radius:2px}
.mini span{display:block;height:100%;background:var(--teal);border-radius:2px}
.note{color:var(--muted);font-size:.9rem;margin:.5rem 0 0}
.chart{display:block;width:100%;height:9rem;margin:.5rem 0}
.chart rect{fill:var(--teal)}
.axis{display:flex;justify-content:space-between;color:var(--muted);font-size:.85rem}
details{margin-top:.75rem}
summary{cursor:pointer;min-height:44px;display:flex;align-items:center;gap:.6rem;font-weight:600;list-style:none}
summary::-webkit-details-marker{display:none}
summary::before{content:"";width:.45rem;height:.45rem;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg)}
details[open]>summary::before{transform:rotate(45deg)}
.state{border-left:4px solid var(--brass)}
.state.error{border-left-color:var(--danger)}
.state p{margin:.25rem 0 0;max-width:60ch}
footer{color:var(--muted);font-size:.9rem;padding-bottom:2rem}
@media (max-width:40rem){.journey li{grid-template-columns:1fr}section{padding:1rem}}
@media (prefers-reduced-motion:reduce){*{scroll-behavior:auto}}
@media print{header.top{background:none;color:#000}.range,.skip{display:none}}
`;

export const SECURITY_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'private, no-store',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'x-robots-tag': 'noindex, nofollow',
};

function shell(title, body) {
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(title)}</title>
<style>${STYLES}</style>
</head>
<body>
${body}
</body>
</html>`;
}

function rangeForm(days) {
  const options = [...RANGES.values()].map(value =>
    `<option value="${value}"${value === days ? ' selected' : ''}>Last ${value} days</option>`).join('');
  return `<form class="range" method="get" action="/">
<div><label for="range">Time period</label><select id="range" name="range">${options}</select></div>
<button type="submit">Show</button>
</form>`;
}

function change(current, previous, period) {
  const prior = span(period.priorStart, period.priorEnd);
  if (previous === 0) return current > 0 ? `None from ${prior}` : '';
  if (current === previous) return `Same as ${prior}`;
  const diff = Math.round((Math.abs(current - previous) / previous) * 100);
  return `${current > previous ? 'Up' : 'Down'} ${diff === 0 ? '<1' : diff}% on ${prior}`;
}

const trackingDay = dayLabel(TRACKING_START_DATE, true);

function totals(model) {
  const { summary, journey, period, coverage } = model;
  // No comparison against a period that tracking did not fully cover.
  const compare = (current, previous) => (coverage.comparable
    ? `<span class="change">${escapeHtml(change(current, previous, period))}</span>` : '');
  const notes = coverage.comparable
    ? [`Compared with ${span(period.priorStart, period.priorEnd)}, which is complete. This period includes today so far, so it can still rise.`]
    : [`No comparison with ${span(period.priorStart, period.priorEnd)}: current tracking started on ${trackingDay}. Comparison available once a full prior period is tracked from ${trackingDay}.`,
      ...(coverage.complete ? [] : [`These figures cover ${trackingDay} (partial) to today only. Earlier days are unavailable, not zero.`]),
      'This period includes today so far, so it can still rise.'];
  return `<section aria-labelledby="totals-title">
<h2 id="totals-title">At a glance</h2>
<dl class="totals">
<div><dt>Visitors</dt><dd><span class="figure">${number(summary.visitors)}</span>${compare(summary.visitors, summary.previousVisitors)}</dd></div>
<div><dt>Pages viewed</dt><dd><span class="figure">${number(summary.views)}</span>${compare(summary.views, summary.previousViews)}</dd></div>
<div><dt>Enquiries accepted</dt><dd><span class="figure">${number(journey.form_receipt)}</span><span class="change">Quote, quick enquiry and offer forms the website accepted</span></dd></div>
</dl>
${notes.map(note => `<p class="note">${escapeHtml(note)}</p>`).join('\n')}
</section>`;
}

const formRows = rows => rows.map(row => `<tr><th scope="row">${label(FORM_LABELS, row.form)}</th><td class="n">${number(row.form_started)}</td><td class="n">${number(row.form_attempted)}</td><td class="n">${number(row.form_receipt)}</td></tr>`).join('');
const formTable = (id, title, rows) => `<h3 id="${id}">${title}</h3>
<div class="scroll" role="region" aria-labelledby="${id}" tabindex="0"><table aria-labelledby="${id}">
<thead><tr><th scope="col">Form</th><th scope="col" class="n">Started</th><th scope="col" class="n">Pressed send</th><th scope="col" class="n">Accepted</th></tr></thead>
<tbody>${formRows(rows)}</tbody></table></div>`;

function journeySection(model) {
  const { journey, forms, otherForms } = model;
  const max = Math.max(journey.form_started, journey.form_attempted, journey.form_receipt);
  const steps = [['form_started', 'Started a form'], ['form_attempted', 'Pressed send'], ['form_receipt', 'Accepted by the website']];
  const items = steps.map(([key, name]) => `<li><span class="name">${name}: ${number(journey[key])}</span>${bar('bar', journey[key], max)}</li>`).join('');
  return `<section aria-labelledby="journey-title">
<h2 id="journey-title">Enquiry journey</h2>
${max === 0 ? '<p>No quote, quick enquiry or offer forms were started in this period.</p>' : `<ol class="journey">${items}</ol>`}
${formTable('forms-title', 'Quote, quick enquiry and offer forms', forms)}
${otherForms.length ? formTable('other-forms-title', 'Other forms, not counted as enquiries', otherForms) : ''}
<p class="note">Each figure counts times, not people: one visitor can start or send a form more than once. Accepted means the website took the form in, not that HQC has seen it. Check the CRM for confirmed bookings.</p>
${model.truncated.enquiries ? '<p class="note">Showing the most common combinations only.</p>' : ''}
</section>`;
}

function bookingSection(model) {
  const { booking } = model;
  return `<section aria-labelledby="booking-title">
<h2 id="booking-title">Essential Clean™ booking interest</h2>
<dl class="totals">
<div><dt>Booking page views</dt><dd><span class="figure">${number(booking.pageViews)}</span></dd></div>
<div><dt>Launch27 booking link clicks</dt><dd><span class="figure">${number(booking.fallbackClicks)}</span><span class="change">Clicks on the external Launch27 booking link</span></dd></div>
</dl>
<p class="note">Website analytics tracks booking-page visits and clicks on the external booking link. Completed bookings and payments are recorded separately in Launch27.</p>
<p class="note">${escapeHtml(`Current website tracking started on ${longDay(TRACKING_START_DATE)}. Earlier history is unavailable in this view, not zero.`)}</p>
</section>`;
}

function trendSection(model) {
  const { trend } = model;
  const tracked = trend.filter(d => d.available);
  const max = Math.max(0, ...tracked.map(d => d.views));
  const width = trend.length * 10;
  const bars = trend.map((d, i) => {
    const h = d.available && max > 0 ? Math.max(d.views > 0 ? 2 : 0, Math.round((d.views / max) * 100)) : 0;
    return h ? `<rect x="${i * 10 + 1}" y="${100 - h}" width="8" height="${h}"></rect>` : '';
  }).join('');
  const busiest = tracked.reduce((best, d) => (d.views > best.views ? d : best), tracked[0] ?? { views: 0, day: '' });
  const day = value => dayLabel(value);
  const description = max > 0
    ? `Daily pages viewed. The busiest day was ${day(busiest.day)} with ${number(busiest.views)}.`
    : tracked.length < trend.length ? 'No pages were viewed on the tracked days in this period.' : 'No pages were viewed in this period.';
  // Days before tracking began are marked unavailable, never shown as 0.
  const rows = trend.map(d => (d.available
    ? `<tr><th scope="row">${escapeHtml(day(d.day))}${d.partial ? ' (partial)' : ''}</th><td class="n">${number(d.visitors)}</td><td class="n">${number(d.views)}</td></tr>`
    : `<tr><th scope="row">${escapeHtml(day(d.day))}<small>Unavailable</small></th><td class="n">—</td><td class="n">—</td></tr>`)).join('');
  const coverage = !model.coverage.complete
    ? `<p class="note">${escapeHtml(`Current website tracking started on ${longDay(TRACKING_START_DATE)}, so that day is partial. Days before then are marked unavailable and have no bar because no figures exist here, not because there were no visits.`)}</p>`
    : '';
  return `<section aria-labelledby="trend-title">
<h2 id="trend-title">Visits over time</h2>
<p class="note" id="trend-desc">${escapeHtml(description)}</p>
${coverage}
<svg class="chart" viewBox="0 0 ${width} 100" preserveAspectRatio="none" role="img" aria-labelledby="trend-title trend-desc" focusable="false">${bars}</svg>
<div class="axis" aria-hidden="true"><span>${escapeHtml(trend[0] ? day(trend[0].day) : '')}</span><span>${escapeHtml(trend.at(-1) ? day(trend.at(-1).day) : '')}</span></div>
<details><summary>Daily figures</summary>
<div class="scroll" role="region" aria-labelledby="daily-caption" tabindex="0"><table>
<caption id="daily-caption" class="note">Visitors and pages viewed each day</caption>
<thead><tr><th scope="col">Day</th><th scope="col" class="n">Visitors</th><th scope="col" class="n">Pages viewed</th></tr></thead>
<tbody>${rows}</tbody></table></div>
</details>
</section>`;
}

function table({ id, caption, head, rows, empty, truncated, note = '' }) {
  const body = rows.length ? `<div class="scroll" role="region" aria-labelledby="${id}" tabindex="0"><table aria-labelledby="${id}">
<thead><tr>${head}</tr></thead>
<tbody>${rows.join('')}</tbody></table></div>
${truncated ? `<p class="note">Top ${TOP_LIMIT} shown.</p>` : ''}` : `<p>${empty}</p>`;
  return `<section aria-labelledby="${id}">
<h2 id="${id}">${caption}</h2>
${body}${note ? `
<p class="note">${escapeHtml(note)}</p>` : ''}
</section>`;
}

const meter = (value, max) => bar('mini', value, max);

function sourcesTable(model) {
  const max = Math.max(0, ...model.sources.map(r => r.visitors));
  return table({
    id: 'sources-title', caption: 'Where visitors came from',
    head: '<th scope="col">Source</th><th scope="col" class="n">Visitors</th><th scope="col" class="n">Pages viewed</th>',
    rows: model.sources.map(r => `<tr><th scope="row">${label(SOURCE_LABELS, r.source)}${meter(r.visitors, max)}</th><td class="n">${number(r.visitors)}</td><td class="n">${number(r.views)}</td></tr>`),
    empty: 'No visits in this period.', truncated: model.truncated.sources,
  });
}

// Campaign slugs are already cleaned by the site and the query; they are still
// escaped here. Each row shows its source, medium and campaign, so two
// distinct tag sets never look the same.
const withMedium = (name, medium) => (medium ? `${name} (${medium})` : name);
const linkName = r => (r.channel === 'gbp' ? withMedium('Google Business Profile', r.medium) : r.source || 'Not named');
const linkKind = r => (r.channel === 'gbp' ? (r.source ? `Source: ${r.source}` : '')
  : r.channel === 'partner' ? withMedium('Partner website', r.medium) : r.medium ? `Medium: ${r.medium}` : '');
function campaignsTable(model) {
  const max = Math.max(0, ...model.campaigns.map(r => r.visitors));
  return table({
    id: 'campaigns-title', caption: 'Tracked links and partners',
    head: '<th scope="col">Link or partner</th><th scope="col">Campaign</th><th scope="col" class="n">Visitors</th><th scope="col" class="n">Pages viewed</th><th scope="col" class="n">Enquiries sent</th>',
    rows: model.campaigns.map(r => `<tr><th scope="row">${escapeHtml(linkName(r))}${linkKind(r) ? `<small>${escapeHtml(linkKind(r))}</small>` : ''}${meter(r.visitors, max)}</th><td>${escapeHtml(r.campaign || '–')}</td><td class="n">${number(r.visitors)}</td><td class="n">${number(r.views)}</td><td class="n">${number(r.enquiries)}</td></tr>`),
    empty: 'No tagged links used in this period.', truncated: model.truncated.campaigns,
    note: 'Counts visitors who accepted analytics cookies. Enquiries are quote, quick enquiry and offer forms the website accepted, not confirmed bookings.',
  });
}

function pathsTable(model) {
  const max = Math.max(0, ...model.paths.map(r => r.views));
  return table({
    id: 'paths-title', caption: 'Most viewed pages',
    head: '<th scope="col">Page</th><th scope="col" class="n">Views</th><th scope="col" class="n">Visitors</th>',
    rows: model.paths.map(r => `<tr><td class="path">${escapeHtml(r.path === '/other/' ? 'Other pages' : r.path)}${meter(r.views, max)}</td><td class="n">${number(r.views)}</td><td class="n">${number(r.visitors)}</td></tr>`),
    empty: 'No pages were viewed in this period.', truncated: model.truncated.paths,
  });
}

function actionsTable(model) {
  const max = Math.max(0, ...model.actions.map(r => r.total));
  return table({
    id: 'actions-title', caption: 'Calls, clicks and booking interest',
    head: '<th scope="col">Action</th><th scope="col" class="n">Recorded events</th>',
    rows: model.actions.map(r => `<tr><th scope="row">${label(ACTION_LABELS, r.action)}${meter(r.total, max)}</th><td class="n">${number(r.total)}</td></tr>`),
    empty: 'No calls or link, button or booking clicks were recorded in this period.', truncated: model.truncated.actions,
  });
}

function failuresTable(model) {
  return table({
    id: 'failures-title', caption: 'Where enquiries got stuck',
    head: '<th scope="col">What happened</th><th scope="col">Form</th><th scope="col">Why</th><th scope="col" class="n">Times</th>',
    rows: model.failures.map(r => `<tr><th scope="row">${label(FAILURE_LABELS, r.kind)}</th><td>${label(FORM_LABELS, r.form)}</td><td>${label(REASON_LABELS, r.reason)}</td><td class="n">${number(r.total)}</td></tr>`),
    empty: 'No form problems were recorded in this period.', truncated: false,
  });
}

function stateSection(kind, title, text, days, id = 'state-title') {
  return `<section class="state${kind === 'error' ? ' error' : ''}" role="${kind === 'error' ? 'alert' : 'status'}" aria-labelledby="${id}">
<h2 id="${id}">${escapeHtml(title)}</h2>
<p>${escapeHtml(text)}</p>
${kind === 'error' ? `<p><a href="/?range=${days}">Try again</a></p>` : ''}
</section>`;
}

export function renderDashboard({ days, result, email }) {
  const periodText = `Last ${days} days`;
  const updated = result.generatedAt
    ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' }).format(result.generatedAt)
    : '';
  const dates = result.model ? `${span(result.model.period.start, result.model.period.end, true)}, London time, including today so far` : periodText;
  let content;
  if (result.state === 'unconfigured') {
    content = stateSection('status', 'Not connected yet', 'The analytics connection has not been set up, so there are no figures to show.', days);
  } else if (result.state === 'error') {
    content = stateSection('error', 'Figures could not load', 'PostHog did not return the figures. Try again in a few minutes.', days);
  } else {
    const { model } = result;
    const stale = result.stale
      ? stateSection('error', 'Showing earlier figures', `The latest figures could not load. These are from ${updated}.`, days, 'stale-title')
      : '';
    const intro = result.state === 'empty'
      ? stateSection('status', 'No activity yet', `No consented visits were recorded from ${span(model.period.start, model.period.end, true)}. Figures appear here once visitors accept analytics cookies.`, days)
      : '';
    content = `${stale}${intro}${totals(model)}${journeySection(model)}${bookingSection(model)}${trendSection(model)}
<div class="cols">${sourcesTable(model)}${pathsTable(model)}</div>
${campaignsTable(model)}
<div class="cols">${actionsTable(model)}${failuresTable(model)}</div>`;
  }
  return shell(`HQC website activity, ${periodText.toLowerCase()}`, `<a class="skip" href="#main">Skip to figures</a>
<header class="top"><div class="wrap">
<div><p class="brand">High Quality Clean</p><h1>Website activity</h1></div>
${rangeForm(days)}
</div></header>
<main id="main" class="wrap" tabindex="-1">
<p class="meta">${escapeHtml(dates)}${updated ? `. Updated ${escapeHtml(updated)}` : ''}. Counts only include visitors who accepted analytics cookies.</p>
${content}
</main>
<footer class="wrap"><form method="post" action="/signout"><p>Signed in as ${escapeHtml(email)}. <button type="submit" style="font:inherit;color:inherit;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer">Sign out</button></p></form></footer>`);
}

export function renderMessage(title, text) {
  return shell(title, `<main id="main" class="wrap" style="padding-top:3rem">
<section class="state" aria-labelledby="state-title"><h1 id="state-title">${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p></section>
</main>`);
}

// The sign-in key travels in the link's fragment (/signin#<key>), which
// browsers never send to the server, so it cannot appear in request logs. This
// script, the only one the dashboard serves, removes the key from the address
// bar and history and places it in the form. Tapping the button posts it.
export const SIGNIN_SCRIPT = "(function(){function r(){var k=location.hash.slice(1),f=document.getElementById('key'),"
  + "g=document.getElementById('go'),b=document.getElementById('bad');history.replaceState(null,'',location.pathname);"
  + "f.value='';g.hidden=true;b.hidden=true;"
  + "if(/^[A-Za-z0-9_-]{32,128}$/.test(k)){f.value=k;g.hidden=false;}else{b.hidden=false;}}"
  + "r();addEventListener('hashchange',r);})();";

export function renderSignIn() {
  return shell('Sign in', `<main id="main" class="wrap" style="padding-top:3rem">
<section class="state" aria-labelledby="state-title"><h1 id="state-title">High Quality Clean website activity</h1>
<form id="go" method="post" action="/signin" hidden><input type="hidden" id="key" name="key"><button type="submit">Open the dashboard</button></form>
<p id="bad" hidden>That sign-in link doesn’t work. Open the full link you were sent, or ask UK Trade Leads for a new one.</p>
<noscript><p>Turn on JavaScript to sign in.</p></noscript>
</section>
</main>
<script>${SIGNIN_SCRIPT}</script>`);
}
