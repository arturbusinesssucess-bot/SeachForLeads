import { neonSql } from '../server/neon-db.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { CAKTO_CATALOG, ensureCaktoSchema, getAccountPlan } from '../server/cakto-billing.mjs';
import { claimTrial, isDisposableEmail, releaseTrial } from '../server/trial-guard.mjs';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const REACH_OFFER = '3fx9jge';

export async function POST(request) {
  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'ORIGIN_NOT_ALLOWED' }, { status: 403, headers });
  }
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (!token || token.length > 8192) return Response.json({ error: 'AUTH_REQUIRED' }, { status: 401, headers });

  try {
    const claims = await verifyNeonToken(token);
    if (claims.role !== 'authenticated' || claims.emailVerified !== true) {
      return Response.json({ error: 'VERIFIED_ACCOUNT_REQUIRED' }, { status: 403, headers });
    }
    const sql = await ensureCaktoSchema(neonSql());
    const current = await getAccountPlan(sql, claims);
    if (current.access) return Response.json({ available: true, plan: current.plan, status: current.status, accessUntil: current.accessUntil }, { headers });

    if (isDisposableEmail(claims.email)) return Response.json({ error: 'DISPOSABLE_EMAIL', available: false }, { status: 422, headers });
    if (!await claimTrial(sql, claims.email)) return Response.json({ error: 'TRIAL_ALREADY_USED', available: false }, { status: 409, headers });

    const offer = CAKTO_CATALOG.offers[REACH_OFFER];
    const productId = Object.entries(CAKTO_CATALOG.products).find(([, plan]) => plan === 'Reach')?.[0];
    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + offer.trialDays * 86400000);
    let inserted;
    try {
      inserted = await sql`
      INSERT INTO sfl_cakto_subscriptions
        (email_key, customer_email, user_id, product_id, offer_id, plan, billing_period, status, trial_ends_at, access_until, last_order_id, updated_at)
      VALUES
        (${claims.email.trim().toLowerCase()}, ${claims.email.trim()}, ${claims.sub}, ${productId}, ${REACH_OFFER}, 'Reach', 'monthly', 'trialing', ${trialEndsAt}, ${trialEndsAt}, NULL, now())
      ON CONFLICT (email_key) DO NOTHING
      RETURNING email_key`;
    } catch (error) {
      // O teste não começou, então a pessoa pode tentar de novo.
      await releaseTrial(sql, claims.email).catch(() => {});
      throw error;
    }

    if (!inserted.length) {
      const existing = await getAccountPlan(sql, claims);
      if (existing.access) return Response.json({ available: true, plan: existing.plan, status: existing.status, accessUntil: existing.accessUntil }, { headers });
      return Response.json({ error: 'TRIAL_ALREADY_USED', available: false, plan: existing.plan, status: existing.status, accessUntil: existing.accessUntil }, { status: 409, headers });
    }

    const account = await getAccountPlan(sql, claims);
    return Response.json({ available: account.access, plan: account.plan, status: account.status, accessUntil: account.accessUntil }, { status: account.access ? 201 : 503, headers });
  } catch (error) {
    const status = [401, 403, 503].includes(error?.status) ? error.status : 503;
    return Response.json({ error: status === 401 ? 'AUTH_INVALID' : 'TRIAL_UNAVAILABLE' }, { status, headers });
  }
}

export function GET() {
  return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
}

