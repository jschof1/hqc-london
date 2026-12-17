// One sanitiser for campaign tags (utm_*) everywhere: the consent-gated head
// capture in src/layouts/Layout.astro (an inline copy, kept in step by a test),
// PostHog, the quote and contact forms, the form Worker and the dashboard.
// A tag is a lowercase slug of at most 48 characters. Anything else, including
// a run of six or more digits (phone numbers, IDs), is dropped, never repaired,
// so an email address, phone number or URL pasted into a link cannot leave the
// browser or reach the CRM.
export const SLUG = /^[a-z0-9][a-z0-9_-]{0,47}$/;
export const CAMPAIGN_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'];

export function cleanTag(value) {
  if (typeof value !== 'string') return '';
  const tag = value.trim().toLowerCase();
  return SLUG.test(tag) && !/\d{6,}/.test(tag) ? tag : '';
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
