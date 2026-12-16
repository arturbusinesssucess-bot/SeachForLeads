import crypto from 'node:crypto';

export const CAKTO_CATALOG = Object.freeze({
  products: {
    'ded43c05-04d9-4123-8d23-816ce99c7f69': 'Start',
    '5f516b56-d8df-4aa2-ad1d-732c388ec3ba': 'Reach',
    '27788dff-ae24-4cff-994e-25336ef426da': 'Expansion',
  },
  offers: {
    hwq4476: { plan: 'Start', period: 'monthly', days: 30 },
    hmmjjyh: { plan: 'Start', period: 'annual', days: 365 },
    '3fx9jge': { plan: 'Reach', period: 'monthly', days: 30, trialDays: 14 },
    '9venr84': { plan: 'Reach', period: 'annual', days: 365, trialDays: 14 },
    pwycc5u: { plan: 'Expansion', period: 'monthly', days: 30 },
    wtw9ojn: { plan: 'Expansion', period: 'annual', days: 365 },
  },
});

export const PLAN_LIMITS = Object.freeze({
  trial: Object.freeze({ companies: 10, crm: 10, pipeline: 15 }),
  Start: Object.freeze({ companies: 250, crm: 300, pipeline: 15 }),
  Reach: Object.freeze({ companies: 550, crm: 650, pipeline: 15 }),
  Expansion: Object.freeze({ companies: 900, crm: 1100, pipeline: 15 }),
});

let schemaReady;
export async function ensureCaktoSchema(sql) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS sfl_cakto_events (
        event_key text PRIMARY KEY,
        event_type text NOT NULL,
        order_id text,
        email_key text,
        received_at timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`ALTER TABLE sfl_cakto_events ADD COLUMN IF NOT EXISTS email_key text`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_cakto_events_email_idx ON sfl_cakto_events (email_key) WHERE email_key IS NOT NULL`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_cakto_orders (
        id text PRIMARY KEY,
        ref_id text,
        customer_email text NOT NULL,
        product_id text NOT NULL,
        offer_id text NOT NULL,
        plan text NOT NULL,
        billing_period text NOT NULL,
        amount numeric(12,2) NOT NULL DEFAULT 0,
        currency text NOT NULL DEFAULT 'BRL',
        status text NOT NULL,
        paid_at timestamptz,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_cakto_orders_paid_idx ON sfl_cakto_orders (paid_at DESC) WHERE status = 'paid'`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_cakto_subscriptions (
        email_key text PRIMARY KEY,
        customer_email text NOT NULL,
        user_id text,
        product_id text NOT NULL,
        offer_id text NOT NULL,
        plan text NOT NULL,
        billing_period text NOT NULL,
        status text NOT NULL,
        trial_ends_at timestamptz,
        access_until timestamptz,
        last_order_id text,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_cakto_subscriptions_user_idx ON sfl_cakto_subscriptions (user_id) WHERE user_id IS NOT NULL`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_cakto_search_usage (
        user_id text NOT NULL,
        period text NOT NULL,
        companies_used integer NOT NULL DEFAULT 0 CHECK (companies_used >= 0),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, period)
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_trial_used (
        email_hash text PRIMARY KEY,
        used_at timestamptz NOT NULL DEFAULT now()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sfl_search_seen (
        user_id text NOT NULL,
        scope text NOT NULL,
        lead_id text NOT NULL,
        seen_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, scope, lead_id)
      )`;
      await sql`CREATE INDEX IF NOT EXISTS sfl_search_seen_lead_idx ON sfl_search_seen (user_id, lead_id)`;
    })().catch((error) => { schemaReady = undefined; throw error; });
  }
  await schemaReady;
  return sql;
}

export function verifyCaktoSignature(rawBody, timestamp, signature, secret, now = Date.now()) {
  if (!secret || typeof timestamp !== 'string' || !/^\d{10}$/.test(timestamp) || typeof signature !== 'string') return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(now / 1000 - seconds) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
  const accepted = signature.split(',').map((part) => part.trim()).filter((part) => part.startsWith('v1='));
  const expectedBytes = Buffer.from(`v1=${expected}`);
  return accepted.some((candidate) => {
    const candidateBytes = Buffer.from(candidate);
    return candidateBytes.length === expectedBytes.length && crypto.timingSafeEqual(candidateBytes, expectedBytes);
  });
}

