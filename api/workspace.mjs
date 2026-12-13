import { AdminError } from '../server/admin-auth.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { ensureNeonSchema, neonSql } from '../server/neon-db.mjs';
import { readJsonLimited } from '../server/request-body.mjs';
import { ensureCaktoSchema, getAccountPlan } from '../server/cakto-billing.mjs';
import { readNotificationSync, writeNotificationSync } from '../server/notification-sync.mjs';

const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
const emptyWorkspace = { leads: [], pipeline: undefined };

async function authenticate(request) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || (!origin && request.headers.get('sec-fetch-site') === 'cross-site')) {
    throw new AdminError(403, 'ACCESS_DENIED');
  }
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (!token || token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
  const claims = await verifyNeonToken(token);
  if (claims.role !== 'authenticated') throw new AdminError(403, 'ACCESS_DENIED');
  return claims;
}

async function readWorkspace(sql, uid) {
  const rows = await sql`SELECT data, version FROM sfl_workspaces WHERE user_id = ${uid} LIMIT 1`;
  return rows[0] ? { data: rows[0].data, version: rows[0].version } : { data: emptyWorkspace, version: 0 };
}

export async function GET(request) {
  try {
    const claims = await authenticate(request);
    if (new URL(request.url).searchParams.get('resource') === 'notifications') {
      return await readNotificationSync(claims);
    }
    const sql = await ensureNeonSchema();
    return Response.json(await readWorkspace(sql, claims.sub), { headers });
  } catch (error) {
    const status = error instanceof AdminError ? error.status : 503;
    return Response.json({ error: error instanceof AdminError ? error.code : 'NEON_UNAVAILABLE' }, { status, headers });
  }
}

export async function PATCH(request) {
  try {
    const claims = await authenticate(request);
    if (new URL(request.url).searchParams.get('resource') === 'notifications') {
      return await writeNotificationSync(request, claims);
    }
    const sql = await ensureCaktoSchema(await ensureNeonSchema());
    const body = await readJsonLimited(request, 400_000);
    const plan = await getAccountPlan(sql, claims);
    if (!plan.access) throw new AdminError(403, 'PLAN_REQUIRED');
    const patch = body?.patch;
    const version = body?.version;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !Number.isSafeInteger(version) || version < 0
      || Object.keys(patch).some((key) => !['leads', 'pipeline'].includes(key))
      || Buffer.byteLength(JSON.stringify(patch), 'utf8') > 350_000) throw new AdminError(400, 'INVALID_WORKSPACE_PATCH');
    if (Array.isArray(patch.leads)) {
      const current = await readWorkspace(sql, claims.sub);
      const existingCount = Array.isArray(current.data?.leads) ? current.data.leads.length : 0;
      if (patch.leads.length > plan.limits.crm && patch.leads.length > existingCount) {
        throw new AdminError(409, 'CRM_LIMIT_REACHED');
      }
    }
    if (Array.isArray(patch.pipeline) && patch.pipeline.length > plan.limits.pipeline) {
      throw new AdminError(409, 'PIPELINE_LIMIT_REACHED');
    }
    if (!Object.keys(patch).length) return Response.json(await readWorkspace(sql, claims.sub), { headers });
    const rows = await sql`
      INSERT INTO sfl_workspaces (user_id, data, version)
      VALUES (${claims.sub}, ${JSON.stringify(patch)}::jsonb, 1)
      ON CONFLICT (user_id) DO UPDATE SET
        data = sfl_workspaces.data || EXCLUDED.data,
        version = sfl_workspaces.version + 1,
        updated_at = now()
      WHERE sfl_workspaces.version = ${version}
      RETURNING data, version`;
    if (!rows.length) {
      const latest = await readWorkspace(sql, claims.sub);
      return Response.json({ error: 'WORKSPACE_CONFLICT', ...latest }, { status: 409, headers });
    }
    return Response.json({ data: rows[0].data, version: rows[0].version }, { headers });
  } catch (error) {
    const status = error instanceof AdminError ? error.status : error instanceof SyntaxError ? 400 : 503;
    return Response.json({ error: error instanceof AdminError ? error.code : error instanceof SyntaxError ? 'INVALID_JSON' : 'NEON_UNAVAILABLE' }, { status, headers });
  }
}
