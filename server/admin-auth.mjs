export const ADMIN_OWNER = Object.freeze({ email: 'artur.business.sucess@gmail.com' });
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
