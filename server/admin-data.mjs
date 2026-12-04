import { AdminError } from './admin-auth.mjs';

export function publicUser(user) {
  return { uid: user.uid, email: user.email || '', name: user.displayName || '', disabled: !!user.disabled,
    verified: !!user.emailVerified, createdAt: user.metadata?.creationTime || null,
    lastSignInAt: user.metadata?.lastSignInTime || null };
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
    if (user.emailVerified) verified++;
    if (user.disabled) disabled++;
    const last = Date.parse(user.metadata?.lastSignInTime || '');
    if (last <= now.getTime() && last >= now.getTime() - 30 * 86400000) active30++;
    const bucket = months.find(m => m.month === monthKey(user.metadata?.creationTime));
    if (bucket) bucket.count++;
  }
  return { total: users.length, active30, verified, disabled, months };
}
async function userSummary(auth) {
  const users = [];
  let cursor;
  do {
    const page = await auth.listUsers(1000, cursor);
    users.push(...page.users);
    cursor = page.pageToken;
  } while (cursor && users.length < 5000);
  return { ...summarizeUsers(users), partial: !!cursor, limit: 5000 };
}
async function workspaceSummary(db) {
  const collection = db.collection('sflWorkspaces');
  const [total, sample] = await Promise.all([collection.count().get(), collection.limit(1000).select('leads', 'pipeline').get()]);
  let leads = 0, contacted = 0;
  const stages = new Map();
  for (const doc of sample.docs) {
    const data = doc.data();
    const records = Array.isArray(data.leads) ? data.leads : [];
    for (const lead of records) {
      leads++;
      if (lead.contacted === true) contacted++;
      const key = typeof lead.stage === 'string' ? lead.stage : 'new';
      stages.set(key, (stages.get(key) || 0) + 1);
    }
  }
  return { workspaces: total.data().count, sampled: sample.size, partial: total.data().count > sample.size,
    leads, contacted, stages: [...stages].map(([key, count]) => ({ key, count })) };
}
export async function loadAdminView(view, params, { auth, db }) {
  if (view === 'overview' || view === 'analytics') {
    const [users, workspace] = await Promise.all([userSummary(auth), workspaceSummary(db)]);
    return { users, workspace, billing: { available: false, reason: 'Os pagamentos da Cakto ainda não estão sincronizados.' } };
  }
  if (view === 'users') {
    const q = (params.get('q') || '').trim();
    const cursor = params.get('cursor') || undefined;
    if (q.length > 254 || (cursor && (cursor.length > 2048 || /[\r\n]/.test(cursor)))) throw new AdminError(400, 'INVALID_QUERY');
    if (q) {
      try { return { items: [publicUser(await auth.getUserByEmail(q))], nextCursor: null }; }
      catch (error) { if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-email') return { items: [], nextCursor: null }; throw error; }
    }
    const page = await auth.listUsers(50, cursor);
    return { items: page.users.map(publicUser), nextCursor: page.pageToken || null };
  }
  if (view === 'sales') return { available: false, reason: 'A integração de pagamentos da Cakto está pendente. A receita será exibida quando houver pagamentos confirmados e sincronizados.', months: [], items: [] };
  if (view === 'logs') {
    const page = await db.collection('sflAdminLogs').orderBy('createdAt', 'desc').limit(100).get();
    return { items: page.docs.map(doc => {
      const data = doc.data();
      return { id: doc.id, action: data.action, createdAt: data.createdAt?.toDate?.().toISOString() || null, actor: data.actor, outcome: data.outcome };
    }), limit: 100 };
  }
  throw new AdminError(400, 'INVALID_VIEW');
}
