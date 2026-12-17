import { ensureCaktoSchema } from './cakto-billing.mjs';
import { cancelCaktoSubscriptions, CaktoCancelError } from './cakto-cancel.mjs';
import { rememberTrialBeforeDelete } from './trial-guard.mjs';

export class AccountDeleteError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

/**
 * Apaga uma conta inteira: cancela a assinatura na Cakto, apaga os dados do app
 * e por último o login no Neon Auth. Usado pelo próprio usuário e pelo admin.
 */
export async function deleteAccount({ sql, env = process.env, userId, email, emailVerified, fetchImpl = fetch }) {
  const projectId = env.DATABASE_NEON_PROJECT_ID;
  const branchId = env.NEON_BRANCH_ID;
  const apiKey = env.NEON_API_KEY;
  if (!projectId || !branchId || !apiKey) throw new AccountDeleteError('DELETE_ACCOUNT_NOT_CONFIGURED', 503);
  if (typeof userId !== 'string' || !userId || typeof email !== 'string' || !email.trim()) throw new AccountDeleteError('ACCESS_DENIED', 403);
  const key = email.trim().toLowerCase();
  sql = await ensureCaktoSchema(sql);

  // A assinatura é cancelada antes de apagar qualquer coisa: se falhar, a conta fica como está.
  try {
    await cancelCaktoSubscriptions({ sql, email: key, emailVerified: emailVerified === true, env, fetchImpl });
  } catch (error) {
    if (error instanceof CaktoCancelError) throw new AccountDeleteError(error.code, error.code === 'EMAIL_NOT_VERIFIED' ? 409 : 503);
    throw new AccountDeleteError('SUBSCRIPTION_CANCEL_FAILED', 503);
  }

  // Include older Cakto events reachable through stored order IDs, plus all
  // events written after email_key was added to the event schema.
  try {
    await rememberTrialBeforeDelete(sql, key, userId);
    await sql`
      WITH account_order_ids AS MATERIALIZED (
        SELECT id AS order_id
        FROM sfl_cakto_orders
        WHERE lower(customer_email) = ${key}
        UNION
        SELECT last_order_id AS order_id
        FROM sfl_cakto_subscriptions
        WHERE (lower(email_key) = ${key} OR user_id = ${userId})
          AND last_order_id IS NOT NULL
      ),
      deleted_events AS (
        DELETE FROM sfl_cakto_events
        WHERE email_key = ${key}
          OR order_id IN (SELECT order_id FROM account_order_ids)
        RETURNING 1
      ),
      deleted_orders AS (
        DELETE FROM sfl_cakto_orders
        WHERE lower(customer_email) = ${key}
        RETURNING 1
      ),
      deleted_subscriptions AS (
        DELETE FROM sfl_cakto_subscriptions
        WHERE lower(email_key) = ${key}
          OR lower(customer_email) = ${key}
          OR user_id = ${userId}
        RETURNING 1
      ),
      deleted_search_usage AS (
        DELETE FROM sfl_cakto_search_usage WHERE user_id = ${userId} RETURNING 1
      ),
      deleted_search_seen AS (
        DELETE FROM sfl_search_seen WHERE user_id = ${userId} RETURNING 1
      ),
      deleted_feedback AS (
        DELETE FROM sfl_user_feedback WHERE user_id = ${userId} RETURNING 1
      ),
      deleted_notifications AS (
        DELETE FROM sfl_user_notifications WHERE user_id = ${userId} RETURNING 1
      ),
      deleted_workspace AS (
        DELETE FROM sfl_workspaces WHERE user_id = ${userId} RETURNING 1
      )
      SELECT
        (SELECT count(*) FROM deleted_events) AS events,
        (SELECT count(*) FROM deleted_orders) AS orders,
        (SELECT count(*) FROM deleted_subscriptions) AS subscriptions
    `;
  } catch {
    throw new AccountDeleteError('ACCOUNT_DATA_DELETE_FAILED', 503);
  }

  let authResponse;
  try {
    const authUrl = new URL(
      `https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}/auth/users/${encodeURIComponent(userId)}`,
    );
    authResponse = await fetchImpl(authUrl, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
  } catch {
    throw new AccountDeleteError('AUTH_ACCOUNT_DELETE_FAILED', 503);
  }
  if (!authResponse.ok && authResponse.status !== 404) throw new AccountDeleteError('AUTH_ACCOUNT_DELETE_FAILED', 503);
  return { deleted: true };
}