function cleanEmail(value) {
  if (typeof value !== 'string' || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function isAllowlisted(email, value) {
  const entries = typeof value === 'string' ? value.split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean) : [];
  return entries.includes(email);
}

export async function getAccountPlan(sql, claims, env = process.env, now = new Date()) {
  const email = cleanEmail(claims?.email);
  if (!email || claims?.emailVerified !== true || typeof claims?.sub !== 'string' || !claims.sub) {
    return { plan: null, status: 'unavailable', access: false, limits: PLAN_LIMITS.trial, usage: null };
  }
  const rows = await sql`SELECT plan, billing_period, status, access_until, trial_ends_at
    FROM sfl_cakto_subscriptions WHERE email_key = ${email} LIMIT 1`;
  const subscription = rows[0];
  const accessUntil = subscription?.access_until ? new Date(subscription.access_until) : null;
  const legacyReachTrial = subscription?.plan === 'trial' && subscription.status === 'trialing';
  const entitledPlan = legacyReachTrial ? 'Reach' : subscription?.plan;
  const paidAccess = Boolean(subscription && ['active', 'trialing', 'canceled', 'past_due'].includes(subscription.status)
    && accessUntil && Number.isFinite(accessUntil.getTime()) && accessUntil > now && PLAN_LIMITS[entitledPlan]);
  const trialExpired = Boolean(subscription?.status === 'trialing' && accessUntil
    && Number.isFinite(accessUntil.getTime()) && accessUntil <= now);
  const plan = paidAccess || trialExpired ? entitledPlan : null;
  const limits = plan ? PLAN_LIMITS[plan] : PLAN_LIMITS.trial;
  const period = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(now);
  const usageRows = await sql`SELECT companies_used FROM sfl_cakto_search_usage WHERE user_id = ${claims.sub} AND period = ${period} LIMIT 1`;
  return {
    plan,
    status: paidAccess ? subscription.status : trialExpired ? 'trial_expired' : 'inactive',
    billingPeriod: paidAccess ? subscription.billing_period : null,
    access: paidAccess,
    mode: env.LEAD_SEARCH_URL ? 'live' : 'trial',
    accessUntil: (paidAccess || trialExpired) && accessUntil ? accessUntil.toISOString() : null,
    limits,
    usage: { companies: Number(usageRows[0]?.companies_used || 0), period },
  };
}


export async function reserveSearchUsage(sql, userId, period, quantity, limit) {
  const rows = await sql`INSERT INTO sfl_cakto_search_usage (user_id, period, companies_used)
    VALUES (${userId}, ${period}, ${quantity})
    ON CONFLICT (user_id, period) DO UPDATE SET
      companies_used = sfl_cakto_search_usage.companies_used + ${quantity}, updated_at = now()
    WHERE sfl_cakto_search_usage.companies_used + ${quantity} <= ${limit}
    RETURNING companies_used`;
  return rows[0] ? Number(rows[0].companies_used) : null;
}

export async function adjustSearchUsage(sql, userId, period, delta) {
  if (!Number.isInteger(delta) || delta === 0) return;
  await sql`UPDATE sfl_cakto_search_usage
    SET companies_used = GREATEST(0, companies_used + ${delta}), updated_at = now()
    WHERE user_id = ${userId} AND period = ${period}`;
}

function dateOrNull(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

function addBillingPeriod(date, period) {
  const result = new Date(date);
  if (period === 'annual') result.setUTCFullYear(result.getUTCFullYear() + 1);
  else result.setUTCMonth(result.getUTCMonth() + 1);
  return result;
}

function eventKey(event, data) {
  const orderId = typeof data.id === 'string' ? data.id : typeof data.refId === 'string' ? data.refId : '';
  if (!orderId) return null;
  return `${event}:${orderId}`.slice(0, 320);
}

async function upsertSubscription(sql, { email, userId = null, productId, offerId, offer, status, trialEndsAt = null, accessUntil = null, orderId = null }) {
  const emailKey = email.toLowerCase();
  await sql`
    INSERT INTO sfl_cakto_subscriptions
      (email_key, customer_email, user_id, product_id, offer_id, plan, billing_period, status, trial_ends_at, access_until, last_order_id, updated_at)
    VALUES
      (${emailKey}, ${email}, ${userId}, ${productId}, ${offerId}, ${offer.plan}, ${offer.period}, ${status}, ${trialEndsAt}, ${accessUntil}, ${orderId}, now())
    ON CONFLICT (email_key) DO UPDATE SET
      customer_email = EXCLUDED.customer_email,
      user_id = COALESCE(sfl_cakto_subscriptions.user_id, EXCLUDED.user_id),
      product_id = EXCLUDED.product_id,
      offer_id = EXCLUDED.offer_id,
      plan = EXCLUDED.plan,
      billing_period = EXCLUDED.billing_period,
      status = EXCLUDED.status,
      trial_ends_at = COALESCE(EXCLUDED.trial_ends_at, sfl_cakto_subscriptions.trial_ends_at),
      access_until = COALESCE(EXCLUDED.access_until, sfl_cakto_subscriptions.access_until),
      last_order_id = COALESCE(EXCLUDED.last_order_id, sfl_cakto_subscriptions.last_order_id),
      updated_at = now()`;
}

async function handleCaktoItem(sql, event, data, now) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const productId = data.product?.id;
  const offerId = data.offer?.id;
  const plan = CAKTO_CATALOG.products[productId];
  const offer = CAKTO_CATALOG.offers[offerId];
  const email = cleanEmail(data.customer?.email);
  const orderId = typeof data.id === 'string' && data.id.length <= 255 ? data.id : null;
  if (!plan || !offer || offer.plan !== plan || !email || !orderId) return false;

  const key = eventKey(event, data);
  if (!key) return false;
  const existingEvent = await sql`SELECT event_key FROM sfl_cakto_events WHERE event_key = ${key} LIMIT 1`;
  if (existingEvent.length) return false;

  const eventDate = dateOrNull(data.paidAt) || dateOrNull(data.createdAt) || now;
  if (event === 'purchase_approved' || event === 'subscription_renewed') {
    if (['refunded', 'chargeback', 'cancelled', 'refused', 'failed'].includes(String(data.status || '').toLowerCase())) return false;
    const amount = Number(data.amount);
    const currency = typeof data.currency === 'string' && /^[A-Z]{3}$/.test(data.currency) ? data.currency : 'BRL';
    await sql`
      INSERT INTO sfl_cakto_orders
        (id, ref_id, customer_email, product_id, offer_id, plan, billing_period, amount, currency, status, paid_at, updated_at)
      VALUES
        (${orderId}, ${typeof data.refId === 'string' ? data.refId.slice(0, 255) : null}, ${email}, ${productId}, ${offerId}, ${plan}, ${offer.period}, ${Number.isFinite(amount) && amount >= 0 ? amount : 0}, ${currency}, 'paid', ${eventDate}, now())
      ON CONFLICT (id) DO UPDATE SET
        status = 'paid', amount = EXCLUDED.amount, currency = EXCLUDED.currency,
        paid_at = COALESCE(EXCLUDED.paid_at, sfl_cakto_orders.paid_at), updated_at = now()`;
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'active', trialEndsAt: null, accessUntil: addBillingPeriod(eventDate, offer.period), orderId });
  } else if (event === 'subscription_created' && offer.trialDays) {
    const current = await sql`SELECT status, access_until FROM sfl_cakto_subscriptions WHERE email_key = ${email} LIMIT 1`;
    if (!current[0] || !['active', 'trialing'].includes(current[0].status)) {
      const trialEndsAt = addDays(dateOrNull(data.createdAt) || now, offer.trialDays);
      await upsertSubscription(sql, { email, productId, offerId, offer, status: 'trialing', trialEndsAt, accessUntil: trialEndsAt, orderId });
    }
  } else if (event === 'subscription_late_recovered' || event === 'subscription_resumed') {
    const paidAt = dateOrNull(data.paidAt) || now;
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'active', accessUntil: addBillingPeriod(paidAt, offer.period), orderId });
  } else if (event === 'subscription_late' || event === 'subscription_renewal_refused') {
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'past_due', orderId });
  } else if (event === 'subscription_paused') {
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'paused', orderId });
  } else if (event === 'subscription_canceled') {
    const current = await sql`SELECT status, access_until FROM sfl_cakto_subscriptions WHERE email_key = ${email} LIMIT 1`;
    // Sem registro (ex.: conta apagada pelo app, que cancela antes): não recria os dados do cliente.
    if (!current[0]) return false;
    const currentEnd = dateOrNull(current[0].access_until);
    const retainAccess = current[0]?.status !== 'trialing' && currentEnd && currentEnd > now;
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'canceled', accessUntil: retainAccess ? currentEnd : now, orderId });
  } else if (event === 'refund' || event === 'chargeback') {
    const status = event === 'refund' ? 'refunded' : 'chargeback';
    await sql`UPDATE sfl_cakto_orders SET status = ${status}, updated_at = now() WHERE id = ${orderId}`;
    const current = await sql`SELECT last_order_id FROM sfl_cakto_subscriptions WHERE email_key = ${email} LIMIT 1`;
    if (current[0]?.last_order_id === orderId) {
      await upsertSubscription(sql, { email, productId, offerId, offer, status, accessUntil: now, orderId });
    }
  } else {
    return false;
  }

  await sql`INSERT INTO sfl_cakto_events (event_key, event_type, order_id, email_key) VALUES (${key}, ${event}, ${orderId}, ${email}) ON CONFLICT (event_key) DO NOTHING`;
  return true;
}

export async function processCaktoWebhook(payload, sql, now = new Date()) {
  const event = typeof payload?.event === 'string' ? payload.event : '';
  if (!event || !['purchase_approved', 'subscription_created', 'subscription_renewed', 'subscription_canceled', 'subscription_late', 'subscription_late_recovered', 'subscription_renewal_refused', 'subscription_paused', 'subscription_resumed', 'refund', 'chargeback'].includes(event)) {
    return { accepted: true, processed: 0 };
  }
  const items = Array.isArray(payload.data) ? payload.data : [payload.data];
  let processed = 0;
  for (const item of items) if (await handleCaktoItem(sql, event, item, now)) processed++;
  return { accepted: true, processed };
}
