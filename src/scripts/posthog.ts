import type { PostHog, CaptureResult } from 'posthog-js';
import { eventNames, pageType, payload, safePath, safeProps } from './analytics-contract.js';
import { channelOf, cleanCampaign } from '../lib/attribution.js';

declare global {
  interface Window {
    hqcCookiePreferences?: { analytics: boolean };
  }
}

const projectToken = import.meta.env.PUBLIC_POSTHOG_PROJECT_TOKEN;
const apiHost = import.meta.env.PUBLIC_POSTHOG_HOST;
const productionHosts = new Set(['highqualityclean.co.uk', 'www.highqualityclean.co.uk']);
const isProduction = productionHosts.has(location.hostname);
const configured = Boolean(projectToken) && apiHost === 'https://eu.i.posthog.com';
const hasConsent = () => window.hqcCookiePreferences?.analytics === true;

const allowedEvents = new Set([
  '$pageview', 'quick_form_submitted', 'quote_submitted', 'contact_form_submitted',
  'discount_claim_submitted', 'feedback_rating_selected', 'google_review_started',
  'feedback_submitted', 'enquiry_route_selected', 'phone_click', 'whatsapp_click',
  'find_my_service', 'request_quote', 'primary_cta', 'secondary_cta',
  'conversion_prompt_view', 'service_selector_result',
]);
const interactionNames = new Set(eventNames.filter(name => name !== 'pageview' && name !== 'form_preview'));
const sources = new Map([
  ['https://google.com/', 'google'], ['https://www.google.com/', 'google'],
  ['https://google.co.uk/', 'google'], ['https://www.google.co.uk/', 'google'],
  ['https://bing.com/', 'bing'], ['https://www.bing.com/', 'bing'],
  ['https://facebook.com/', 'facebook'], ['https://www.facebook.com/', 'facebook'], ['https://l.facebook.com/', 'facebook'],
  ['https://instagram.com/', 'instagram'], ['https://www.instagram.com/', 'instagram'],
  ['https://linkedin.com/', 'linkedin'], ['https://www.linkedin.com/', 'linkedin'],
]);
const campaignSources = new Map([
  ['google', 'google'], ['bing', 'bing'], ['facebook', 'facebook'], ['fb', 'facebook'],
  ['instagram', 'instagram'], ['ig', 'instagram'], ['linkedin', 'linkedin'],
]);

// After the first internal navigation document.referrer is an HQC page, so
// later pageviews and enquiries fall back to the landing attribution that the
// consent-bound layout script keeps in this tab. Only fixed categories and
// sanitised campaign slugs leave the browser; the stored referrer never does.
function storedAttribution(): Record<string, any> | null {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem('hqc:attribution') || 'null');
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : null;
  } catch {
    return null;
  }
}

function acquisitionSource(referrer: string | null | undefined, stored: Record<string, any> | null): string {
  const current = sources.get(referrer ?? '') ?? 'unattributed';
  try {
    if (!stored) return current;
    // A tagged Google Business Profile or partner link names its channel,
    // even when the partner's page was itself reached from a known source.
    const channel = channelOf(cleanCampaign(stored.utm));
    if (channel) return channel;
    if (typeof stored.referrer === 'string' && stored.referrer) {
      const landing = sources.get(stored.referrer.replace(/\/?$/, '/'));
      if (landing) return landing;
    }
    const campaign = typeof stored.utm?.utm_source === 'string' ? stored.utm.utm_source.trim().toLowerCase() : '';
    return campaignSources.get(campaign) ?? 'unattributed';
  } catch {
    return current;
  }
}

