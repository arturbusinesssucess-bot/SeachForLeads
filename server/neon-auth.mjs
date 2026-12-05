import { createRemoteJWKSet, jwtVerify } from 'jose';
import { AdminError } from './admin-auth.mjs';

let remoteKeys;
function neonAuthBase(env = process.env) {
  const value = env.NEON_AUTH_BASE_URL || env.DATABASE_NEON_AUTH_BASE_URL || env.DATABASE_VITE_NEON_AUTH_URL;
  if (!value) throw new AdminError(503, 'NEON_AUTH_NOT_CONFIGURED');
  let url;
  try { url = new URL(value); } catch { throw new AdminError(503, 'NEON_AUTH_NOT_CONFIGURED'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new AdminError(503, 'NEON_AUTH_NOT_CONFIGURED');
  }
  return url.toString().replace(/\/$/, '');
}
export function getAuthBase(env = process.env) { return neonAuthBase(env); }

export async function verifyNeonToken(token, env = process.env) {
  if (typeof token !== 'string' || token.length > 8192 || token.split('.').length !== 3) throw new AdminError(401, 'AUTH_REQUIRED');
  const base = neonAuthBase(env);
  const origin = new URL(base).origin;
  remoteKeys ||= createRemoteJWKSet(new URL(`${base}/.well-known/jwks.json`));
  try {
    const { payload } = await jwtVerify(token, remoteKeys, { algorithms: ['EdDSA'], issuer: origin, audience: origin });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') throw new Error('invalid claims');
    return payload;
  } catch { throw new AdminError(401, 'AUTH_INVALID'); }
}

export async function authenticateNeonAdmin(request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1]
    || request.headers.get('cookie')?.match(/(?:^|;\s*)sfl_admin_api=([^;]+)/)?.[1];
  if (!token || token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
  const claims = await verifyNeonToken(token);
  if (claims.email.toLowerCase() !== 'artur.business.sucess@gmail.com' || claims.emailVerified !== true || claims.role !== 'authenticated') {
    throw new AdminError(403, 'ACCESS_DENIED');
  }
  return { uid: claims.sub, email: claims.email, name: typeof claims.name === 'string' ? claims.name : 'Artur' };
}

