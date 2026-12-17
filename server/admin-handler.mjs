import { bearerToken, AdminError } from './admin-auth.mjs';
import { authenticateNeonAdmin } from './neon-auth.mjs';
import { ensureNeonSchema } from './neon-db.mjs';
import { loadAdminView } from './admin-data.mjs';

const views = new Set(['overview', 'users', 'sales', 'analytics', 'logs', 'feedback', 'funnel']);
export function createAdminHandler({ services = () => ({ sql: null }), authenticate = authenticateNeonAdmin, load = loadAdminView } = {}) {
  return async request => {
    const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'Vary': 'Authorization',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    try {
      if (request.method !== 'GET') return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
      bearerToken(request);
      const dependencies = services();
      const actor = await authenticate(request);
      dependencies.sql = await ensureNeonSchema(dependencies.sql || undefined);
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
      return Response.json({ error: code }, { status, headers });
    }
  };
}
export const handleAdmin = createAdminHandler();

