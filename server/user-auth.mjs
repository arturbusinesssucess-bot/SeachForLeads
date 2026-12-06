import { verifyNeonToken } from './neon-auth.mjs';

class SearchAuthError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const denied = (status, code) => new SearchAuthError(status, code);

export async function verifySearchUser(request, { allowedEmails } = {}) {
  const authorization = request.headers.get('authorization');
  if (!authorization || authorization.length > 8192) throw denied(401, 'AUTH_REQUIRED');
  const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!bearer || /\s/u.test(bearer)) throw denied(401, 'AUTH_INVALID');

  let payload;
  try {
    payload = await verifyNeonToken(bearer);
    if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) throw denied(401, 'AUTH_INVALID');
  } catch { throw denied(401, 'AUTH_INVALID'); }

  const allowlist = new Set(typeof allowedEmails === 'string'
    ? allowedEmails.split(',').map((email) => email.trim().toLocaleLowerCase('en-US')).filter(Boolean)
    : []);
  if (!allowlist.size) throw denied(503, 'SEARCH_NOT_CONFIGURED');
  const email = typeof payload.email === 'string' ? payload.email.trim().toLocaleLowerCase('en-US') : '';
  if (!email || payload.emailVerified !== true || !allowlist.has(email)) throw denied(403, 'SEARCH_ACCESS_DENIED');
  return { uid: payload.sub, email };
}
