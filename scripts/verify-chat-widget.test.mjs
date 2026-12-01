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
  window.setTimeout = (fn, ms) => setTimeout(fn, ms);
  window.clearTimeout = (id) => clearTimeout(id);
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
  // The vendor inserts <chat-widget> (a real body mutation), defines it, and
  // attaches its shadow root later. Attaching a shadow root is not a DOM
  // mutation, so nothing is notified when it happens.
  const vendorMount = async ({ shadowAfterMs = 0 } = {}) => {
    const el = dom.createElement('chat-widget');
    document.body.appendChild(el);
    define?.();
    await new Promise(r => setTimeout(r, shadowAfterMs));
    el.shadowRoot = makeShadowRoot(dom.observers);
    return el;
  };
  // Another tab writes the shared preferences and the browser fires 'storage'.
  const storageEvent = () => { const e = new Event('storage'); e.key = KEY; window.dispatchEvent(e); };
  const reload = () => browser({ hostname, local: localStorage, session: sessionStorage });
  return { widget, window, dom, localStorage, sessionStorage, choose, loaders, vendorMount, storageEvent, reload, reloads: () => reloads };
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

test('accepting in tab B loads the widget in tab A without touching the shared grant', () => {
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  const a = browser({ local, session: new MemoryStorage() });
  const b = browser({ local, session });
  assert.equal(a.window.hqcCookiePreferences.analytics, false, 'tab A has a stale in-page copy');
  b.choose(all);
  a.storageEvent();
  assert.notEqual(local.getItem(KEY), null, 'tab A did not delete the grant saved in tab B');
  assert.equal(JSON.parse(local.getItem(KEY)).advertising, true);
  assert.equal(a.loaders().length, 1);
  assert.equal(b.loaders().length, 1);
});

test('withdrawing in tab B reloads tab A without writing preferences', () => {
  const local = granted();
  const a = browser({ local, session: new MemoryStorage() });
  const b = browser({ local, session: new MemoryStorage() });
  b.choose(none);
  const saved = local.getItem(KEY);
  a.storageEvent();
  assert.equal(a.reloads(), 1);
  assert.equal(local.getItem(KEY), saved, 'tab A left the saved choice unchanged');
});

test('page load and storage sync never write the shared preferences', () => {
  const local = granted();
  local.failWrites = true;
  local.failRemoves = true;
  const a = browser({ local });
  a.window.hqcCookiePreferences = { necessary: true, analytics: false, advertising: false };
  a.storageEvent();
  assert.equal(a.loaders().length, 1, 'stored grant counts; the stale in-page copy is ignored');
  assert.equal(a.reloads(), 0);
});

test('after an in-place teardown, a successful re-acceptance reloads cleanly', async () => {
  const b = browser({ local: granted() });
  await b.vendorMount();
  for (const s of [b.localStorage, b.sessionStorage]) { s.failWrites = true; s.failRemoves = true; }
  b.choose(none);
  assert.equal(b.dom.nodes.length, 0);
  for (const s of [b.localStorage, b.sessionStorage]) { s.failWrites = false; s.failRemoves = false; }
  b.choose(all);
  assert.equal(b.reloads(), 1, 'reloads to start the widget cleanly');
  assert.equal(b.reload().loaders().length, 1);
});

test('after an in-place teardown, another tab accepting also reloads cleanly', async () => {
  const b = browser({ local: granted() });
  await b.vendorMount();
  for (const s of [b.localStorage, b.sessionStorage]) { s.failWrites = true; s.failRemoves = true; }
  b.choose(none);
  for (const s of [b.localStorage, b.sessionStorage]) { s.failWrites = false; s.failRemoves = false; }
  b.localStorage.setItem(KEY, JSON.stringify({ version: 1, necessary: true, ...all }));
  b.storageEvent();
  assert.equal(b.reloads(), 1);
});

test('chat storage matching is limited to LeadConnector keys', () => {
  assert.equal(chatStorageKey('v2_contact_session_Hdye2dupQT03NHLQbGTd_session_id'), true);
  assert.equal(chatStorageKey('hqc:cookie-preferences:v1'), false);
  assert.equal(chatStorageKey('hqc:chat-withdrawn'), false);
  assert.equal(chatStorageKey('ph_phc_posthog'), false);
});

const waitFor = async (check, ms = 5000) => { const end = Date.now() + ms; while (!check()) { if (Date.now() > end) return false; await new Promise(r => setTimeout(r, 20)); } return true; };
const styleCount = (el) => el?.shadowRoot?.children.filter(c => c.attrs?.['data-hqc-chat'] === '').length ?? 0;

