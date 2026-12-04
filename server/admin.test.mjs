import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_OWNER, authenticateAdmin } from './admin-auth.mjs';
import { adminServices } from './admin-firebase.mjs';
import { createAdminHandler } from './admin-handler.mjs';
import { publicUser, summarizeUsers, monthKey, loadAdminView } from './admin-data.mjs';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const now = Date.parse('2026-12-04T15:00:00Z');
const request = (url = '/api/admin', options = {}) => new Request(`https://example.test${url}`, { headers: { Authorization: 'Bearer signed-token' }, ...options });
const claims = { uid: ADMIN_OWNER.uid, email: ADMIN_OWNER.email, email_verified: true, auth_time: now / 1000, firebase: { sign_in_provider: 'google.com' } };
const auth = (changes = {}, account = {}) => ({ verifyIdToken: async (token, revoked) => { assert.equal(token, 'signed-token'); assert.equal(revoked, true); return { ...claims, ...changes }; }, getUser: async () => ({ email: ADMIN_OWNER.email, emailVerified: true, ...account }) });
test('real Firebase SDK rejects malformed token before contacting the backend', async () => {
  const app = initializeApp({ projectId: 'seachforleads' }, 'admin-test-malformed');
  try { await assert.rejects(getAuth(app).verifyIdToken('not-a-token', true), { code: 'auth/argument-error' }); }
  finally { await deleteApp(app); }
});
test('only fixed owner with verified Google identity and live account is accepted', async () => {
  assert.equal((await authenticateAdmin(request(), auth(), now)).uid, ADMIN_OWNER.uid);
  for (const changes of [{ uid: 'other' }, { email: 'attacker@gmail.com' }, { email_verified: false }, { firebase: { sign_in_provider: 'password' } }]) {
    await assert.rejects(authenticateAdmin(request(), auth(changes), now), { status: 403 });
  }
  for (const account of [{ disabled: true }, { emailVerified: false }, { email: 'changed@gmail.com' }]) {
    await assert.rejects(authenticateAdmin(request(), auth({}, account), now), { status: 403 });
  }
});
test('missing, forged and revoked tokens cannot access admin', async () => {
  await assert.rejects(authenticateAdmin(request('/api/admin', { headers: {} }), auth(), now), { status: 401 });
  for (const code of ['auth/id-token-revoked', 'auth/argument-error', 'auth/id-token-expired', 'auth/user-disabled']) {
    await assert.rejects(authenticateAdmin(request(), { verifyIdToken: async () => { throw { code }; } }, now), { status: 401 });
  }
});
test('recent sign-in required; missing or future auth time fails', async () => {
  for (const auth_time of [now / 1000 - 901, now / 1000 + 1, undefined, 'invalid']) {
    await assert.rejects(authenticateAdmin(request(), auth({ auth_time }), now), { status: 428 });
  }
});
test('missing or different project credentials fail closed', () => {
  for (const env of [{}, { FIREBASE_ADMIN_SERVICE_ACCOUNT: '{bad' }, { FIREBASE_ADMIN_SERVICE_ACCOUNT: '{"project_id":"other"}' }]) assert.throws(() => adminServices(env), { status: 503 });
  assert.throws(() => adminServices({ FIREBASE_ADMIN_SERVICE_ACCOUNT: '{}', FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' }), { status: 503 });
});
test('all admin views require authorization before data reads and reject mutations', async () => {
  let reads = 0;
  const handler = createAdminHandler({ services: () => ({ auth: auth({ uid: 'attacker' }) }), authenticate: (req, a) => authenticateAdmin(req, a, now), load: async () => { reads++; } });
  for (const view of ['overview', 'users', 'sales', 'analytics', 'logs']) assert.equal((await handler(request(`/api/admin?view=${view}`))).status, 403);
  assert.equal((await handler(request('/api/admin', { method: 'POST' }))).status, 405);
  assert.equal(reads, 0);
  assert.equal((await handler(request('/api/admin', { headers: {} }))).status, 401);
});
test('successful requests are audited and uncacheable, internal errors never leak', async () => {
  const audit = [];
  const services = () => ({ auth: auth(), db: { collection: name => { assert.equal(name, 'sflAdminLogs'); return { add: async data => audit.push(data) }; } } });
  const handler = createAdminHandler({ services, authenticate: (req, a) => authenticateAdmin(req, a, now), load: async () => ({ count: 3 }) });
  const response = await handler(request('/api/admin?view=users&q=private@example.com'));
  assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /no-store/); assert.equal(response.headers.get('vary'), 'Authorization'); assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal((await response.json()).data.count, 3); assert.equal(audit.length, 1); assert.equal(audit[0].action, 'admin.users.read'); assert.ok(!JSON.stringify(audit).includes('private@example.com'));
  const broken = createAdminHandler({ services, authenticate: (req, a) => authenticateAdmin(req, a, now), load: async () => { throw Error('secret-key=123'); } });
  const error = await broken(request()); assert.equal(error.status, 503); assert.ok(!(await error.text()).includes('secret-key'));
});
test('user projection strips privileged fields and monthly counts use São Paulo', () => {
  const user = { uid: 'a', email: 'user@example.com', passwordHash: 'secret', passwordSalt: 'salt', customClaims: { admin: true }, metadata: { creationTime: '2026-12-01T01:00:00Z', lastSignInTime: '2026-12-03T12:00:00Z' } };
  const projected = publicUser(user); assert.equal(projected.passwordHash, undefined); assert.equal(projected.customClaims, undefined);
  assert.equal(monthKey(user.metadata.creationTime), '2026-11');
  const result = summarizeUsers([user], new Date(now)); assert.equal(result.active30, 1); assert.equal(result.months.find(m => m.month === '2026-11').count, 1);
});
test('sales unavailable is explicit and unknown queries are rejected', async () => {
  assert.equal((await loadAdminView('sales', new URLSearchParams(), {})).available, false);
  await assert.rejects(loadAdminView('unknown', new URLSearchParams(), {}), { status: 400 });
  await assert.rejects(loadAdminView('users', new URLSearchParams({ cursor: 'a'.repeat(2049) }), {}), { status: 400 });
});
