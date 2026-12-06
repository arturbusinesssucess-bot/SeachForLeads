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

let schemaReady;
export async function ensureCaktoSchema(sql) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS sfl_cakto_events (
        event_key text PRIMARY KEY,
        event_type text NOT NULL,
        order_id text,
        received_at timestamptz NOT NULL DEFAULT now()
      )`;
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

function dateOrNull(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 86400000);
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
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const productId = data.product?.id;
  const offerId = data.offer?.id;
  const plan = CAKTO_CATALOG.products[productId];
  const offer = CAKTO_CATALOG.offers[offerId];
  const email = cleanEmail(data.customer?.email);
  const orderId = typeof data.id === 'string' && data.id.length <= 255 ? data.id : null;
  if (!plan || !offer || offer.plan !== plan || !email || !orderId) return;

  const key = eventKey(event, data);
  if (!key) return;
  const existingEvent = await sql`SELECT event_key FROM sfl_cakto_events WHERE event_key = ${key} LIMIT 1`;
  if (existingEvent.length) return;

  const eventDate = dateOrNull(data.paidAt) || dateOrNull(data.createdAt) || now;
  if ((event === 'purchase_approved' || event === 'subscription_renewed') && data.status === 'paid') {
    const amount = Number(data.amount);
    await sql`
      INSERT INTO sfl_cakto_orders
        (id, ref_id, customer_email, product_id, offer_id, plan, billing_period, amount, currency, status, paid_at, updated_at)
      VALUES
        (${orderId}, ${typeof data.refId === 'string' ? data.refId.slice(0, 255) : null}, ${email}, ${productId}, ${offerId}, ${plan}, ${offer.period}, ${Number.isFinite(amount) && amount >= 0 ? amount : 0}, ${data.currency === 'BRL' ? 'BRL' : 'BRL'}, 'paid', ${eventDate}, now())
      ON CONFLICT (id) DO UPDATE SET
        status = 'paid', amount = EXCLUDED.amount, paid_at = COALESCE(EXCLUDED.paid_at, sfl_cakto_orders.paid_at), updated_at = now()`;
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'active', trialEndsAt: null, accessUntil: addDays(eventDate, offer.days), orderId });
  } else if (event === 'subscription_created' && offer.trialDays) {
    const current = await sql`SELECT status, access_until FROM sfl_cakto_subscriptions WHERE email_key = ${email} LIMIT 1`;
    if (!current[0] || current[0].status !== 'active') {
      const trialEndsAt = addDays(dateOrNull(data.createdAt) || now, offer.trialDays);
      await upsertSubscription(sql, { email, productId, offerId, offer, status: 'trialing', trialEndsAt, accessUntil: trialEndsAt, orderId });
    }
  } else if (event === 'subscription_late_recovered' || event === 'subscription_resumed') {
    const paidAt = dateOrNull(data.paidAt) || now;
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'active', accessUntil: addDays(paidAt, offer.days), orderId });
  } else if (event === 'subscription_late' || event === 'subscription_renewal_refused') {
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'past_due', orderId });
  } else if (event === 'subscription_paused') {
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'paused', orderId });
  } else if (event === 'subscription_canceled') {
    const current = await sql`SELECT status, access_until FROM sfl_cakto_subscriptions WHERE email_key = ${email} LIMIT 1`;
    const retainAccess = current[0]?.status !== 'trialing' && dateOrNull(current[0]?.access_until) > now;
    await upsertSubscription(sql, { email, productId, offerId, offer, status: 'canceled', accessUntil: retainAccess ? dateOrNull(current[0].access_until) : now, orderId });
  } else if (event === 'refund' || event === 'chargeback') {
    const status = event === 'refund' ? 'refunded' : 'chargeback';
    await sql`UPDATE sfl_cakto_orders SET status = ${status}, updated_at = now() WHERE id = ${orderId}`;
    await upsertSubscription(sql, { email, productId, offerId, offer, status, accessUntil: now, orderId });
  }

  await sql`INSERT INTO sfl_cakto_events (event_key, event_type, order_id) VALUES (${key}, ${event}, ${orderId}) ON CONFLICT (event_key) DO NOTHING`;
}

export async function processCaktoWebhook(payload, sql, now = new Date()) {
  const event = typeof payload?.event === 'string' ? payload.event : '';
  if (!event || !['purchase_approved', 'subscription_created', 'subscription_renewed', 'subscription_canceled', 'subscription_late', 'subscription_late_recovered', 'subscription_renewal_refused', 'subscription_paused', 'subscription_resumed', 'refund', 'chargeback'].includes(event)) {
    return { accepted: true, processed: 0 };
  }
  const items = Array.isArray(payload.data) ? payload.data : [payload.data];
  let processed = 0;
  for (const item of items) {
    const before = await sql`SELECT event_key FROM sfl_cakto_events WHERE event_key = ${eventKey(event, item || {})} LIMIT 1`;
    await handleCaktoItem(sql, event, item, now);
    if (!before.length) processed++;
  }
  return { accepted: true, processed };
}