test('phone style is applied when the shadow root attaches well after insertion', async () => {
  const b = browser({ local: granted() });
  const el = await b.vendorMount({ shadowAfterMs: 1200 });
  assert.equal(await waitFor(() => styleCount(el) === 1), true, 'retry found the late shadow root');
  assert.match(el.shadowRoot.children[0].textContent, /\.lc_text-widget--prompt \{ display: none !important; \}/);
  // The vendor re-renders its shadow content.
  el.shadowRoot.children = [];
  el.shadowRoot.appendChild({ tag: 'div' });
  assert.equal(styleCount(el), 1, 'restyled after a re-render');
});

test('a replaced widget element is restyled too', async () => {
  const b = browser({ local: granted() });
  const first = await b.vendorMount();
  assert.equal(await waitFor(() => styleCount(first) === 1), true);
  first.remove();
  const second = await b.vendorMount({ shadowAfterMs: 600 });
  assert.equal(await waitFor(() => styleCount(second) === 1), true);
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

// ---------------------------------------------------------------------------
// Two tabs running the real CookiePreferences.astro handlers, with browser
// storage semantics: a 'storage' event reaches other tabs only when a value
// actually changes, and never the tab that wrote it. Cross-tab messages use
// Node's real BroadcastChannel.
// ---------------------------------------------------------------------------
import vm from 'node:vm';

const bannerScript = (await readFile(new URL('../src/components/CookiePreferences.astro', import.meta.url), 'utf8'))
  .match(/<script is:inline>([\s\S]*?)<\/script>/)[1];

class SharedLocalStorage {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries)); this.tabs = new Set(); this.failWrites = false; this.failRemoves = false; }
  view(tab) {
    const shared = this;
    this.tabs.add(tab);
    return {
      get length() { return shared.map.size; },
      key: (i) => [...shared.map.keys()][i] ?? null,
      getItem: (k) => (shared.map.has(k) ? shared.map.get(k) : null),
      setItem: (k, v) => {
        if (shared.failWrites) throw new Error('QuotaExceededError');
        const old = shared.map.has(k) ? shared.map.get(k) : null;
        shared.map.set(k, String(v));
        if (old !== String(v)) shared.emit(tab, k);
      },
      removeItem: (k) => {
        if (shared.failRemoves) throw new Error('SecurityError');
        if (!shared.map.has(k)) return;
        shared.map.delete(k);
        shared.emit(tab, k);
      },
    };
  }
  emit(from, key) {
    for (const tab of this.tabs) {
      if (tab === from || tab.closed) continue;
      const event = new Event('storage');
      event.key = key;
      tab.window.dispatchEvent(event);
    }
  }
}

const channels = new Set();
class TrackedChannel extends BroadcastChannel {
  constructor(name) { super(name); channels.add(this); }
}
test.after(() => { for (const c of channels) c.close(); });

class FakeElement extends EventTarget {
  constructor(id) { super(); this.id = id; this.hidden = false; this.textContent = ''; }
  click() { this.dispatchEvent(new Event('click')); }
  focus() {}
}
class FakeInput extends FakeElement { constructor(id) { super(id); this.checked = false; } }
class FakeDialog extends FakeElement {
  constructor(id) { super(id); this.open = false; }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatchEvent(new Event('close')); }
}

