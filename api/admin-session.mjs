import { authenticateAdmin, AdminError } from '../server/admin-auth.mjs';
import { adminServices } from '../server/admin-firebase.mjs';

export async function POST(request) {
  const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' };
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new AdminError(403, 'ACCESS_DENIED');
    const body = await request.json();
    if (typeof body.token !== 'string' || body.token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
    const services = adminServices();
    const authRequest = new Request(request.url, { headers: { authorization: `Bearer ${body.token}` } });
    await authenticateAdmin(authRequest, services.auth);
    const cookie = await services.auth.createSessionCookie(body.token, { expiresIn: 15 * 60 * 1000 });
    headers['Set-Cookie'] = `sfl_admin_session=${cookie}; Max-Age=900; Path=/admin; HttpOnly; Secure; SameSite=Strict`;
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    const status = error instanceof AdminError ? error.status : 503;
    return Response.json({ error: error instanceof AdminError ? error.code : 'ADMIN_UNAVAILABLE' }, { status, headers });
  }
}
