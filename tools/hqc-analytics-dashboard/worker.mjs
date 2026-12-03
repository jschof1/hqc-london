import { CLEAR_COOKIE, signIn, verifySession } from './auth.mjs';
import { loadDashboard, parseRange } from './analytics.mjs';
import { SECURITY_HEADERS, SIGNIN_SCRIPT, renderDashboard, renderMessage, renderSignIn } from './page.mjs';

const respond = (status, html, extra = {}) => new Response(html, { status, headers: { ...SECURITY_HEADERS, ...extra } });
const unavailable = () => respond(503, renderMessage('Sign-in unavailable', 'The sign-in check is not available right now. Try again later.'));
const badLink = () => respond(403, renderMessage('That sign-in link doesn’t work', 'It may have been replaced. Ask UK Trade Leads for a new link.'));
const MAX_FORM_BYTES = 512;

let scriptHash;
async function signInPolicy() {
  if (!scriptHash) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SIGNIN_SCRIPT)));
    scriptHash = btoa(String.fromCharCode(...digest));
  }
  return SECURITY_HEADERS['content-security-policy'].replace("default-src 'none';", `default-src 'none'; script-src 'sha256-${scriptHash}';`);
}

// A form post from this site's own page. Modern browsers send Sec-Fetch-Site;
// older ones fall back to Origin. Anything else (another site, a script with no
// browser headers) is refused, so no other site can sign someone in or out.
function sameOrigin(request, url) {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  return request.headers.get('origin') === url.origin;
}

// Reads at most MAX_FORM_BYTES of the body, stopping early, so a large or
// endless request cannot make the Worker hold it in memory.
async function formKey(request) {
  const type = request.headers.get('content-type') ?? '';
  if (!type.startsWith('application/x-www-form-urlencoded') || !request.body) return '';
  if (Number(request.headers.get('content-length') ?? 0) > MAX_FORM_BYTES) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_FORM_BYTES) {
      await reader.cancel().catch(() => {});
      return '';
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new URLSearchParams(new TextDecoder().decode(bytes)).get('key') ?? '';
}

// Only the sign-in and sign-out routes answer without a session. Everything
// else is checked before routing, so signed-out callers learn nothing about
// which paths exist. The dashboard is the only other route.
export async function handle(request, env = {}, deps = {}) {
  const url = new URL(request.url);

  if (url.pathname === '/signin') {
    if (request.method === 'GET') {
      // Referrer policy same-origin lets the form post carry Origin for browsers without Sec-Fetch-Site.
      return respond(200, renderSignIn(), { 'content-security-policy': await signInPolicy(), 'referrer-policy': 'same-origin' });
    }
    if (request.method !== 'POST' || !sameOrigin(request, url)) return badLink();
    const result = await signIn(await formKey(request), env, deps);
    if (result.ok) return respond(303, null, { location: '/', 'set-cookie': result.cookie });
    return result.status === 503 ? unavailable() : badLink();
  }
  if (url.pathname === '/signout') {
    if (request.method !== 'POST' || !sameOrigin(request, url)) {
      return respond(405, renderMessage('Not allowed', 'Use the Sign out button on the dashboard.'), { allow: 'POST' });
    }
    return respond(200, renderMessage('Signed out', 'Open your sign-in link to see the dashboard again.'), { 'set-cookie': CLEAR_COOKIE });
  }

  const session = await verifySession(request, env, deps);
  if (!session.ok) {
    if (session.status === 503) return unavailable();
    return respond(403, renderMessage('Sign in to see this dashboard', 'Open the personal sign-in link you were sent.'));
  }
  const renew = session.renew ? { 'set-cookie': session.renew } : {};
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return respond(405, renderMessage('Not allowed', 'This dashboard is read-only.'), { allow: 'GET, HEAD' });
  }
  if (url.pathname !== '/') return respond(404, renderMessage('Page not found', 'Go to the dashboard home page.'));

  const days = parseRange(request.url);
  const result = await loadDashboard(env, days, deps);
  const status = result.state === 'error' ? 502 : result.state === 'unconfigured' ? 503 : 200;
  const html = renderDashboard({ days, result, email: session.email });
  // same-origin (the page has no outside links) lets the Sign out form carry Origin for browsers without Sec-Fetch-Site.
  return respond(status, request.method === 'HEAD' ? null : html, { ...renew, 'referrer-policy': 'same-origin' });
}

export default {
  fetch: (request, env) => handle(request, env),
};
