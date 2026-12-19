// One sanitiser for campaign tags (utm_*) everywhere: the consent-gated head
// capture in src/layouts/Layout.astro (an inline copy, kept in step by a test),
// PostHog, the quote and contact forms, the form Worker and the dashboard.
// A tag is a lowercase slug of at most 48 characters. Anything else is dropped,
// never repaired: any whitespace in the raw value (checked before case
// folding), and six or more digits even when split by hyphens or underscores
// (020-7946-0999, tel_07824_390336), so an email address, phone number or URL
// pasted into a link cannot leave the browser or reach the CRM.
export const SLUG = /^[a-z0-9][a-z0-9_-]{0,47}$/;
export const PHONE_LIKE = /(?:\d[-_]*){6}/;
export const CAMPAIGN_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'];

export function cleanTag(value) {
  if (typeof value !== 'string' || /\s/.test(value)) return '';
  const tag = value.toLowerCase();
  return SLUG.test(tag) && !PHONE_LIKE.test(tag) ? tag : '';
}

// The three campaign tags HQC reports on, each cleaned; empty when absent or invalid.
export function cleanCampaign(utm) {
  const source = utm && typeof utm === 'object' ? utm : {};
  return Object.fromEntries(CAMPAIGN_KEYS.map(key => [key, cleanTag(source[key])]));
}

// Fixed channel derived from cleaned tags: Google Business Profile links use a
// gbp campaign; partner websites use a referral or partner medium.
export function channelOf(campaign) {
  const { utm_medium: medium = '', utm_campaign: name = '' } = campaign || {};
  if (/^gbp([_-]|$)/.test(name)) return 'gbp';
  if (medium === 'referral' || medium === 'partner') return 'partner';
  return '';
}

// Landing page and referrer: parsed, never passed through. Both are reduced to
// fixed parts, so credentials, queries (which can carry an email address),
// fragments, markup and anything malformed never reach the CRM.
export const HQC_ORIGIN = 'https://highqualityclean.co.uk';
const HQC_HOSTS = new Set(['highqualityclean.co.uk', 'www.highqualityclean.co.uk']);
const SAFE_PATH = /^\/[a-z0-9._~/-]{0,200}$/i;
const SAFE_ORIGIN = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/;

function landing(value, trustedOrigins) {
  if (typeof value !== 'string' || value.length > 2000) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed !== value) return null;
  if (!/^(\/(?!\/)|https?:\/\/)/i.test(trimmed)) return null;
  try {
    const url = trimmed.startsWith('/') ? new URL(trimmed, HQC_ORIGIN) : new URL(trimmed);
    if (!['http:', 'https:'].includes(url.protocol) || !SAFE_PATH.test(url.pathname)) return null;
    if (url.protocol === 'https:' && HQC_HOSTS.has(url.hostname) && !url.port) return { origin: HQC_ORIGIN, path: url.pathname };
    return trustedOrigins.includes(url.origin) ? { origin: url.origin, path: url.pathname } : null;
  } catch {
    return null;
  }
}

// An HQC page (or a page on one of trustedOrigins, such as this preview) as
// origin plus path; '' for anything else.
export function cleanLandingPage(value, trustedOrigins = []) {
  const page = landing(value, trustedOrigins);
  return page ? page.origin + page.path : '';
}

// The same page on the canonical HQC origin, as the form Worker records it.
export function canonicalLandingPage(value, trustedOrigins = []) {
  const page = landing(value, trustedOrigins);
  return page ? HQC_ORIGIN + page.path : '';
}

// Only the origin of an http(s) referrer, with a plain host name.
export function cleanReferrer(value) {
  if (typeof value !== 'string' || value.length > 2000) return '';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && SAFE_ORIGIN.test(url.origin) ? url.origin : '';
  } catch {
    return '';
  }
}
