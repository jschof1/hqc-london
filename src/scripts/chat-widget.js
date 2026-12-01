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

export function startChatWidget({ window, document, location, localStorage, sessionStorage }) {
  if (!PRODUCTION_HOSTS.has(location.hostname)) return null;
  let loaded = false;

  // Saved preferences are the source of truth. The in-page copy only ever
  // narrows them, for example when a new choice could not be saved.
  const consented = () => {
    if (window.hqcCookiePreferences?.analytics === false || window.hqcCookiePreferences?.advertising === false) return false;
    try {
      const saved = JSON.parse(localStorage.getItem(PREFERENCE_KEY) || 'null');
      return saved?.version === 1 && saved.analytics === true && saved.advertising === true;
    } catch { return false; }
  };

  const clearChatStorage = () => {
    for (const storage of [localStorage, sessionStorage]) {
      try {
        const keys = [];
        for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
        for (const key of keys) if (key && chatStorageKey(key)) storage.removeItem(key);
      } catch { /* Storage may be unavailable. */ }
    }
  };

  const styleShadow = () => {
    const root = document.querySelector('chat-widget')?.shadowRoot;
    if (!root || root.querySelector('style[data-hqc-chat]')) return Boolean(root);
    const style = document.createElement('style');
    style.setAttribute('data-hqc-chat', '');
    style.textContent = PHONE_STYLE;
    root.appendChild(style);
    return true;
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
    let tries = 0;
    const timer = window.setInterval(() => {
      if (styleShadow() || ++tries > 120) window.clearInterval(timer);
    }, 250);
  };

  const apply = () => {
    if (consented()) {
      if (!loaded) load();
      return;
    }
    clearChatStorage();
    // A loaded third-party widget cannot be fully unloaded in place.
    if (loaded) location.reload();
  };

  window.addEventListener('hqc:cookie-preferences-updated', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === PREFERENCE_KEY || event.key === null) apply();
  });
  apply();
  return { isLoaded: () => loaded };
}
