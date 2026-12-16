import { AdminError } from '../server/admin-auth.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { neonSql, ensureNeonSchema } from '../server/neon-db.mjs';
import { ensureCaktoSchema } from '../server/cakto-billing.mjs';
import { cancelCaktoSubscriptions, CaktoCancelError } from '../server/cakto-cancel.mjs';
import { rememberTrialBeforeDelete } from '../server/trial-guard.mjs';

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

function errorResponse(error, status) {
  return Response.json({ error }, { status, headers });
}

export async function POST(request) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin)
    || (!origin && request.headers.get('sec-fetch-site') === 'cross-site')) {
    return errorResponse('ORIGIN_NOT_ALLOWED', 403);
  }

  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (!token || token.length > 8192) return errorResponse('AUTH_REQUIRED', 401);

  try {
    const claims = await verifyNeonToken(token);
    if (claims.role !== 'authenticated' || typeof claims.email !== 'string' || !claims.email.trim()) {
      return errorResponse('ACCESS_DENIED', 403);
    }

    const env = process.env;
    const projectId = env.DATABASE_NEON_PROJECT_ID;
    const branchId = env.NEON_BRANCH_ID;
    const apiKey = env.NEON_API_KEY;
    if (!projectId || !branchId || !apiKey) {
      return errorResponse('DELETE_ACCOUNT_NOT_CONFIGURED', 503);
    }

    const email = claims.email.trim().toLowerCase();
    const sql = await ensureCaktoSchema(await ensureNeonSchema(neonSql(env)));

    // A assinatura é cancelada antes de apagar qualquer coisa: se falhar, a conta fica como está.
    try {
      await cancelCaktoSubscriptions({ sql, email, emailVerified: claims.emailVerified === true, env });
    } catch (error) {
      if (error instanceof CaktoCancelError) return errorResponse(error.code, error.code === 'EMAIL_NOT_VERIFIED' ? 409 : 503);
      return errorResponse('SUBSCRIPTION_CANCEL_FAILED', 503);
    }

    // Include older Cakto events reachable through stored order IDs, plus all
    // events written after email_key was added to the event schema.
    try {
      await rememberTrialBeforeDelete(sql, email, claims.sub);
      await sql`
        WITH account_order_ids AS MATERIALIZED (
          SELECT id AS order_id
          FROM sfl_cakto_orders
          WHERE lower(customer_email) = ${email}
          UNION
          SELECT last_order_id AS order_id
          FROM sfl_cakto_subscriptions
          WHERE (lower(email_key) = ${email} OR user_id = ${claims.sub})
            AND last_order_id IS NOT NULL
        ),
        deleted_events AS (
          DELETE FROM sfl_cakto_events
          WHERE email_key = ${email}
            OR order_id IN (SELECT order_id FROM account_order_ids)
          RETURNING 1
        ),
        deleted_orders AS (
          DELETE FROM sfl_cakto_orders
          WHERE lower(customer_email) = ${email}
          RETURNING 1
        ),
        deleted_subscriptions AS (
          DELETE FROM sfl_cakto_subscriptions
          WHERE lower(email_key) = ${email}
            OR lower(customer_email) = ${email}
            OR user_id = ${claims.sub}
          RETURNING 1
        ),
        deleted_search_usage AS (
          DELETE FROM sfl_cakto_search_usage WHERE user_id = ${claims.sub} RETURNING 1
        ),
        deleted_search_seen AS (
          DELETE FROM sfl_search_seen WHERE user_id = ${claims.sub} RETURNING 1
        ),
        deleted_feedback AS (
          DELETE FROM sfl_user_feedback WHERE user_id = ${claims.sub} RETURNING 1
        ),
        deleted_notifications AS (
          DELETE FROM sfl_user_notifications WHERE user_id = ${claims.sub} RETURNING 1
        ),
        deleted_workspace AS (
          DELETE FROM sfl_workspaces WHERE user_id = ${claims.sub} RETURNING 1
        )
        SELECT
          (SELECT count(*) FROM deleted_events) AS events,
          (SELECT count(*) FROM deleted_orders) AS orders,
          (SELECT count(*) FROM deleted_subscriptions) AS subscriptions
      `;
    } catch {
      return errorResponse('ACCOUNT_DATA_DELETE_FAILED', 503);
    }

    let authResponse;
    try {
      const authUrl = new URL(
        `https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}/auth/users/${encodeURIComponent(claims.sub)}`,
      );
      authResponse = await fetch(authUrl, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
        cache: 'no-store',
      });
    } catch {
      return errorResponse('AUTH_ACCOUNT_DELETE_FAILED', 503);
    }

    if (!authResponse.ok && authResponse.status !== 404) {
      return errorResponse('AUTH_ACCOUNT_DELETE_FAILED', 503);
    }
    return Response.json({ deleted: true }, { headers });
  } catch (error) {
    const status = error instanceof AdminError ? error.status : 503;
    return errorResponse(error instanceof AdminError ? error.code : 'DELETE_ACCOUNT_UNAVAILABLE', status);
  }
}

export function GET() {
  return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
}
