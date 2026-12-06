import { AdminError } from '../server/admin-auth.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { ensureNeonSchema } from '../server/neon-db.mjs';
import { readJsonLimited } from '../server/request-body.mjs';

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

export async function POST(request) {
  try {
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin)
      || (!origin && request.headers.get('sec-fetch-site') === 'cross-site')) {
      throw new AdminError(403, 'ACCESS_DENIED');
    }

    const authorization = request.headers.get('authorization') || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token || token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
    const claims = await verifyNeonToken(token);
    if (claims.role !== 'authenticated') throw new AdminError(403, 'ACCESS_DENIED');

    if (!token || token.length > 8192 || token.trim() !== token || token.includes(' ')) throw new AdminError(401, 'AUTH_REQUIRED');
    const body = await readJsonLimited(request, 12_000);
    const kind = body?.kind;
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!['like', 'suggestion', 'bug'].includes(kind) || message.length > 2000
      || (kind !== 'like' && message.length < 10)) throw new AdminError(400, 'INVALID_FEEDBACK');

    const sql = await ensureNeonSchema();
    const recent = await sql`SELECT count(*)::int AS total FROM sfl_user_feedback
      WHERE user_id = ${claims.sub} AND created_at > now() - interval '1 hour'`;
    if (Number(recent[0]?.total || 0) >= 5) throw new AdminError(429, 'FEEDBACK_RATE_LIMITED');

    await sql`INSERT INTO sfl_user_feedback (user_id, kind, message)
      VALUES (${claims.sub}, ${kind}, ${message})`;
    return Response.json({ ok: true }, { status: 201, headers });
  } catch (error) {
    const expected = error instanceof AdminError;
    const status = expected ? error.status : 503;
    const code = expected ? error.code : 'FEEDBACK_UNAVAILABLE';
    return Response.json({ error: code }, { status, headers });
  }
}