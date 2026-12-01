// HQC's GoHighLevel (LeadConnector) chat widget.
// LeadConnector starts an attribution session and sets analytics and
// advertising cookies on its own domain, so the widget loads only on the
// production site and only after the visitor accepts both categories.
// Previews and local builds never load it, so they cannot send live chats.
export const CHAT_WIDGET_ID = '696e24618d6c38f8cfb1c78f';
export const CHAT_LOCATION_ID = 'Hdye2dupQT03NHLQbGTd';
const LOADER_SRC = 'https://widgets.leadconnectorhq.com/loader.js';
const RESOURCES_URL = 'https://widgets.leadconnectorhq.com/chat-widget/loader.js';
const PREFERENCE_KEY = 'hqc:cookie-preferences:v1';
const PRODUCTION_HOSTS = new Set(['highqualityclean.co.uk', 'www.highqualityclean.co.uk']);
// The automatic welcome card covers most of a phone screen. Phones keep the
// launcher button; the card stays on larger screens as configured in GHL.
const PHONE_STYLE = '@media (max-width: 639px) { .lc_text-widget--prompt { display: none !important; } }';

export function chatStorageKey(key) {
  return key.includes(CHAT_LOCATION_ID) || key.startsWith('lead-connecter-text-widget');
}

const WITHDRAWN_KEY = 'hqc:chat-withdrawn';
// Accepting again writes the same saved JSON, and browsers fire no 'storage'
// event for an unchanged value. A same-origin channel carrying a constant
// message (no identifiers or preferences) tells other tabs to re-read it.
const CONSENT_CHANNEL = 'hqc:chat-consent';
const GRANTED_MESSAGE = 'granted';
const SHADOW_RETRY_MS = 250;
const SHADOW_RETRY_MAX_MS = 2000;

