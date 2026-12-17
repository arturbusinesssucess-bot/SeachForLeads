import { AdminError } from '../server/admin-auth.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { neonSql, ensureNeonSchema } from '../server/neon-db.mjs';
import { deleteAccount, AccountDeleteError } from '../server/account-delete.mjs';

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

function errorResponse(error, status) {
  return Response.json({ error }, { status, headers });
}

export async function POST(request) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin)
    || (!origin && request.headers.get('sec-fetch-site') === 'cross-site')) {
    return errorResponse('ORIGIN_NOT_ALLOWED', 403);
  }

  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (!token || token.length > 8192) return errorResponse('AUTH_REQUIRED', 401);

  try {
    const claims = await verifyNeonToken(token);
    if (claims.role !== 'authenticated' || typeof claims.email !== 'string' || !claims.email.trim()) {
      return errorResponse('ACCESS_DENIED', 403);
    }
    const env = process.env;
    if (!env.DATABASE_NEON_PROJECT_ID || !env.NEON_BRANCH_ID || !env.NEON_API_KEY) {
      return errorResponse('DELETE_ACCOUNT_NOT_CONFIGURED', 503);
    }
    const sql = await ensureNeonSchema(neonSql(env));
    await deleteAccount({ sql, env, userId: claims.sub, email: claims.email, emailVerified: claims.emailVerified === true });
    return Response.json({ deleted: true }, { headers });
  } catch (error) {
    if (error instanceof AccountDeleteError) return errorResponse(error.code, error.status);
    const status = error instanceof AdminError ? error.status : 503;
    return errorResponse(error instanceof AdminError ? error.code : 'DELETE_ACCOUNT_UNAVAILABLE', status);
  }
}

export function GET() {
  return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
}
