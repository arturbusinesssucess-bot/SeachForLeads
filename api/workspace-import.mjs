import { AdminError } from '../server/admin-auth.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { ensureNeonSchema } from '../server/neon-db.mjs';
import { readJsonLimited } from '../server/request-body.mjs';
import { ensureCaktoSchema, getAccountPlan } from '../server/cakto-billing.mjs';

export async function POST(request) {
  const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new AdminError(403, 'ACCESS_DENIED');
    const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
    if (!token || token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
    const claims = await verifyNeonToken(token);
    if (claims.role !== 'authenticated') throw new AdminError(403, 'ACCESS_DENIED');
    const body = await readJsonLimited(request, 400_000);
    if (typeof body?.email !== 'string' || body.email.trim().toLowerCase() !== claims.email.toLowerCase()) throw new AdminError(403, 'ACCESS_DENIED');
    const source = body.workspace;
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw new AdminError(400, 'INVALID_WORKSPACE');
    const workspace = {};
    if (Array.isArray(source.leads)) workspace.leads = source.leads;
    if (Array.isArray(source.pipeline)) workspace.pipeline = source.pipeline;
    if (!Object.keys(workspace).length || Buffer.byteLength(JSON.stringify(workspace), 'utf8') > 350_000) throw new AdminError(400, 'INVALID_WORKSPACE');
    const sql = await ensureCaktoSchema(await ensureNeonSchema());
    const plan = await getAccountPlan(sql, claims);
    if (!plan.access) throw new AdminError(403, 'PLAN_REQUIRED');
    if ((workspace.leads?.length || 0) > plan.limits.crm) throw new AdminError(409, 'CRM_LIMIT_REACHED');
    if ((workspace.pipeline?.length || 0) > plan.limits.pipeline) throw new AdminError(409, 'PIPELINE_LIMIT_REACHED');
    const rows = await sql`INSERT INTO sfl_workspaces (user_id, data, version)
      VALUES (${claims.sub}, ${JSON.stringify(workspace)}::jsonb, 1)
      ON CONFLICT (user_id) DO NOTHING RETURNING user_id`;
    return Response.json({ imported: rows.length > 0, alreadyPresent: rows.length === 0 }, { headers });
  } catch (error) {
    const status = error instanceof AdminError ? error.status : error instanceof SyntaxError ? 400 : 503;
    return Response.json({ error: error instanceof AdminError ? error.code : error instanceof SyntaxError ? 'INVALID_JSON' : 'NEON_UNAVAILABLE' }, { status, headers });
  }
}