function openTab(shared, session = new MemoryStorage()) {
  const tab = { closed: false, reloads: 0 };
  const window = new EventTarget();
  tab.window = window;
  const localStorage = shared.view(tab);
  window.localStorage = localStorage;
  window.sessionStorage = session;
  window.BroadcastChannel = TrackedChannel;
  window.setTimeout = (fn, ms) => setTimeout(fn, ms);
  window.clearTimeout = (id) => clearTimeout(id);
  const nodes = [];
  const ids = ['hqc-cookie-banner', 'hqc-cookie-banner-status', 'hqc-cookie-dialog-status', 'hqc-cookie-accept-all', 'hqc-cookie-reject-all',
    'hqc-cookie-manage', 'hqc-cookie-close', 'hqc-cookie-save', 'hqc-cookie-dialog-reject', 'hqc-cookie-dialog-accept'];
  const elements = Object.fromEntries(ids.map(id => [id, new FakeElement(id)]));
  elements['hqc-cookie-preferences'] = new FakeDialog('hqc-cookie-preferences');
  elements['hqc-cookie-analytics'] = new FakeInput('hqc-cookie-analytics');
  elements['hqc-cookie-advertising'] = new FakeInput('hqc-cookie-advertising');
  const document = new EventTarget();
  Object.assign(document, {
    activeElement: null,
    getElementById: (id) => elements[id] ?? null,
    body: { appendChild: (el) => nodes.push(el) },
    createElement: (tag) => ({ tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() { nodes.splice(nodes.indexOf(this), 1); } }),
    querySelector: (sel) => sel === 'chat-widget' ? nodes.find(n => n.tag === 'chat-widget') ?? null
      : sel === 'script[data-hqc-chat-loader]' ? nodes.find(n => n.attrs?.['data-hqc-chat-loader'] === '') ?? null : null,
  });
  // CookiePreferences.astro runs first, as an inline script in the page.
  vm.runInNewContext(bannerScript, { window, document, CustomEvent, HTMLElement: FakeElement, HTMLInputElement: FakeInput, HTMLDialogElement: FakeDialog, Element: FakeElement });
  const location = { hostname: 'highqualityclean.co.uk', reload: () => { tab.reloads++; } };
  startChatWidget({ window, document, location, localStorage, sessionStorage: session });
  tab.click = (id) => elements[id].click();
  tab.loaders = () => nodes.filter(n => n.attrs?.['data-hqc-chat-loader'] === '');
  tab.mountWidget = () => nodes.push({ tag: 'chat-widget', attrs: {}, remove() { nodes.splice(nodes.indexOf(this), 1); } });
  tab.nodes = nodes;
  tab.session = session;
  tab.reload = () => { tab.closed = true; return openTab(shared, session); };
  return tab;
}
const tick = () => new Promise(r => setTimeout(r, 30));
const grantJson = JSON.stringify({ version: 1, necessary: true, ...all });

test('real buttons: accepting again in tab B with the same saved JSON restores a withdrawn tab A', async () => {
  const shared = new SharedLocalStorage({ [KEY]: grantJson });
  let a = openTab(shared);
  const b = openTab(shared);
  assert.equal(a.loaders().length, 1);
  // Tab A rejects while the browser refuses to change local storage at all.
  shared.failWrites = true;
  shared.failRemoves = true;
  a.click('hqc-cookie-reject-all');
  assert.equal(a.reloads, 1, 'tab A reloads with its tab marker set');
  a = a.reload();
  assert.equal(shared.map.get(KEY), grantJson, 'the stale grant is still stored');
  assert.equal(a.loaders().length, 0, 'the reloaded tab stays off');
  // Storage works again; tab B clicks Accept All, writing identical JSON.
  shared.failWrites = false;
  shared.failRemoves = false;
  let storageEvents = 0;
  a.window.addEventListener('storage', () => storageEvents++);
  b.click('hqc-cookie-accept-all');
  await tick();
  assert.equal(storageEvents, 0, 'no storage event for an unchanged value');
  assert.equal(a.loaders().length, 1, 'tab A loads after the channel message');
  assert.equal(a.session.getItem('hqc:chat-withdrawn'), null);
});

test('real buttons: same-value acceptance in tab B reloads a torn-down tab A cleanly', async () => {
  const shared = new SharedLocalStorage({ [KEY]: grantJson });
  const sessionA = new MemoryStorage();
  const a = openTab(shared, sessionA);
  const b = openTab(shared);
  a.mountWidget();
  shared.failWrites = true;
  shared.failRemoves = true;
  sessionA.failWrites = true;
  a.click('hqc-cookie-reject-all');
  assert.equal(a.reloads, 0);
  assert.equal(a.nodes.length, 0, 'tab A removed the widget in place');
  shared.failWrites = false;
  shared.failRemoves = false;
  sessionA.failWrites = false;
  b.click('hqc-cookie-accept-all');
  await tick();
  assert.equal(a.reloads, 1, 'tab A reloads to start the widget cleanly');
  assert.equal(a.reload().loaders().length, 1);
});

test('real buttons: an unsaved acceptance sends no channel message', async () => {
  const shared = new SharedLocalStorage({ [KEY]: JSON.stringify({ version: 1, necessary: true, ...none }) });
  const a = openTab(shared);
  const b = openTab(shared);
  shared.failWrites = true;
  b.click('hqc-cookie-accept-all');
  await tick();
  assert.equal(a.loaders().length, 0);
  assert.equal(b.loaders().length, 0);
});

test('real buttons: withdrawing in tab B reloads tab A and writes nothing from tab A', async () => {
  const shared = new SharedLocalStorage({ [KEY]: grantJson });
  const a = openTab(shared);
  const b = openTab(shared);
  b.click('hqc-cookie-reject-all');
  const saved = shared.map.get(KEY);
  await tick();
  assert.equal(a.reloads, 1);
  assert.equal(shared.map.get(KEY), saved);
});