// SDK-added URL, campaign, person and session-entry properties can contain
// enquiry data. Keep only this explicit set of technical and categorical fields.
const technicalProperties = new Set([
  'token', 'distinct_id', '$device_id', '$session_id', '$window_id', '$lib',
  '$lib_version', '$browser', '$browser_version', '$os', '$os_version',
  '$device_type', '$screen_height', '$screen_width', '$viewport_height',
  '$viewport_width', '$is_identified', '$process_person_profile',
]);
const categories: Record<string, Set<string>> = {
  route: new Set(['residential', 'property', 'commercial', 'complex']),
  quote_flow: new Set(['routed', 'detailed']),
  form_source: new Set(['areas_page', 'process_page', 'services_page', 'why_us_page', 'offer_component', 'website_form']),
  service_type: new Set(['Residential', 'Commercial', 'home', 'commercial']),
  result: new Set(['maintain', 'restore', 'professional']),
  trigger: new Set(['exit_intent', 'mobile_scroll']),
};

function sanitizeEvent(event: CaptureResult | null): CaptureResult | null {
  if (!event || !isProduction || !hasConsent() || (event.event !== 'hqc_interaction' && !allowedEvents.has(event.event))) return null;
  const input = event.properties || {};
  const properties: Record<string, unknown> = {};
  for (const key of technicalProperties) {
    if (input[key] !== undefined) properties[key] = input[key];
  }
  if (event.event === 'hqc_interaction') {
    if (!interactionNames.has(input.interaction)) return null;
    Object.assign(properties, safeProps(input), { interaction: input.interaction });
  } else {
    for (const [key, values] of Object.entries(categories)) {
      if (values.has(input[key])) properties[key] = input[key];
    }
    const rating = Number(input.rating);
    if (Number.isInteger(rating) && rating >= 1 && rating <= 5) properties.rating = rating;
  }
  const path = safePath(location.pathname);
  const referrer = payload('pageview', {}, location, document.referrer)?.r;
  const stored = storedAttribution();
  Object.assign(properties, {
    $current_url: location.origin + path,
    $pathname: path,
    $geoip_disable: true,
    page_type: pageType(path),
    acquisition_source: acquisitionSource(referrer, stored),
    site_environment: 'production',
    tracking_version: 'hqc-posthog-v3',
  });
  // Raw SDK campaign properties were dropped above; only cleaned slugs from
  // this tab's consented landing record are added back, and only when present.
  for (const [key, value] of Object.entries(cleanCampaign(stored?.utm))) {
    if (value) properties[key] = value;
  }
  event.properties = properties;
  return event;
}

let client: PostHog | undefined;
let loading: Promise<void> | undefined;
let lastPage = '';
let ready = false;
const pendingInteractions: Record<string, string>[] = [];
const trackedLinks = new Set<string>();
const trackedCtas = new Set(['find_my_service', 'request_quote', 'primary_cta', 'secondary_cta']);

function capturePageview() {
  if (!client || !hasConsent() || lastPage === location.pathname) return;
  lastPage = location.pathname;
  client.capture('$pageview');
}

async function applyPreferences() {
  if (!configured || !isProduction) return;
  if (!hasConsent()) {
    ready = false;
    pendingInteractions.length = 0;
    client?.opt_out_capturing();
    client?.set_config({ disable_persistence: true });
    client?.reset();
    lastPage = '';
    pending = new WeakSet();
    trackedLinks.clear();
    return;
  }
  if (!client) {
    // Import the SDK only after consent. Recheck after download in case the
    // visitor withdrew consent while it was loading.
    loading ||= import('posthog-js').then(({ default: posthog }) => {
      if (!hasConsent()) return;
      client = posthog.init(projectToken, {
        api_host: apiHost,
        defaults: '2026-05-30',
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_exceptions: false,
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        person_profiles: 'never',
        opt_out_capturing_by_default: true,
        before_send: sanitizeEvent,
      });
    }).catch(() => {
      // Analytics failure must never prevent the visitor from sending an enquiry.
    }).finally(() => {
      loading = undefined;
      if (!client) pendingInteractions.length = 0;
    });
    await loading;
  }
  if (!client || !hasConsent() || ready) return;
  client.set_config({ disable_persistence: false });
  client.opt_in_capturing();
  ready = true;
  capturePageview();
  for (const interaction of pendingInteractions.splice(0)) client.capture('hqc_interaction', interaction);
}

