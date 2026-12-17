import { ensureCaktoSchema } from './cakto-billing.mjs';

const DAY = 86400000;
const LIST_LIMIT = 25;

function asIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
const stamp = (value) => { const time = Date.parse(value || ''); return Number.isFinite(time) ? time : null; };
const dayKey = (value) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));

// Read-only snapshot used by the funnel, the user details and the dashboard.
export async function loadCustomerFacts(sql) {
  await ensureCaktoSchema(sql);
  const [users, subs, usage, leads] = await Promise.all([
    sql`SELECT id, email, name, "emailVerified", "createdAt", banned FROM neon_auth."user" ORDER BY "createdAt" DESC LIMIT 5000`,
    sql`SELECT email_key, user_id, plan, billing_period, status, trial_ends_at, access_until FROM sfl_cakto_subscriptions`,
    sql`SELECT user_id, COALESCE(sum(companies_used), 0)::integer AS used FROM sfl_cakto_search_usage GROUP BY user_id`,
    sql`SELECT user_id, CASE WHEN jsonb_typeof(data->'leads') = 'array' THEN jsonb_array_length(data->'leads') ELSE 0 END AS leads FROM sfl_workspaces`,
  ]);
  return { users, subs, usage, leads };
}

export function buildCustomerIndex({ users = [], subs = [], usage = [], leads = [] }, now = new Date()) {
  const byUser = new Map(), byEmail = new Map();
  for (const sub of subs) {
    if (sub.user_id) byUser.set(String(sub.user_id), sub);
    if (sub.email_key) byEmail.set(String(sub.email_key).toLowerCase(), sub);
  }
  const used = new Map(usage.map((row) => [String(row.user_id), Number(row.used) || 0]));
  const saved = new Map(leads.map((row) => [String(row.user_id), Number(row.leads) || 0]));
  const nowMs = now.getTime();
  const customers = users.map((user) => {
    const id = String(user.id);
    const email = String(user.email || '');
    const sub = byUser.get(id) || byEmail.get(email.toLowerCase()) || null;
    const endsAt = sub ? stamp(sub.trial_ends_at) : null;
    const paid = Boolean(sub && sub.status === 'active' && sub.plan !== 'trial');
    const trial = Boolean(sub && sub.status === 'trialing');
    let state = 'none';
    if (paid) state = 'paid';
    else if (trial) state = endsAt !== null && endsAt < nowMs ? 'trial_expired' : 'trial';
    else if (sub) state = ['canceled', 'refunded', 'chargeback', 'past_due'].includes(sub.status) ? sub.status : 'other';
    return {
      uid: id, email, name: user.name || '', verified: Boolean(user.emailVerified), disabled: user.banned === true,
      createdAt: asIso(user.createdAt), plan: sub ? String(sub.plan || '') : '', period: sub ? String(sub.billing_period || '') : '',
      state, trialEndsAt: asIso(sub?.trial_ends_at), accessUntil: asIso(sub?.access_until),
      used: used.get(id) || 0, leads: saved.get(id) || 0, hasSub: Boolean(sub),
    };
  });
  return customers;
}

const brief = (customer, extra = {}) => ({ email: customer.email, name: customer.name, plan: customer.plan, state: customer.state,
  verified: customer.verified, createdAt: customer.createdAt, trialEndsAt: customer.trialEndsAt, used: customer.used, leads: customer.leads, ...extra });

export function summarizeCustomers(customers, now = new Date()) {
  const nowMs = now.getTime();
  const today = dayKey(nowMs);
  const total = customers.length;
  const paid = customers.filter((item) => item.state === 'paid').length;
  const trialsActive = customers.filter((item) => item.state === 'trial').length;
  const startedTrial = customers.filter((item) => item.hasSub).length;
  const signupsToday = customers.filter((item) => item.createdAt && dayKey(item.createdAt) === today).length;
  const signupsWeek = customers.filter((item) => item.createdAt && nowMs - Date.parse(item.createdAt) <= 7 * DAY).length;
  return { total, paid, trialsActive, startedTrial, signupsToday, signupsWeek,
    conversion: startedTrial ? Math.round(paid / startedTrial * 1000) / 10 : 0 };
}

export function buildFunnel(customers, now = new Date()) {
  const nowMs = now.getTime();
  const total = customers.length;
  const steps = [
    { key: 'signed', label: 'Cadastros', count: total },
    { key: 'verified', label: 'E-mail confirmado', count: customers.filter((item) => item.verified).length },
    { key: 'trial', label: 'Ativou teste ou plano', count: customers.filter((item) => item.hasSub).length },
    { key: 'searched', label: 'Fez buscas', count: customers.filter((item) => item.used > 0).length },
    { key: 'saved', label: 'Salvou leads no CRM', count: customers.filter((item) => item.leads > 0).length },
    { key: 'paid', label: 'Assinante pago', count: customers.filter((item) => item.state === 'paid').length },
  ];
  const endsIn = (item) => { const end = stamp(item.trialEndsAt); return end === null ? null : end - nowMs; };
  const trialEnding = customers
    .filter((item) => item.state === 'trial' && endsIn(item) !== null && endsIn(item) <= 3 * DAY)
    .sort((a, b) => endsIn(a) - endsIn(b)).slice(0, LIST_LIMIT)
    .map((item) => brief(item, { daysLeft: Math.max(0, Math.ceil(endsIn(item) / DAY)) }));
  const trialExpired = customers
    .filter((item) => (item.state === 'trial_expired') && endsIn(item) !== null && endsIn(item) >= -7 * DAY)
    .sort((a, b) => endsIn(b) - endsIn(a)).slice(0, LIST_LIMIT).map((item) => brief(item));
  const topUsers = customers.filter((item) => item.used + item.leads > 0)
    .sort((a, b) => (b.used + b.leads) - (a.used + a.leads)).slice(0, 15).map((item) => brief(item));
  const stalled = customers
    .filter((item) => item.state !== 'paid' && !item.disabled && item.used === 0 && item.leads === 0 && item.createdAt && nowMs - Date.parse(item.createdAt) >= DAY)
    .slice(0, LIST_LIMIT).map((item) => brief(item));
  return { summary: summarizeCustomers(customers, now), steps, trialEnding, trialExpired, topUsers, stalled };
}

export async function funnelView(sql, now = new Date()) {
  const customers = buildCustomerIndex(await loadCustomerFacts(sql), now);
  return { ...buildFunnel(customers, now), partial: customers.length === 5000 };
}
