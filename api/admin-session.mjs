import { AdminError, ADMIN_OWNER } from '../server/admin-auth.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { readJsonLimited } from '../server/request-body.mjs';

export async function POST(request) {
  const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' };
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new AdminError(403, 'ACCESS_DENIED');
    const body = await readJsonLimited(request, 12_000);
    if (typeof body?.token !== 'string' || body.token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
    const claims = await verifyNeonToken(body.token);
    if (claims.email?.toLowerCase() !== ADMIN_OWNER.email || claims.emailVerified !== true || claims.role !== 'authenticated') throw new AdminError(403, 'ACCESS_DENIED');
    const responseHeaders = new Headers(headers);
    responseHeaders.append('Set-Cookie', `sfl_admin_session=${body.token}; Max-Age=900; Path=/admin; HttpOnly; Secure; SameSite=Strict`);
    responseHeaders.append('Set-Cookie', `sfl_admin_api=${body.token}; Max-Age=900; Path=/api; HttpOnly; Secure; SameSite=Strict`);
    console.info(JSON.stringify({ event: 'admin.session.issued' }));
    return Response.json({ ok: true }, { headers: responseHeaders });
  } catch (error) {
    const status = error instanceof AdminError ? error.status : 503;
    const code = error instanceof AdminError ? error.code : 'ADMIN_UNAVAILABLE';
    console.warn(JSON.stringify({ event: 'admin.session.rejected', code, status }));
    return Response.json({ error: code }, { status, headers });
  }
}
export async function DELETE(request) {
  const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
  if (request.headers.get('origin') !== new URL(request.url).origin) return new Response(null, { status: 403, headers });
  const responseHeaders = new Headers(headers);
  responseHeaders.append('Set-Cookie', 'sfl_admin_session=; Max-Age=0; Path=/admin; HttpOnly; Secure; SameSite=Strict');
  responseHeaders.append('Set-Cookie', 'sfl_admin_api=; Max-Age=0; Path=/api; HttpOnly; Secure; SameSite=Strict');
  return new Response(null, { status: 204, headers: responseHeaders });
}