export function startChatWidget({ window, document, location, localStorage, sessionStorage }) {
  if (!PRODUCTION_HOSTS.has(location.hostname)) return null;
  let loaded = false;
  let tornDown = false;

  const storedGrant = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFERENCE_KEY) || 'null');
      return saved?.version === 1 && saved.analytics === true && saved.advertising === true;
    } catch { return false; }
  };
  const withdrawnMarker = () => {
    try { return sessionStorage.getItem(WITHDRAWN_KEY) === '1'; } catch { return false; }
  };
  const liftWithdrawal = () => {
    try { sessionStorage.removeItem(WITHDRAWN_KEY); } catch { /* Stays withdrawn. */ }
    tornDown = false;
  };
  const pageSaysOff = () => window.hqcCookiePreferences?.analytics === false || window.hqcCookiePreferences?.advertising === false;
  const pageSaysOn = () => window.hqcCookiePreferences?.analytics === true && window.hqcCookiePreferences?.advertising === true;
  // Saved preferences are the source of truth. The tab marker records a
  // withdrawal in this tab whose save failed, so a reload cannot revive it.
  const storedConsent = () => !tornDown && !withdrawnMarker() && storedGrant();

  const clearChatStorage = () => {
    for (const storage of [localStorage, sessionStorage]) {
      try {
        const keys = [];
        for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
        for (const key of keys) if (key && chatStorageKey(key)) storage.removeItem(key);
      } catch { /* Storage may be unavailable. */ }
    }
  };

  // Only for an explicit withdrawal in this tab whose save failed while an
  // older grant is still stored. Returns whether the withdrawal will survive
  // a reload.
  const persistFailedWithdrawal = () => {
    try { localStorage.removeItem(PREFERENCE_KEY); } catch { /* Fall back to the tab marker. */ }
    try { sessionStorage.setItem(WITHDRAWN_KEY, '1'); } catch { /* Checked below. */ }
    return !storedGrant() || withdrawnMarker();
  };

  const styleShadow = (root) => {
    if (root.querySelector('style[data-hqc-chat]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-hqc-chat', '');
    style.textContent = PHONE_STYLE;
    root.appendChild(style);
  };

  // The vendor inserts <chat-widget> and attaches its shadow root later, and
  // may replace either. Watch the body for the element, retry until its
  // shadow root exists (attaching one is not a DOM mutation), then watch the
  // root so re-renders are restyled. No overall time limit.
  const watchWidget = () => {
    const Observer = window.MutationObserver;
    const watched = new WeakSet();
    let retry = null;
    let delay = SHADOW_RETRY_MS;
    const attach = () => {
      if (retry !== null) { window.clearTimeout(retry); retry = null; }
      const host = document.querySelector('chat-widget');
      if (!host || tornDown) { delay = SHADOW_RETRY_MS; return; }
      const root = host.shadowRoot;
      if (!root) {
        retry = window.setTimeout(attach, delay);
        delay = Math.min(delay * 2, SHADOW_RETRY_MAX_MS);
        return;
      }
      delay = SHADOW_RETRY_MS;
      styleShadow(root);
      if (Observer && !watched.has(root)) {
        watched.add(root);
        new Observer(() => styleShadow(root)).observe(root, { childList: true });
      }
    };
    if (Observer) new Observer(attach).observe(document.body, { childList: true, subtree: true });
    window.customElements?.whenDefined?.('chat-widget').then(attach, () => {});
    window.addEventListener('LC_chatWidgetLoaded', attach);
    attach();
  };

  const load = () => {
    loaded = true;
    const script = document.createElement('script');
    script.src = LOADER_SRC;
    script.async = true;
    script.setAttribute('data-resources-url', RESOURCES_URL);
    script.setAttribute('data-widget-id', CHAT_WIDGET_ID);
    script.setAttribute('data-hqc-chat-loader', '');
    document.body.appendChild(script);
    watchWidget();
  };

  const teardownInPlace = () => {
    tornDown = true;
    document.querySelector('chat-widget')?.remove?.();
    document.querySelector('script[data-hqc-chat-loader]')?.remove?.();
  };

  const sync = (consented, { durable = true } = {}) => {
    if (consented) {
      if (!loaded) load();
      return;
    }
    clearChatStorage();
    if (!loaded || tornDown) return;
    // A loaded third-party widget cannot be fully unloaded in place, so reload
    // once the withdrawal is durable. If it cannot be stored, remove the
    // widget's elements and keep this page from loading it again.
    if (durable) location.reload();
    else teardownInPlace();
  };

  // Another tab changed, or re-saved, the shared preferences. Read-only:
  // this tab's in-page copy may be stale, so only the stored value counts.
  const onSharedChange = () => {
    if (storedGrant()) {
      const wasTornDown = tornDown;
      liftWithdrawal();
      if (wasTornDown) { location.reload(); return; }
    }
    sync(storedConsent());
  };

  let channel = null;
  try {
    if (typeof window.BroadcastChannel === 'function') {
      channel = new window.BroadcastChannel(CONSENT_CHANNEL);
      channel.onmessage = (event) => { if (event.data === GRANTED_MESSAGE) onSharedChange(); };
    }
  } catch { channel = null; }

  // An explicit choice made in this tab (CookiePreferences notifies on page
  // load before this module listens, so every notification here is a choice).
  window.addEventListener('hqc:cookie-preferences-updated', () => {
    if (pageSaysOn() && storedGrant()) {
      // Saved successfully: a failed save leaves every category off in the page.
      try { channel?.postMessage(GRANTED_MESSAGE); } catch { /* Other tabs catch up on navigation. */ }
      const wasTornDown = tornDown;
      liftWithdrawal();
      if (wasTornDown) { location.reload(); return; }
      sync(true);
      return;
    }
    const durable = pageSaysOff() && storedGrant() ? persistFailedWithdrawal() : true;
    sync(false, { durable });
  });

  window.addEventListener('storage', (event) => {
    if (event.key === PREFERENCE_KEY || event.key === null) onSharedChange();
  });

  // Page load: read-only.
  sync(!pageSaysOff() && storedConsent());
  return { isLoaded: () => loaded };
}
