export const ADMIN_OWNER = Object.freeze({ uid: '6vObXtFcSkaQV0Qts5geKTqns3w1', email: 'artur.business.sucess@gmail.com' });
export class AdminError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export function bearerToken(request) {
  const value = request.headers.get('authorization') || '';
  if (value) {
    if (value.length > 8192 || !/^Bearer [^\s]+$/.test(value)) throw new AdminError(401, 'AUTH_REQUIRED');
    return value.slice(7);
  }
  const session = request.headers.get('cookie')?.match(/(?:^|;\s*)sfl_admin_api=([^;]+)/)?.[1];
  if (!session || session.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
  return session;
}
export async function authenticateAdmin(request, auth, now = Date.now(), { requireRecent = Boolean(request.headers.get('authorization')) } = {}) {
  const token = bearerToken(request);
  let claims;
  try { claims = await auth.verifyIdToken(token, true); }
  catch { throw new AdminError(401, 'AUTH_INVALID'); }
  if (claims.uid !== ADMIN_OWNER.uid || claims.email !== ADMIN_OWNER.email || claims.email_verified !== true
    || claims.firebase?.sign_in_provider !== 'google.com') throw new AdminError(403, 'ACCESS_DENIED');
  // Recheck the current account, not just the claims issued at login.
  const user = await auth.getUser(ADMIN_OWNER.uid);
  if (user.disabled || !user.emailVerified || user.email !== ADMIN_OWNER.email) throw new AdminError(403, 'ACCESS_DENIED');
  if (requireRecent && (!Number.isInteger(claims.auth_time) || claims.auth_time * 1000 > now
    || now - claims.auth_time * 1000 > 15 * 60 * 1000)) throw new AdminError(428, 'REAUTH_REQUIRED');
  return { uid: ADMIN_OWNER.uid, email: ADMIN_OWNER.email, name: user.displayName || 'Artur' };
}

