import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_OWNER, AdminError, bearerToken } from './admin-auth.mjs';
import { createAdminHandler } from './admin-handler.mjs';
import { publicUser, summarizeUsers, monthKey, loadAdminView } from './admin-data.mjs';
import { GET as adminPage, createAdminPageHandler } from '../api/admin-page.mjs';

const now = Date.parse('2026-12-04T15:00:00Z');
const request = (url = '/api/admin', options = {}) => new Request(`https://example.test${url}`, { headers: { Authorization: 'Bearer signed-token' }, ...options });
function fakeSql(audit = []) {
  return async (parts, ...values) => {
    const statement = parts.join('?');
    if (statement.includes('INSERT INTO sfl_admin_logs')) audit.push({ actor: values[0], action: values[1], outcome: values[2] });
    return [];
  };
}

test('admin token parsing rejects missing and malformed credentials', () => {
  assert.equal(bearerToken(request()), 'signed-token');
  assert.throws(() => bearerToken(request('/api/admin', { headers: {} })), { status: 401 });
  assert.throws(() => bearerToken(request('/api/admin', { headers: { Authorization: `Bearer ${'a'.repeat(8193)}` } })), { status: 401 });
});

test('only exact owner email is accepted by the admin identity rule', () => {
  assert.equal(ADMIN_OWNER.email, 'artur.business.sucess@gmail.com');
});

test('all admin views authorize before database access and reject mutations', async () => {
  let reads = 0;
  const handler = createAdminHandler({
    services: () => ({ sql: fakeSql() }),
    authenticate: async () => { throw new AdminError(403, 'ACCESS_DENIED'); },
    load: async () => { reads++; },
  });
  for (const view of ['overview', 'users', 'sales', 'analytics', 'logs']) assert.equal((await handler(request(`/api/admin?view=${view}`))).status, 403);
  assert.equal((await handler(request('/api/admin', { method: 'POST' }))).status, 405);
  assert.equal(reads, 0);
  assert.equal((await handler(request('/api/admin', { headers: {} }))).status, 401);
});

test('successful admin requests are audited, uncacheable, and errors do not leak details', async () => {
  const audit = [];
  const services = () => ({ sql: fakeSql(audit) });
  const handler = createAdminHandler({ services, authenticate: async () => ({ uid: 'owner-id', email: ADMIN_OWNER.email }), load: async () => ({ count: 3 }) });
  const response = await handler(request('/api/admin?view=users&q=private@example.com'));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal((await response.json()).data.count, 3);
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, 'admin.users.read');
  assert.ok(!JSON.stringify(audit).includes('private@example.com'));
  const broken = createAdminHandler({ services, authenticate: async () => ({ uid: 'owner-id', email: ADMIN_OWNER.email }), load: async () => { throw Error('secret-key=123'); } });
  const error = await broken(request());
  assert.equal(error.status, 503);
  assert.ok(!(await error.text()).includes('secret-key'));
});

test('public user projection omits privileged fields and monthly counts use São Paulo', () => {
  const user = { id: 'a', email: 'user@example.com', name: 'User', password: 'secret', "emailVerified": true,
    createdAt: '2026-12-01T01:00:00Z', lastSignInAt: '2026-12-03T12:00:00Z', banned: false };
  const projected = publicUser(user);
  assert.equal(projected.password, undefined);
  assert.equal(projected.email, user.email);
  assert.equal(monthKey(user.createdAt), '2026-11');
  const result = summarizeUsers([user], new Date(now));
  assert.equal(result.active30, 1);
  assert.equal(result.months.find(m => m.month === '2026-11').count, 1);
});

test('sales unavailable is explicit and unknown or invalid user queries are rejected', async () => {
  assert.equal((await loadAdminView('sales', new URLSearchParams(), {})).available, false);
  await assert.rejects(loadAdminView('unknown', new URLSearchParams(), {}), { status: 400 });
  await assert.rejects(loadAdminView('users', new URLSearchParams({ cursor: 'not-a-number' }), {}), { status: 400 });
});

test('unauthorized admin page returns to the prior app tab and never exposes the panel', async () => {
  const response = await adminPage(new Request('https://example.test/admin/'));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/');
  const fromAnalytics = await adminPage(new Request('https://example.test/admin/', { headers: { Cookie: 'sfl_return_to=%2Fapp%2F%23analytics' } }));
  assert.equal(fromAnalytics.status, 303);
  assert.equal(fromAnalytics.headers.get('location'), '/app/#analytics');
  const external = await adminPage(new Request('https://example.test/admin/', { headers: { Cookie: 'sfl_return_to=https%3A%2F%2Fevil.example' } }));
  assert.equal(external.status, 303);
  assert.equal(external.headers.get('location'), '/');
});

test('admin page serves files only to the verified single owner and reports asset failures', async () => {
  const owner = createAdminPageHandler({ verifyToken: async () => ({ email: ADMIN_OWNER.email, emailVerified: true, role: 'authenticated' }), readAsset: async () => '<h1>private admin</h1>' });
  const authorized = await owner(new Request('https://example.test/admin/', { headers: { Cookie: 'sfl_admin_session=valid' } }));
  assert.equal(authorized.status, 200);
  assert.equal(await authorized.text(), '<h1>private admin</h1>');
  assert.match(authorized.headers.get('cache-control'), /no-store/);

  const secondAdmin = createAdminPageHandler({ verifyToken: async () => ({ email: 'other@example.com', emailVerified: true, role: 'authenticated' }), readAsset: async () => { throw new Error('must not read'); } });
  const denied = await secondAdmin(new Request('https://example.test/admin/', { headers: { Cookie: 'sfl_admin_session=other' } }));
  assert.equal(denied.status, 303);

  const missingAsset = createAdminPageHandler({ verifyToken: async () => ({ email: ADMIN_OWNER.email, emailVerified: true, role: 'authenticated' }), readAsset: async () => { throw new Error('asset missing'); } });
  const unavailable = await missingAsset(new Request('https://example.test/admin/', { headers: { Cookie: 'sfl_admin_session=valid' } }));
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('location'), null);
});

