import { AdminError } from './admin-auth.mjs';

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
export async function loadAdminView(view, params, { sql }) {
  if (view === 'overview' || view === 'analytics') {
    const [users, workspace] = await Promise.all([userSummary(sql), workspaceSummary(sql)]);
    return { users, workspace, billing: { available: false, reason: 'Os pagamentos da Cakto ainda não estão sincronizados.' } };
  }
  if (view === 'users') {
    const q = (params.get('q') || '').trim();
    const rawCursor = params.get('cursor') || '0';
    if (q.length > 254 || !/^\d{1,8}$/.test(rawCursor)) throw new AdminError(400, 'INVALID_QUERY');
    const offset = Number(rawCursor);
    if (q) {
      const items = await sql`SELECT id, email, name, "emailVerified", "createdAt", banned FROM neon_auth."user" WHERE lower(email) = lower(${q}) LIMIT 1`;
      return { items: items.map(publicUser), nextCursor: null };
    }
    const rows = await sql`SELECT id, email, name, "emailVerified", "createdAt", banned FROM neon_auth."user" ORDER BY "createdAt" DESC LIMIT 50 OFFSET ${offset}`;
    return { items: rows.map(publicUser), nextCursor: rows.length === 50 ? String(offset + rows.length) : null };
  }
  if (view === 'sales') return { available: false, reason: 'A integração de pagamentos da Cakto está pendente. A receita será exibida quando houver pagamentos confirmados e sincronizados.', months: [], items: [] };
  if (view === 'logs') {
    const rows = await sql`SELECT id, action, created_at, actor, outcome FROM sfl_admin_logs ORDER BY created_at DESC LIMIT 100`;
    return { items: rows.map(row => ({ id: String(row.id), action: row.action, createdAt: asIso(row.created_at), actor: row.actor, outcome: row.outcome })), limit: 100 };
  }
  throw new AdminError(400, 'INVALID_VIEW');
}
