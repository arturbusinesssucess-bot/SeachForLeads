import { neonSql } from '../server/neon-db.mjs';
import { AdminError } from '../server/admin-auth.mjs';
import { readBytesLimited } from '../server/request-body.mjs';
import { ensureCaktoSchema, processCaktoWebhook, verifyCaktoSignature } from '../server/cakto-billing.mjs';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export async function POST(request) {
  let rawBody;
  try {
    rawBody = Buffer.from(await readBytesLimited(request, 1_000_000, { json: true }));
  } catch (error) {
    const status = error instanceof AdminError ? error.status : 400;
    const code = error instanceof AdminError ? error.code : 'INVALID_PAYLOAD';
    return Response.json({ error: code }, { status, headers });
  }
  if (!rawBody.length) return Response.json({ error: 'INVALID_PAYLOAD_SIZE' }, { status: 413, headers });

  const secret = process.env.CAKTO_WEBHOOK_SECRET;
  const timestamp = request.headers.get('x-cakto-timestamp') || '';
  const signature = request.headers.get('x-cakto-signature') || '';
  if (!verifyCaktoSignature(rawBody, timestamp, signature, secret)) {
    return Response.json({ error: 'INVALID_SIGNATURE' }, { status: 401, headers });
  }

  let payload;
  try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(rawBody)); }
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

