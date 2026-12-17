import { cleanLandingPage, cleanReferrer, cleanTag } from '../lib/attribution.js';

// Fills a form's hidden attribution inputs from this tab's consent-bound
// landing record (written by the head script in src/layouts/Layout.astro).
// Without analytics consent every field is blank. Campaign tags pass the
// shared slug sanitiser; the landing page keeps only an HQC (or this
// preview's) origin and path, and the referrer only an http(s) origin. The
// form Worker re-checks every value.
const preferenceKey = 'hqc:cookie-preferences:v1';
const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id'];

function storedAttribution() {
  try {
    const preferences = JSON.parse(window.localStorage.getItem(preferenceKey) || 'null');
    if (preferences?.version !== 1 || preferences.analytics !== true) return {};
    const stored = JSON.parse(window.sessionStorage.getItem('hqc:attribution') || 'null');
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

function thisOrigin() {
  try {
    return window.location?.origin ? [window.location.origin] : [];
  } catch {
    return [];
  }
}

export function attributionValues() {
  const stored = storedAttribution();
  const utm = stored.utm && typeof stored.utm === 'object' ? stored.utm : {};
  return {
    landing_page: cleanLandingPage(stored.landingPage, thisOrigin()),
    referrer: cleanReferrer(stored.referrer),
    ...Object.fromEntries(campaignKeys.map(key => [key, cleanTag(utm[key])])),
  };
}

export function fillAttributionFields(form) {
  if (!form) return;
  for (const [name, value] of Object.entries(attributionValues())) {
    const field = form.querySelector(`input[type="hidden"][name="${name}"]`);
    if (field) field.value = value;
  }
}

// Keeps the fields in step with consent given, changed or withdrawn later,
// including in another tab.
export function watchAttributionFields(form) {
  if (!form) return;
  const fill = () => fillAttributionFields(form);
  window.addEventListener('hqc:cookie-preferences-updated', fill);
  window.addEventListener('storage', event => {
    if (event.key === preferenceKey || event.key === null) fill();
  });
  fill();
}
