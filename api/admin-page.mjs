import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { adminServices } from '../server/admin-firebase.mjs';
import { ADMIN_OWNER } from '../server/admin-auth.mjs';

const files = { 'index.html': ['../admin/index.html', 'text/html; charset=utf-8'], 'admin.css': ['../admin/admin.css', 'text/css; charset=utf-8'], 'admin.js': ['../admin/admin.js', 'text/javascript; charset=utf-8'] };
export async function GET(request) {
  const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; script-src 'self' https://www.gstatic.com https://apis.google.com; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self' https://*.googleapis.com https://*.firebaseapp.com; frame-src https://seachforleads.firebaseapp.com https://accounts.google.com https://apis.google.com; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'" };
  try {
    const deny = (reason) => {
      console.warn(JSON.stringify({ event: 'admin.page.denied', reason }));
      return new Response('Not Found', { status: 404, headers });
    };
    const cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)sfl_admin_session=([^;]+)/)?.[1];
    if (!cookie) return deny('session_missing');
    const { auth } = adminServices();
    let claims;
    try { claims = await auth.verifyIdToken(cookie, true); }
    catch (error) { return deny(error?.code === 'auth/id-token-revoked' ? 'session_revoked' : 'session_invalid'); }
    if (claims.uid !== ADMIN_OWNER.uid || claims.email !== ADMIN_OWNER.email || claims.email_verified !== true || claims.firebase?.sign_in_provider !== 'google.com') return deny('owner_claims_mismatch');
    const asset = new URL(request.url).searchParams.get('asset') || 'index.html';
    const file = files[asset];
    if (!file) return new Response('Not Found', { status: 404, headers });
    const content = await readFile(fileURLToPath(new URL(file[0], import.meta.url)));
    headers['Content-Type'] = file[1];
    return new Response(content, { headers });
  } catch { return new Response('Not Found', { status: 404, headers }); }
}
