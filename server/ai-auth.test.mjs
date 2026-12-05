import test from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify } from 'jose';
import { createAuthVerifier } from './ai-auth.mjs';
import { AIError } from './ai-core.mjs';

const currentDate = new Date('2026-12-05T15:00:00Z');
const now = Math.floor(currentDate.getTime() / 1000);
const issuer = 'https://auth.example.test';
const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const publicJWK = { ...await exportJWK(publicKey), kid: 'test-key', alg: 'EdDSA', use: 'sig' };
const keys = createLocalJWKSet({ keys: [publicJWK] });
const verifyToken = async (value) => (await jwtVerify(value, keys, { algorithms: ['EdDSA'], issuer, audience: issuer, currentDate })).payload;
const verify = createAuthVerifier({ verifyToken });
const claims = { iss: issuer, aud: issuer, sub: 'owner-uid', email: 'artur.business.sucess@gmail.com', emailVerified: true, role: 'authenticated' };
const token = (payload = {}, header = {}) => new SignJWT({ iat: now - 60, exp: now + 3000, ...claims, ...payload }).setProtectedHeader({ alg: 'EdDSA', kid: 'test-key', ...header }).sign(privateKey);
const request = (value) => new Request('https://searchforleads.vercel.app/api/ai', { headers: value ? { Authorization: value } : {} });
const options = { allowedEmails: ' Artur.Business.Sucess@gmail.com , second@example.com ' };
const error = (status, code) => (value) => value instanceof AIError && value.status === status && (!code || value.code === code);

test('verifies signed Neon tokens and normalizes the explicit server allowlist', async () => {
  assert.deepEqual(await verify(request(`Bearer ${await token()}`), options), { uid: 'owner-uid', email: 'artur.business.sucess@gmail.com' });
  assert.deepEqual(await verify(request(`Bearer ${await token({ email: 'SECOND@example.com' })}`), options), { uid: 'owner-uid', email: 'second@example.com' });
});

test('requires a well-formed bearer token', async () => {
  for (const value of [undefined, 'Basic abc', 'Bearer', 'Bearer a b', 'Bearer invalid', `Bearer ${'x'.repeat(8193)}`]) await assert.rejects(verify(request(value), options), error(401));
});

test('rejects expired tokens and invalid issuer, audience, or signatures', async () => {
  await assert.rejects(verify(request(`Bearer ${await token({ exp: now - 1 })}`), options), error(401));
  await assert.rejects(verify(request('Bearer invalid.token.value'), options), error(401));
  await assert.rejects(verify(request(`Bearer ${await token({ iss: 'https://attacker.test' })}`), options), error(401));
  await assert.rejects(verify(request(`Bearer ${await token({ aud: 'other' })}`), options), error(401));
  const parts = (await token()).split('.');
  parts[1] = Buffer.from(JSON.stringify({ ...claims, sub: 'forged-user' })).toString('base64url');
  await assert.rejects(verify(request(`Bearer ${parts.join('.')}`), options), error(401));
});

test('requires a nonempty Neon user ID of at most 128 characters', async () => {
  for (const sub of ['', '  ', 'x'.repeat(129), 123]) await assert.rejects(verify(request(`Bearer ${await token({ sub })}`), options), error(401));
});

test('requires a verified email and membership in the server allowlist', async () => {
  for (const emailVerified of [undefined, false, 'true', 1]) await assert.rejects(verify(request(`Bearer ${await token({ emailVerified })}`), options), error(403));
  for (const email of [undefined, '', 'stranger@example.com']) await assert.rejects(verify(request(`Bearer ${await token({ email })}`), options), error(403));
});

test('fails closed if the owner allowlist is missing or empty', async () => {
  for (const allowedEmails of [undefined, '', ' ,  , ']) await assert.rejects(verify(request(`Bearer ${await token()}`), { allowedEmails }), error(503, 'AI_NOT_CONFIGURED'));
  await assert.rejects(verify(request(), options), error(401));
});

test('does not expose token contents or verification details on failure', async () => {
  const raw = await token({ aud: 'private-project-marker' });
  await assert.rejects(verify(request(`Bearer ${raw}`), options), (value) => error(401)(value) && !value.message.includes(raw) && !value.message.includes('private-project-marker'));
});
