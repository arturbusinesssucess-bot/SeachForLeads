import { getAuthBase } from '../server/neon-auth.mjs';
import { AdminError } from '../server/admin-auth.mjs';

export async function GET() {
  const headers = { 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' };
  try { return Response.json({ authBaseUrl: getAuthBase() }, { headers }); }
  catch (error) { return Response.json({ error: error instanceof AdminError ? error.code : 'NEON_AUTH_NOT_CONFIGURED' }, { status: error.status || 503, headers }); }
}
