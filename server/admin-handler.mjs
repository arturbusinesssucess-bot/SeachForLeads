import { bearerToken, AdminError, ADMIN_OWNER } from './admin-auth.mjs';
import { authenticateNeonAdmin } from './neon-auth.mjs';
import { ensureNeonSchema } from './neon-db.mjs';
import { loadAdminView } from './admin-data.mjs';
import { readJsonLimited } from './request-body.mjs';
import { deleteAccount, AccountDeleteError } from './account-delete.mjs';

const views = new Set(['overview', 'users', 'sales', 'analytics', 'logs', 'feedback', 'funnel', 'user']);

// Admin-only account removal. The owner must type the user's e-mail to confirm,
// and the owner account itself can never be removed from here.
async function deleteUserAction(request, actor, sql, removeAccount) {
  const body = await readJsonLimited(request, 4000);
  const uid = typeof body?.uid === 'string' ? body.uid.trim() : '';
  const confirmEmail = typeof body?.confirmEmail === 'string' ? body.confirmEmail.trim().toLowerCase() : '';
  if (body?.action !== 'delete-user' || !uid || uid.length > 200 || !confirmEmail) throw new AdminError(400, 'INVALID_REQUEST');
  const rows = await sql`SELECT id, email, "emailVerified" FROM neon_auth."user" WHERE id = ${uid} LIMIT 1`;
  const target = rows[0];
  if (!target) throw new AdminError(404, 'USER_NOT_FOUND');
  const email = String(target.email || '').trim().toLowerCase();
  if (email === ADMIN_OWNER.email || String(target.id) === actor.uid) throw new AdminError(403, 'CANNOT_DELETE_OWNER');
  if (confirmEmail !== email) throw new AdminError(400, 'CONFIRMATION_MISMATCH');
  try {
    await removeAccount({ sql, userId: String(target.id), email, emailVerified: target.emailVerified === true });
  } catch (error) {
    if (error instanceof AccountDeleteError) throw new AdminError(error.status, error.code);
    throw error;
  }
  return { deleted: true };
}

export function createAdminHandler({ services = () => ({ sql: null }), authenticate = authenticateNeonAdmin, load = loadAdminView, removeAccount = deleteAccount } = {}) {
  return async request => {
    const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'Vary': 'Authorization',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    let audit = null;
    try {
      if (request.method !== 'GET' && request.method !== 'POST') return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405, headers: { ...headers, Allow: 'GET, POST' } });
      if (request.method === 'POST' && request.headers.get('origin') !== new URL(request.url).origin) throw new AdminError(403, 'ORIGIN_NOT_ALLOWED');
      bearerToken(request);
      const dependencies = services();
      const actor = await authenticate(request);
      dependencies.sql = await ensureNeonSchema(dependencies.sql || undefined);
      if (request.method === 'POST') {
        audit = { sql: dependencies.sql, actor };
        const data = await deleteUserAction(request, actor, dependencies.sql, removeAccount);
        // Only the action is logged: never the e-mail or id of the removed account.
        await dependencies.sql`INSERT INTO sfl_admin_logs (actor, action, outcome) VALUES (${actor.uid}, ${'admin.users.delete'}, 'success')`;
        return Response.json({ actor, data, generatedAt: new Date().toISOString() }, { headers });
      }
      const params = new URL(request.url).searchParams;
      const view = params.get('view') || 'overview';
      if (!views.has(view)) throw new AdminError(400, 'INVALID_VIEW');
      const data = await load(view, params, dependencies);
      // Only this server can write audit entries. Queries and user records are never logged.
      await dependencies.sql`INSERT INTO sfl_admin_logs (actor, action, outcome) VALUES (${actor.uid}, ${`admin.${view}.read`}, 'success')`;
      return Response.json({ actor, data, generatedAt: new Date().toISOString() }, { headers });
    } catch (error) {
      const expected = error instanceof AdminError;
      const status = expected ? error.status : 503;
      const code = expected ? error.code : 'ADMIN_UNAVAILABLE';
      console.warn(JSON.stringify({ event: 'admin.request.rejected', code, status }));
      if (audit) {
        try { await audit.sql`INSERT INTO sfl_admin_logs (actor, action, outcome) VALUES (${audit.actor.uid}, ${'admin.users.delete'}, 'failure')`; } catch { /* keep the original error */ }
      }
      return Response.json({ error: code }, { status, headers });
    }
  };
}
export const handleAdmin = createAdminHandler();
