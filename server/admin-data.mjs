import { AdminError } from './admin-auth.mjs';
import { ensureCaktoSchema, PLAN_LIMITS } from './cakto-billing.mjs';
import { buildCustomerIndex, funnelView, loadCustomerFacts, summarizeCustomers, userUsageView } from './admin-customers.mjs';

export function publicUser(user) {
  return { uid: String(user.id ?? user.uid ?? ''), email: user.email || '', name: user.name || user.displayName || '',
    disabled: user.banned === true || user.disabled === true, verified: !!(user.emailVerified ?? user.email_verified),
    createdAt: asIso(user.createdAt ?? user.metadata?.creationTime), lastSignInAt: asIso(user.lastSignInAt ?? user.metadata?.lastSignInTime) };
}
function asIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
export function monthKey(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(date);
}
export function summarizeUsers(users, now = new Date()) {
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 15));
    return { month: monthKey(date), count: 0 };
  });
  let active30 = 0, verified = 0, disabled = 0;
  for (const user of users) {
    if (user.emailVerified ?? user.email_verified) verified++;
    if (user.disabled || user.banned) disabled++;
    const last = Date.parse(user.lastSignInAt || user.metadata?.lastSignInTime || '');
    if (last <= now.getTime() && last >= now.getTime() - 30 * 86400000) active30++;
    const bucket = months.find(m => m.month === monthKey(user.createdAt || user.metadata?.creationTime));
    if (bucket) bucket.count++;
  }
  return { total: users.length, active30, verified, disabled, months };
}
async function userSummary(sql) {
  const users = await sql`SELECT id, email, name, "emailVerified", "createdAt", banned FROM neon_auth."user" ORDER BY "createdAt" DESC LIMIT 5000`;
  let lastSeen = [];
  try {
    lastSeen = await sql`SELECT "userId" AS user_id, max("updatedAt") AS last_sign_in_at FROM neon_auth.session GROUP BY "userId"`;
  } catch { /* Session metadata is optional for the overview. */ }
  const activity = new Map(lastSeen.map((row) => [row.user_id, row.last_sign_in_at]));
  const enriched = users.map((user) => ({ ...user, lastSignInAt: activity.get(user.id) || null }));
  return { ...summarizeUsers(enriched), partial: users.length === 5000, limit: 5000 };
}
async function workspaceSummary(sql) {
  const rows = await sql`SELECT data FROM sfl_workspaces ORDER BY updated_at DESC LIMIT 1000`;
  let leads = 0, contacted = 0;
  const stages = new Map();
  for (const { data } of rows) {
    const records = Array.isArray(data?.leads) ? data.leads : [];
    for (const lead of records) {
      leads++;
      if (lead.contacted === true) contacted++;
      const key = typeof lead.stage === 'string' ? lead.stage : 'new';
      stages.set(key, (stages.get(key) || 0) + 1);
    }
  }
  const totals = await sql`SELECT count(*)::integer AS count FROM sfl_workspaces`;
  const workspaces = Number(totals[0]?.count || 0);
  return { workspaces, sampled: rows.length, partial: workspaces > rows.length, leads, contacted,
    stages: [...stages].map(([key, count]) => ({ key, count })) };
}
async function billingSummary(sql) {
  await ensureCaktoSchema(sql);
  const [sales, subscriptions, events, monthlySales] = await Promise.all([
    sql`SELECT count(*)::integer AS count, COALESCE(sum(amount), 0)::numeric AS revenue FROM sfl_cakto_orders WHERE status = 'paid'`,
    sql`SELECT status, count(*)::integer AS count FROM sfl_cakto_subscriptions GROUP BY status`,
    sql`SELECT count(*)::integer AS count FROM sfl_cakto_events`,
    sql`SELECT to_char(date_trunc('month', paid_at AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS month,
               count(*)::integer AS count, COALESCE(sum(amount), 0)::numeric AS revenue
        FROM sfl_cakto_orders
        WHERE status = 'paid' AND paid_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '11 months'
        GROUP BY 1 ORDER BY 1`,
  ]);
  const byStatus = Object.fromEntries(subscriptions.map(row => [row.status, Number(row.count)]));
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() - 11 + index);
    const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(date);
    return { month, count: 0, revenue: 0 };
  });
  const monthMap = new Map(monthlySales.map(row => [row.month, row]));
  for (const month of months) {
    const values = monthMap.get(month.month);
    if (values) { month.count = Number(values.count); month.revenue = Number(values.revenue); }
  }
  return {
    available: true,
    reason: 'Pagamentos recebidos pela Cakto e sincronizados pelo webhook.',
    paidOrders: Number(sales[0]?.count || 0),
    revenue: Number(sales[0]?.revenue || 0),
    activeSubscriptions: Number(byStatus.active || 0),
    trials: Number(byStatus.trialing || 0),
    webhookEvents: Number(events[0]?.count || 0),
    months,
  };
}
async function salesView(sql) {
  await ensureCaktoSchema(sql);
  const [monthly, totals, orders, subscriptionRows, planRows] = await Promise.all([
    sql`SELECT to_char(date_trunc('month', paid_at AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS month,
               count(*)::integer AS count, COALESCE(sum(amount), 0)::numeric AS revenue
        FROM sfl_cakto_orders
        WHERE status = 'paid' AND paid_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '11 months'
        GROUP BY 1 ORDER BY 1`,
    sql`SELECT count(*)::integer AS count, COALESCE(sum(amount), 0)::numeric AS revenue FROM sfl_cakto_orders WHERE status = 'paid'`,
    sql`SELECT id, plan, billing_period, amount, currency, paid_at, status
        FROM sfl_cakto_orders ORDER BY paid_at DESC NULLS LAST LIMIT 100`,
    sql`SELECT status, count(*)::integer AS count FROM sfl_cakto_subscriptions GROUP BY status`,
    sql`SELECT plan, billing_period, count(*)::integer AS count, COALESCE(sum(amount), 0)::numeric AS revenue
        FROM sfl_cakto_orders WHERE status = 'paid' GROUP BY 1, 2 ORDER BY 4 DESC`,
  ]);
  const paidCount = Number(totals[0]?.count || 0), paidRevenue = Number(totals[0]?.revenue || 0);
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() - 11 + index);
    const key = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(date);
    return { month: key, count: 0, revenue: 0 };
  });
  const byMonth = new Map(monthly.map(row => [row.month, row]));
  for (const month of months) {
    const item = byMonth.get(month.month);
    if (item) { month.count = Number(item.count); month.revenue = Number(item.revenue); }
  }
  return {
    available: true,
    reason: 'Valores em BRL calculados a partir das vendas aprovadas recebidas no webhook.',
    totals: { count: paidCount, revenue: paidRevenue },
    average: paidCount ? paidRevenue / paidCount : 0,
    subscriptions: Object.fromEntries(subscriptionRows.map((row) => [row.status, Number(row.count)])),
    plans: planRows.map((row) => ({ plan: row.plan, period: row.billing_period, count: Number(row.count), revenue: Number(row.revenue) })),
    months,
    items: orders.map(row => ({ id: row.id, plan: row.plan, period: row.billing_period, amount: Number(row.amount), currency: row.currency, paidAt: asIso(row.paid_at), status: row.status })),
    partial: orders.length === 100,
  };
}
async function withCustomerDetails(sql, items) {
  try {
    const facts = await loadCustomerFacts(sql);
    const byId = new Map(buildCustomerIndex(facts).map((customer) => [customer.uid, customer]));
    return items.map((item) => {
      const customer = byId.get(item.uid);
      return customer ? { ...item, plan: customer.plan, period: customer.period, state: customer.state, trialEndsAt: customer.trialEndsAt,
        accessUntil: customer.accessUntil, used: customer.used, leads: customer.leads } : item;
    });
  } catch { return items; }
}
export async function loadAdminView(view, params, { sql }) {
    if (view === 'overview' || view === 'analytics') {
    const [users, workspace, billing, activity] = await Promise.all([
      userSummary(sql), workspaceSummary(sql), billingSummary(sql),
      view === 'overview'
        ? sql`SELECT id, action, created_at, actor, outcome FROM sfl_admin_logs ORDER BY created_at DESC LIMIT 4`
        : Promise.resolve([]),
    ]);
    let customers = null;
    if (view === 'overview') {
      try { customers = summarizeCustomers(buildCustomerIndex(await loadCustomerFacts(sql))); } catch { customers = null; }
    }
    return { users, workspace, billing, customers, activity: activity.map(row => ({ id: String(row.id), action: row.action, createdAt: asIso(row.created_at), actor: row.actor, outcome: row.outcome })) };
  }
  if (view === 'users') {
    const q = (params.get('q') || '').trim();
    const rawCursor = params.get('cursor') || '0';
    if (q.length > 254 || !/^\d{1,8}$/.test(rawCursor)) throw new AdminError(400, 'INVALID_QUERY');
    const offset = Number(rawCursor);
    if (q) {
      const items = await sql`SELECT id, email, name, "emailVerified", "createdAt", banned FROM neon_auth."user" WHERE lower(email) = lower(${q}) LIMIT 1`;
      return { items: await withCustomerDetails(sql, items.map(publicUser)), nextCursor: null };
    }
    const rows = await sql`SELECT id, email, name, "emailVerified", "createdAt", banned FROM neon_auth."user" ORDER BY "createdAt" DESC LIMIT 50 OFFSET ${offset}`;
    return { items: await withCustomerDetails(sql, rows.map(publicUser)), nextCursor: rows.length === 50 ? String(offset + rows.length) : null };
  }
  if (view === 'feedback') {
    const rows = await sql`SELECT f.id, f.kind, f.message, f.created_at, u.name AS user_name
      FROM sfl_user_feedback f
      LEFT JOIN neon_auth."user" u ON u.id = f.user_id
      ORDER BY f.created_at DESC
      LIMIT 200`;
    return { items: rows.map(row => ({ id: String(row.id), kind: row.kind, message: row.message,
      userName: row.user_name || 'Usuário do app', createdAt: asIso(row.created_at) })), limit: 200 };
  }
  if (view === 'funnel') return funnelView(sql);
  if (view === 'user') {
    const uid = (params.get('uid') || '').trim();
    if (!uid || uid.length > 200) throw new AdminError(400, 'INVALID_QUERY');
    const detail = await userUsageView(sql, uid, PLAN_LIMITS);
    if (!detail) throw new AdminError(404, 'USER_NOT_FOUND');
    return detail;
  }
  if (view === 'sales') return salesView(sql);
  if (view === 'logs') {
    const rows = await sql`SELECT id, action, created_at, actor, outcome FROM sfl_admin_logs ORDER BY created_at DESC LIMIT 100`;
    return { items: rows.map(row => ({ id: String(row.id), action: row.action, createdAt: asIso(row.created_at), actor: row.actor, outcome: row.outcome })), limit: 100 };
  }
  throw new AdminError(400, 'INVALID_VIEW');
}

