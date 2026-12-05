import { AIError } from './ai-core.mjs';
import { verifyNeonToken } from './neon-auth.mjs';

const invalidSession = () => new AIError(401, 'AUTH_INVALID', 'Sua sessão expirou ou é inválida. Entre novamente.');

export function createAuthVerifier({ verifyToken = verifyNeonToken } = {}) {
  return async function authenticate(request, { allowedEmails } = {}) {
    const authorization = request.headers.get('authorization');
    if (!authorization || authorization.length > 8192) throw new AIError(401, 'AUTH_REQUIRED', 'Entre na sua conta para usar a análise por IA.');
    const bearer = /^Bearer ([^\s]+)$/iu.exec(authorization);
    if (!bearer) throw invalidSession();
    let payload;
    try {
      payload = await verifyToken(bearer[1]);
      if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) throw invalidSession();
    } catch {
      throw invalidSession();
    }
    const allowlist = new Set(typeof allowedEmails === 'string' ? allowedEmails.split(',').map((email) => email.trim().toLocaleLowerCase('en-US')).filter(Boolean) : []);
    if (!allowlist.size) throw new AIError(503, 'AI_NOT_CONFIGURED', 'A análise por IA ainda não está disponível.');
    const email = typeof payload.email === 'string' ? payload.email.trim().toLocaleLowerCase('en-US') : '';
    if (!email || payload.emailVerified !== true || !allowlist.has(email)) throw new AIError(403, 'AI_ACCESS_DENIED', 'A análise por IA ainda não está liberada para esta conta.');
    return { uid: payload.sub, email };
  };
}

export const verifyAIUser = createAuthVerifier();
