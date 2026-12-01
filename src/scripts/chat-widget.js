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
  const pageSaysOff = () => window.hqcCookiePreferences?.analytics === false || window.hqcCookiePreferences?.advertising === false;
  const pageSaysOn = () => window.hqcCookiePreferences?.analytics === true && window.hqcCookiePreferences?.advertising === true;

  // Saved preferences are the source of truth. A withdrawal that could not be
  // saved is remembered for this tab so a reload cannot revive an old grant.
  const consented = () => !tornDown && !pageSaysOff() && !withdrawnMarker() && storedGrant();

  const clearChatStorage = () => {
    for (const storage of [localStorage, sessionStorage]) {
      try {
        const keys = [];
        for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
        for (const key of keys) if (key && chatStorageKey(key)) storage.removeItem(key);
      } catch { /* Storage may be unavailable. */ }
    }
  };

  // Make the withdrawal survive a reload even when the new choice was not saved.
  const persistWithdrawal = () => {
    if (storedGrant()) {
      try { localStorage.removeItem(PREFERENCE_KEY); } catch { /* Fall through to the tab marker. */ }
    }
    try { sessionStorage.setItem(WITHDRAWN_KEY, '1'); } catch { /* Checked below. */ }
    return !storedGrant() || withdrawnMarker();
  };

  const styleShadow = (root) => {
    if (!root || root.querySelector('style[data-hqc-chat]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-hqc-chat', '');
    style.textContent = PHONE_STYLE;
    root.appendChild(style);
  };

  // The vendor mounts its element and shadow root whenever it is ready, and
  // may re-render. Watch without a time limit and restyle on every change.
  const watchWidget = () => {
    const Observer = window.MutationObserver;
    const watched = new WeakSet();
    const attach = () => {
      const root = document.querySelector('chat-widget')?.shadowRoot;
      if (!root) return;
      styleShadow(root);
      if (Observer && !watched.has(root)) {
        watched.add(root);
        new Observer(() => styleShadow(root)).observe(root, { childList: true });
      }
    };
    if (Observer) new Observer(attach).observe(document.body, { childList: true, subtree: true });
    window.customElements?.whenDefined?.('chat-widget').then(attach, () => {});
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

  const apply = (event) => {
    // A fresh acceptance in this page (saved successfully) lifts an earlier
    // unsaved withdrawal. Page-load state never does.
    if (event && pageSaysOn() && storedGrant()) {
      try { sessionStorage.removeItem(WITHDRAWN_KEY); } catch { /* Stays withdrawn. */ }
      tornDown = false;
    }
    if (consented()) {
      if (!loaded) load();
      return;
    }
    clearChatStorage();
    // Any withdrawal is made durable, including one whose save failed while an
    // older grant is still stored.
    const durable = pageSaysOff() || withdrawnMarker() ? persistWithdrawal() : true;
    if (!loaded || tornDown) return;
    // A loaded third-party widget cannot be fully unloaded in place, so reload
    // once the withdrawal is durable. If it cannot be stored, remove the
    // widget's elements and keep this page from loading it again.
    if (durable) location.reload();
    else teardownInPlace();
  };

  window.addEventListener('hqc:cookie-preferences-updated', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === PREFERENCE_KEY || event.key === null) {
      if (storedGrant()) {
        try { sessionStorage.removeItem(WITHDRAWN_KEY); } catch { /* Stays withdrawn. */ }
      }
      apply();
    }
  });
  apply();
  return { isLoaded: () => loaded };
}
