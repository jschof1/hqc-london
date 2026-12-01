import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startChatWidget, CHAT_WIDGET_ID, chatStorageKey } from '../src/scripts/chat-widget.js';

const KEY = 'hqc:cookie-preferences:v1';
const all = { analytics: true, advertising: true };
const none = { analytics: false, advertising: false };

class MemoryStorage {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries)); this.failWrites = false; this.failRemoves = false; }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { if (this.failWrites) throw new Error('QuotaExceededError'); this.map.set(k, String(v)); }
  removeItem(k) { if (this.failRemoves) throw new Error('SecurityError'); this.map.delete(k); }
}

// Minimal DOM: elements, a body with subtree mutation observers, and
// customElements.whenDefined, enough to model the vendor's late mount.
class FakeDom {
  constructor() { this.nodes = []; this.observers = []; this.defined = null; }
  createElement(tag) {
    const dom = this;
    return { tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() { dom.nodes = dom.nodes.filter(n => n !== this); dom.notify(); } };
  }
  notify() { for (const o of this.observers) if (o.target === 'body') o.callback([]); }
}

function makeShadowRoot(observers) {
  const root = { children: [], querySelector(sel) { return sel === 'style[data-hqc-chat]' ? this.children.find(c => c.attrs?.['data-hqc-chat'] === '') ?? null : null; },
    appendChild(el) { this.children.push(el); for (const o of observers) if (o.target === root) o.callback([]); } };
  return root;
}

function browser({ hostname = 'highqualityclean.co.uk', local, session } = {}) {
  const localStorage = local ?? new MemoryStorage();
  const sessionStorage = session ?? new MemoryStorage();
  const dom = new FakeDom();
  const window = new EventTarget();
  // As CookiePreferences.astro does on page load, before the module runs.
  const read = () => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s?.version === 1 ? s : null; } catch { return null; } };
  const normalise = (v) => ({ necessary: true, analytics: v?.analytics === true, advertising: v?.advertising === true });
  window.hqcCookiePreferences = normalise(read());
  window.MutationObserver = class { constructor(cb) { this.callback = cb; } observe(target) { this.target = target === document.body ? 'body' : target; dom.observers.push(this); } };
  let define;
  window.customElements = { whenDefined: () => new Promise(r => { define = r; }) };
  const document = {
    body: { appendChild: (el) => { dom.nodes.push(el); dom.notify(); } },
    createElement: (tag) => dom.createElement(tag),
    querySelector: (sel) => sel === 'chat-widget' ? dom.nodes.find(n => n.tag === 'chat-widget') ?? null
      : sel === 'script[data-hqc-chat-loader]' ? dom.nodes.find(n => n.attrs?.['data-hqc-chat-loader'] === '') ?? null : null,
  };
  let reloads = 0;
  const location = { hostname, reload: () => { reloads++; } };
  const widget = startChatWidget({ window, document, location, localStorage, sessionStorage });
  // As CookiePreferences.astro savePreferences(): a failed save leaves every
  // non-essential category off in the page and still notifies listeners.
  const choose = (next) => {
    try { localStorage.setItem(KEY, JSON.stringify({ version: 1, ...normalise(next) })); window.hqcCookiePreferences = normalise(next); }
    catch { window.hqcCookiePreferences = normalise(null); }
    window.dispatchEvent(new Event('hqc:cookie-preferences-updated'));
  };
  const loaders = () => dom.nodes.filter(n => n.attrs?.['data-hqc-chat-loader'] === '');
  // The vendor creates <chat-widget>, defines it, then attaches a shadow root.
  const vendorMount = async ({ shadowLater = false } = {}) => {
    const el = dom.createElement('chat-widget');
    document.body.appendChild(el);
    define?.();
    await new Promise(r => setImmediate(r));
    const attachShadow = () => { el.shadowRoot = makeShadowRoot(dom.observers); dom.notify(); return el.shadowRoot; };
    return shadowLater ? attachShadow : attachShadow();
  };
  const reload = () => browser({ hostname, local: localStorage, session: sessionStorage });
  return { widget, window, dom, localStorage, sessionStorage, choose, loaders, vendorMount, reload, reloads: () => reloads };
}

const granted = () => new MemoryStorage({ [KEY]: JSON.stringify({ version: 1, necessary: true, ...all }) });

test('loads the verified HQC widget once after full consent on production', () => {
  const b = browser({ local: granted() });
  assert.equal(b.loaders().length, 1);
  assert.equal(b.loaders()[0].src, 'https://widgets.leadconnectorhq.com/loader.js');
  assert.equal(b.loaders()[0].attrs['data-widget-id'], CHAT_WIDGET_ID);
  assert.equal(CHAT_WIDGET_ID, '696e24618d6c38f8cfb1c78f');
  b.choose(all);
  assert.equal(b.loaders().length, 1);
});

test('previews, pages.dev and local builds never load the live widget', () => {
  for (const hostname of ['hqc-london.pages.dev', 'abc123.hqc-london.pages.dev', 'localhost', '127.0.0.1']) {
    const b = browser({ hostname, local: granted() });
    assert.equal(b.widget, null);
    assert.equal(b.loaders().length, 0);
  }
});

test('stays off without a choice, after rejection or with only one category', () => {
  assert.equal(browser().loaders().length, 0);
  for (const consent of [none, { analytics: true, advertising: false }, { analytics: false, advertising: true }]) {
    const local = new MemoryStorage({ [KEY]: JSON.stringify({ version: 1, ...consent }) });
    assert.equal(browser({ local }).loaders().length, 0);
  }
});

test('loads when consent is given later in the page', () => {
  const b = browser();
  b.choose(all);
  assert.equal(b.loaders().length, 1);
});

