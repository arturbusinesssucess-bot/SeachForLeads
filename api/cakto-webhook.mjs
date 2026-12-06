import { neonSql } from '../server/neon-db.mjs';
import { ensureCaktoSchema, processCaktoWebhook, verifyCaktoSignature } from '../server/cakto-billing.mjs';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export async function POST(request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return Response.json({ error: 'INVALID_CONTENT_TYPE' }, { status: 415, headers });
  }
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > 1_000_000) return Response.json({ error: 'PAYLOAD_TOO_LARGE' }, { status: 413, headers });
  const rawBody = Buffer.from(await request.arrayBuffer());
  if (!rawBody.length || rawBody.length > 1_000_000) return Response.json({ error: 'INVALID_PAYLOAD_SIZE' }, { status: 413, headers });

  const secret = process.env.CAKTO_WEBHOOK_SECRET;
  const timestamp = request.headers.get('x-cakto-timestamp') || '';
  const signature = request.headers.get('x-cakto-signature') || '';
  if (!verifyCaktoSignature(rawBody, timestamp, signature, secret)) {
    return Response.json({ error: 'INVALID_SIGNATURE' }, { status: 401, headers });
  }

  let payload;
  try { payload = JSON.parse(rawBody.toString('utf8')); }
  catch { return Response.json({ error: 'INVALID_JSON' }, { status: 400, headers }); }
  if (payload?.secret !== secret || typeof payload?.event !== 'string') {
    return Response.json({ error: 'INVALID_WEBHOOK_ENVELOPE' }, { status: 401, headers });
  }

  try {
    const sql = await ensureCaktoSchema(neonSql());
    const result = await processCaktoWebhook(payload, sql);
    return Response.json(result, { status: 200, headers });
  } catch (error) {
    console.error('Cakto webhook processing failed:', error?.name || 'Error');
    return Response.json({ error: 'WEBHOOK_PROCESSING_FAILED' }, { status: 503, headers });
  }
}