window.addEventListener('hqc:analytics-interaction', ((event: CustomEvent) => {
  const { name, props } = event.detail || {};
  if (!configured || !isProduction || !hasConsent() || !interactionNames.has(name)) return;
  const interaction = { ...safeProps(props ?? {}), interaction: name };
  if (ready) {
    client?.capture('hqc_interaction', interaction);
  } else if (pendingInteractions.length < 180) {
    // Consent can trigger initial route and booking signals before the SDK finishes loading.
    pendingInteractions.push(interaction);
  }
}) as EventListener);

// A receipt is measured once per attempted form submission. Preview and error
// events consume the attempt without recording a conversion.
let pending = new WeakSet<HTMLFormElement>();
const receiptEvents = new Map([
  ['routed-quote-form', 'quote_submitted'],
  ['quote-multi-step-form', 'quote_submitted'],
  ['contact-form', 'contact_form_submitted'],
  ['discount-form', 'discount_claim_submitted'],
  ['feedback-form', 'feedback_submitted'],
]);

window.addEventListener('hqc:form-stage', ((event: CustomEvent) => {
  const { id, form: source, stage } = event.detail || {};
  const form = source || document.getElementById(id);
  if (!(form instanceof HTMLFormElement)) return;
  if (stage === 'attempted') {
    if (client && hasConsent()) pending.add(form);
    return;
  }
  if (!pending.delete(form) || stage !== 'receipt' || !hasConsent()) return;
  const name = receiptEvents.get(form.id) ?? (form.hasAttribute('data-hqc-form')
    ? (form.dataset.hqcEndpoint?.replace(/\/$/, '') === '/api/discount' ? 'discount_claim_submitted' : 'quick_form_submitted')
    : undefined);
  if (name) client?.capture(name);
}) as EventListener);

window.addEventListener('hqc:conversion', ((event: CustomEvent) => {
  const { event: name, ...properties } = event.detail || {};
  if (!client || !hasConsent() || !allowedEvents.has(name) || name.endsWith('_submitted') || trackedCtas.has(name)) return;
  client.capture(name, properties);
}) as EventListener);

document.addEventListener('click', event => {
  if (!client || !hasConsent()) return;
  const element = event.target as Element | null;
  const link = element?.closest?.('a');
  const star = element?.closest?.<HTMLElement>('#rating-step [data-star]');
  if (star) client.capture('feedback_rating_selected', { rating: star.dataset.star });
  if (!link) return;
  const action = link.dataset.track;
  const name = action && trackedCtas.has(action) ? action
    : link.id === 'google-review-link' ? 'google_review_started'
    : link.protocol === 'tel:' ? 'phone_click'
    : ['wa.me', 'api.whatsapp.com', 'web.whatsapp.com'].includes(link.hostname) ? 'whatsapp_click'
    : undefined;
  if (!name) return;
  const key = name + ':' + link.protocol + link.host + link.pathname + link.hash;
  if (trackedLinks.has(key)) return;
  trackedLinks.add(key);
  client.capture(name);
});

window.addEventListener('hqc:cookie-preferences-updated', applyPreferences);
window.addEventListener('storage', event => {
  if (event.key !== 'hqc:cookie-preferences:v1' && event.key !== null) return;
  try {
    const saved = JSON.parse(localStorage.getItem('hqc:cookie-preferences:v1') || 'null');
    window.hqcCookiePreferences = { analytics: saved?.version === 1 && saved.analytics === true };
  } catch {
    window.hqcCookiePreferences = { analytics: false };
  }
  void applyPreferences();
});
document.addEventListener('astro:page-load', capturePageview);
window.addEventListener('popstate', capturePageview);
void applyPreferences();
