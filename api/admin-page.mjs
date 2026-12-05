import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { ADMIN_OWNER } from '../server/admin-auth.mjs';

const files = {
  'index.html': ['../admin/index.html', 'text/html; charset=utf-8'],
  'admin.css': ['../admin/admin.css', 'text/css; charset=utf-8'],
  'admin.js': ['../admin/admin.js', 'text/javascript; charset=utf-8'],
};

function returnToApp(request) {
  const requestUrl = new URL(request.url);
  const fallback = new URL('/', requestUrl.origin);
  const rawTarget = request.headers.get('cookie')?.match(/(?:^|;\s*)sfl_return_to=([^;]+)/)?.[1];
  if (rawTarget) {
    try {
      const target = new URL(decodeURIComponent(rawTarget), requestUrl.origin);
      if (target.origin === requestUrl.origin && !/^\/(?:admin|api\/admin)(?:\/|$)/.test(target.pathname)) {
        fallback.pathname = target.pathname;
        fallback.search = target.search;
        fallback.hash = target.hash;
      }
    } catch { /* Ignore malformed return cookies and go to the app root. */ }
  }
  return new Response(null, { status: 303, headers: { Location: fallback.pathname + fallback.search + fallback.hash, 'Cache-Control': 'private, no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } });
}

function securityHeaders() {
  return {
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'",
  };
}

export function createAdminPageHandler({ verifyToken = verifyNeonToken, readAsset = (file) => readFile(fileURLToPath(new URL(file[0], import.meta.url))) } = {}) {
  return async function GET(request) {
    const headers = securityHeaders();
    const deny = (reason) => {
      console.warn(JSON.stringify({ event: 'admin.page.denied', reason }));
      return returnToApp(request);
    };
    const cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)sfl_admin_session=([^;]+)/)?.[1];
    if (!cookie) return deny('session_missing');

    let claims;
    try {
      claims = await verifyToken(cookie);
    } catch (error) {
      return deny(error?.code === 'AUTH_INVALID' ? 'session_invalid' : 'auth_unavailable');
    }
    if (claims.email?.toLowerCase() !== ADMIN_OWNER.email || claims.emailVerified !== true || claims.role !== 'authenticated') {
      return deny('owner_claims_mismatch');
    }

    const asset = new URL(request.url).searchParams.get('asset') || 'index.html';
    const file = files[asset];
    if (!file) return new Response('Not Found', { status: 404, headers });
    try {
      const content = await readAsset(file);
      headers['Content-Type'] = file[1];
      return new Response(content, { headers });
    } catch {
      console.error(JSON.stringify({ event: 'admin.page.asset_unavailable', asset }));
      return new Response('Admin unavailable', { status: 503, headers });
    }
  };
}

export const GET = createAdminPageHandler();

