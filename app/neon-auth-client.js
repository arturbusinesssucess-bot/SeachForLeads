import { createAuthClient } from '@neon/neon-js/auth';
import { BetterAuthVanillaAdapter } from '@neon/neon-js/auth/vanilla/adapters';

let authPromise;

export async function getNeonAuth() {
  if (!authPromise) {
    authPromise = (async () => {
      const response = await fetch('/api/auth-config', { cache: 'no-store' });
      const config = await response.json().catch(() => ({}));
      if (!response.ok || typeof config.authBaseUrl !== 'string') throw new Error('NEON_AUTH_NOT_CONFIGURED');
      return createAuthClient(config.authBaseUrl, {
        adapter: BetterAuthVanillaAdapter({ fetchOptions: { credentials: 'include' } }),
      });
    })().catch((error) => { authPromise = undefined; throw error; });
  }
  return authPromise;
}
export async function readNeonSession(client) {
  const result = await client.getSession();
  const source = result?.data?.user;
  if (!source) return null;
  return {
    ...source,
    uid: source.id,
    displayName: source.name || '',
    emailVerified: source.emailVerified === true,
    providerData: [],
    getIdToken: async () => result?.data?.session?.token || null,
  };
}

