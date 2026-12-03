import { verifyAccess } from './auth.mjs';
import { loadDashboard, parseRange } from './analytics.mjs';
import { SECURITY_HEADERS, renderDashboard, renderMessage } from './page.mjs';

const respond = (status, html, extra = {}) => new Response(html, { status, headers: { ...SECURITY_HEADERS, ...extra } });

// Authentication runs before routing, so unauthenticated callers learn nothing
// about which paths exist. The dashboard is the only route.
export async function handle(request, env = {}, deps = {}) {
  const access = await verifyAccess(request, env, deps);
  if (!access.ok) {
    if (access.status === 503) {
      return respond(503, renderMessage('Sign-in unavailable', 'The sign-in check is not available right now. Try again later.'));
    }
    return respond(403, renderMessage('Access denied', 'Sign in with an approved email address to see this dashboard.'));
  }
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return respond(405, renderMessage('Not allowed', 'This dashboard is read-only.'), { allow: 'GET, HEAD' });
  }
  if (url.pathname !== '/') return respond(404, renderMessage('Page not found', 'Go to the dashboard home page.'));

  const days = parseRange(request.url);
  const result = await loadDashboard(env, days, deps);
  const status = result.state === 'error' ? 502 : result.state === 'unconfigured' ? 503 : 200;
  const html = renderDashboard({ days, result, email: access.email });
  return respond(status, request.method === 'HEAD' ? null : html);
}

export default {
  fetch: (request, env) => handle(request, env),
};