test('saved withdrawal clears chat storage, reloads, and stays off after reload', () => {
  const local = granted();
  local.setItem('v2_history_Hdye2dupQT03NHLQbGTd', 'x');
  local.setItem('lead-connecter-text-widget-input-values', 'y');
  local.setItem('hqc:attribution', 'keep');
  const b = browser({ local, session: new MemoryStorage({ 'lead-connecter-text-widget-i18n-keys.en-us': '{}' }) });
  b.choose({ analytics: true, advertising: false });
  assert.equal(b.reloads(), 1);
  assert.equal(local.getItem('v2_history_Hdye2dupQT03NHLQbGTd'), null);
  assert.equal(local.getItem('lead-connecter-text-widget-input-values'), null);
  assert.equal(local.getItem('hqc:attribution'), 'keep');
  assert.equal(b.sessionStorage.getItem('lead-connecter-text-widget-i18n-keys.en-us'), null);
  assert.equal(b.reload().loaders().length, 0);
});

test('withdrawal whose save throws stays off across reload (existing widget)', () => {
  const b = browser({ local: granted() });
  assert.equal(b.loaders().length, 1);
  b.localStorage.failWrites = true;
  b.choose(none);
  assert.equal(b.reloads(), 1);
  const after = b.reload();
  assert.equal(after.window.hqcCookiePreferences.analytics, false, 'the stale grant was removed');
  assert.equal(after.loaders().length, 0);
});

test('withdrawal whose save and removal both throw stays off via the tab marker', () => {
  const b = browser({ local: granted() });
  b.localStorage.failWrites = true;
  b.localStorage.failRemoves = true;
  b.choose(none);
  assert.equal(b.reloads(), 1);
  assert.equal(b.localStorage.getItem(KEY) !== null, true, 'the stale grant is still stored');
  const after = b.reload();
  assert.equal(after.window.hqcCookiePreferences.analytics, true, 'the banner script reads the stale grant');
  assert.equal(after.loaders().length, 0);
  // CookiePreferences notifies on page load before this module listens, so the
  // next notification is a real choice. Accepting while saving still fails
  // leaves every category off in the page and keeps the widget off.
  after.choose(all);
  assert.equal(after.loaders().length, 0, 'an unsaved acceptance does not lift the withdrawal');
});

test('when no withdrawal can be stored, the widget is removed in place without a reload', async () => {
  const b = browser({ local: granted() });
  await b.vendorMount();
  for (const s of [b.localStorage, b.sessionStorage]) { s.failWrites = true; s.failRemoves = true; }
  b.choose(none);
  assert.equal(b.reloads(), 0);
  assert.equal(b.dom.nodes.length, 0, 'loader and <chat-widget> removed');
  b.window.dispatchEvent(new Event('hqc:cookie-preferences-updated'));
  assert.equal(b.loaders().length, 0);
});

test('an unsaved withdrawal made before loading also survives reload', () => {
  const b = browser({ local: granted() });
  b.localStorage.failWrites = true;
  b.choose(none);
  assert.equal(b.reload().loaders().length, 0);
});

test('a later successful acceptance lifts an unsaved withdrawal', () => {
  const b = browser({ local: granted() });
  b.localStorage.failWrites = true;
  b.localStorage.failRemoves = true;
  b.choose(none);
  const after = b.reload();
  after.localStorage.failWrites = false;
  after.choose(all);
  assert.equal(after.loaders().length, 1);
});

test('without consent, stale chat storage is cleared and the page is not reloaded', () => {
  const b = browser({ local: new MemoryStorage({ 'v3_first_session_event_Hdye2dupQT03NHLQbGTd': 'x' }) });
  assert.equal(b.localStorage.getItem('v3_first_session_event_Hdye2dupQT03NHLQbGTd'), null);
  assert.equal(b.reloads(), 0);
});

test('chat storage matching is limited to LeadConnector keys', () => {
  assert.equal(chatStorageKey('v2_contact_session_Hdye2dupQT03NHLQbGTd_session_id'), true);
  assert.equal(chatStorageKey('hqc:cookie-preferences:v1'), false);
  assert.equal(chatStorageKey('hqc:chat-withdrawn'), false);
  assert.equal(chatStorageKey('ph_phc_posthog'), false);
});

test('phone style is applied however late the vendor mounts, and after re-renders', async () => {
  const b = browser({ local: granted() });
  // Simulate a mount long after load: no timers are involved, only observers.
  const attachShadow = await b.vendorMount({ shadowLater: true });
  const root = attachShadow();
  const styles = () => root.children.filter(c => c.attrs?.['data-hqc-chat'] === '');
  assert.equal(styles().length, 1);
  assert.match(styles()[0].textContent, /\.lc_text-widget--prompt \{ display: none !important; \}/);
  root.children = root.children.filter(c => !c.attrs);
  root.appendChild({ tag: 'div' });
  assert.equal(styles().length, 1, 'restyled after the vendor replaced its content');
  const source = await readFile(new URL('../src/scripts/chat-widget.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /setInterval|setTimeout/);
});

test('phones keep the launcher and hide only the automatic welcome card', async () => {
  const source = await readFile(new URL('../src/scripts/chat-widget.js', import.meta.url), 'utf8');
  assert.match(source, /@media \(max-width: 639px\) \{ \.lc_text-widget--prompt \{ display: none !important; \} \}/);
  assert.doesNotMatch(source, /lc_text-widget--bubble[^}]*display: none/);
  const css = await readFile(new URL('../src/styles/global.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /chat-widget\s*\{[^}]*display:\s*none/);
  const layout = await readFile(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  assert.match(layout, /<ChatWidget \/>/);
});
