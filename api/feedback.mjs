import { AdminError } from '../server/admin-auth.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { ensureNeonSchema } from '../server/neon-db.mjs';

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

    const token = request.headers.get('authorization')?.match(/^Bearer ([^\\s]+)$/)?.[1];
    if (!token || token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
    const claims = await verifyNeonToken(token);
    if (claims.role !== 'authenticated') throw new AdminError(403, 'ACCESS_DENIED');

    const length = Number(request.headers.get('content-length') || 0);
    if (length > 12_000) throw new AdminError(413, 'PAYLOAD_TOO_LARGE');
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 12_000) throw new AdminError(413, 'PAYLOAD_TOO_LARGE');
    let body;
    try { body = JSON.parse(raw); } catch { throw new AdminError(400, 'INVALID_JSON'); }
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