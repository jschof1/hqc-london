import { CLEAR_COOKIE, signIn, verifySession } from './auth.mjs';
import { loadDashboard, parseRange } from './analytics.mjs';
import { SECURITY_HEADERS, renderDashboard, renderMessage } from './page.mjs';

const respond = (status, html, extra = {}) => new Response(html, { status, headers: { ...SECURITY_HEADERS, ...extra } });
const unavailable = () => respond(503, renderMessage('Sign-in unavailable', 'The sign-in check is not available right now. Try again later.'));
const SIGNIN_PATH = /^\/signin\/([^/]*)$/;

// Only the sign-in and sign-out routes answer without a session. Everything
// else is checked before routing, so signed-out callers learn nothing about
// which paths exist. The dashboard is the only other route.
export async function handle(request, env = {}, deps = {}) {
  const url = new URL(request.url);

  const link = url.pathname.match(SIGNIN_PATH);
  if (link) {
    const result = request.method === 'GET' ? await signIn(link[1], env, deps) : { ok: false, status: 403 };
    if (result.ok) return respond(303, null, { location: '/', 'set-cookie': result.cookie });
    if (result.status === 503) return unavailable();
    return respond(403, renderMessage('That sign-in link doesn’t work', 'It may have been replaced. Ask UK Trade Leads for a new link.'));
  }
  if (url.pathname === '/signout') {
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
  return respond(status, request.method === 'HEAD' ? null : html, renew);
}

export default {
  fetch: (request, env) => handle(request, env),
};
