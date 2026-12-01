import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startChatWidget, CHAT_WIDGET_ID, chatStorageKey } from '../src/scripts/chat-widget.js';

class MemoryStorage {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries)); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

function browser({ hostname = 'highqualityclean.co.uk', consent, stored = {} } = {}) {
  const window = new EventTarget();
  window.setInterval = () => 0;
  window.clearInterval = () => {};
  const localStorage = new MemoryStorage(stored);
  if (consent) localStorage.setItem('hqc:cookie-preferences:v1', JSON.stringify({ version: 1, necessary: true, ...consent }));
  const sessionStorage = new MemoryStorage({ 'lead-connecter-text-widget-i18n-keys.en-us': '{}' });
  const appended = [];
  const document = {
    body: { appendChild: (el) => appended.push(el) },
    createElement: (tag) => ({ tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
    querySelector: () => null,
  };
  let reloads = 0;
  const location = { hostname, reload: () => { reloads++; } };
  const widget = startChatWidget({ window, document, location, localStorage, sessionStorage });
  const choose = (next) => {
    localStorage.setItem('hqc:cookie-preferences:v1', JSON.stringify({ version: 1, necessary: true, ...next }));
    window.hqcCookiePreferences = { necessary: true, ...next };
    window.dispatchEvent(new Event('hqc:cookie-preferences-updated'));
  };
  const notify = () => window.dispatchEvent(new Event('hqc:cookie-preferences-updated'));
  const setPage = (next) => { window.hqcCookiePreferences = { necessary: true, ...next }; };
  return { widget, appended, localStorage, sessionStorage, choose, notify, setPage, reloads: () => reloads };
}

const all = { analytics: true, advertising: true };

test('loads the verified HQC widget once after full consent on production', () => {
  const b = browser({ consent: all });
  assert.equal(b.appended.length, 1);
  assert.equal(b.appended[0].src, 'https://widgets.leadconnectorhq.com/loader.js');
  assert.equal(b.appended[0].attrs['data-widget-id'], CHAT_WIDGET_ID);
  assert.equal(CHAT_WIDGET_ID, '696e24618d6c38f8cfb1c78f');
  b.choose(all);
  assert.equal(b.appended.length, 1);
});

test('previews, pages.dev and local builds never load the live widget', () => {
  for (const hostname of ['hqc-london.pages.dev', 'abc123.hqc-london.pages.dev', 'localhost', '127.0.0.1']) {
    const b = browser({ hostname, consent: all });
    assert.equal(b.widget, null);
    assert.equal(b.appended.length, 0);
  }
});

test('stays off without a choice, after rejection or with only one category', () => {
  assert.equal(browser().appended.length, 0);
  assert.equal(browser({ consent: { analytics: false, advertising: false } }).appended.length, 0);
  assert.equal(browser({ consent: { analytics: true, advertising: false } }).appended.length, 0);
  assert.equal(browser({ consent: { analytics: false, advertising: true } }).appended.length, 0);
});

test('loads when consent is given later in the page', () => {
  const b = browser();
  b.choose(all);
  assert.equal(b.appended.length, 1);
});

test('withdrawal clears chat storage and reloads to unload the widget', () => {
  const stored = { 'v2_history_Hdye2dupQT03NHLQbGTd': 'x', 'lead-connecter-text-widget-input-values': 'y', 'hqc:attribution': 'keep' };
  const b = browser({ consent: all, stored });
  b.choose({ analytics: true, advertising: false });
  assert.equal(b.reloads(), 1);
  assert.equal(b.localStorage.getItem('v2_history_Hdye2dupQT03NHLQbGTd'), null);
  assert.equal(b.localStorage.getItem('lead-connecter-text-widget-input-values'), null);
  assert.equal(b.localStorage.getItem('hqc:attribution'), 'keep');
  assert.equal(b.sessionStorage.length, 0);
});

test('without consent, stale chat storage is cleared and the page is not reloaded', () => {
  const b = browser({ stored: { 'v3_first_session_event_Hdye2dupQT03NHLQbGTd': 'x' } });
  assert.equal(b.localStorage.getItem('v3_first_session_event_Hdye2dupQT03NHLQbGTd'), null);
  assert.equal(b.reloads(), 0);
});

test('an unsaved rejection in the page overrides older saved consent', () => {
  const b = browser();
  b.localStorage.setItem('hqc:cookie-preferences:v1', JSON.stringify({ version: 1, ...all }));
  b.setPage({ analytics: false, advertising: false });
  b.notify();
  assert.equal(b.appended.length, 0);
});

test('chat storage matching is limited to LeadConnector keys', () => {
  assert.equal(chatStorageKey('v2_contact_session_Hdye2dupQT03NHLQbGTd_session_id'), true);
  assert.equal(chatStorageKey('hqc:cookie-preferences:v1'), false);
  assert.equal(chatStorageKey('ph_phc_posthog'), false);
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
