import { CAKTO_CATALOG } from './cakto-billing.mjs';

const BASE = 'https://api.cakto.com.br/public_api';
const BILLABLE = new Set(['active', 'trial', 'late', 'paused']);
const ENDED = new Set(['canceled', 'expired', 'inactive']);
const MAX_PAGES = 5;

export class CaktoCancelError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function fail() { throw new CaktoCancelError('SUBSCRIPTION_CANCEL_FAILED'); }

async function call(fetchImpl, url, options = {}) {
  try {
    return await fetchImpl(url, { ...options, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
  } catch { fail(); }
}

async function readJson(response) {
  if (!response.ok) fail();
  try { return await response.json(); } catch { fail(); }
}

async function findSubscriptionIds(email, headers, fetchImpl) {
  const ids = new Set();
  for (const product of Object.keys(CAKTO_CATALOG.products)) {
    // Sem `status`, a Cakto omite pedidos `scheduled` (ex.: cobrança futura de um teste grátis).
    for (const status of [null, 'scheduled']) {
      for (let page = 1; ; page++) {
        if (page > MAX_PAGES) fail();
        const query = new URLSearchParams({ customer: email, product, limit: '100', page: String(page) });
        if (status) query.set('status', status);
        const body = await readJson(await call(fetchImpl, `${BASE}/orders/?${query}`, { headers }));
        if (!Array.isArray(body?.results)) fail();
        for (const order of body.results) {
          // O filtro da Cakto é uma busca: só vale pedido com e-mail idêntico e produto deste app.
          if (String(order?.customer?.email || '').trim().toLowerCase() !== email) continue;
          if (order?.product?.id !== product) continue;
          if (typeof order.subscription === 'string' && order.subscription) ids.add(order.subscription);
        }
        if (!body.next) break;
      }
    }
  }
  return ids;
}

/**
 * Cancela na Cakto as assinaturas do SearchForLeads deste e-mail.
 * Só retorna se todas terminaram canceladas; qualquer dúvida lança erro.
 */
export async function cancelCaktoSubscriptions({ sql, email, emailVerified, env = process.env, fetchImpl = fetch }) {
  const rows = await sql`SELECT status, last_order_id FROM sfl_cakto_subscriptions WHERE lower(email_key) = ${email}`;
  if (!emailVerified) {
    if (rows.length) throw new CaktoCancelError('EMAIL_NOT_VERIFIED');
    return { canceled: 0 };
  }

  const clientId = env.CAKTO_CLIENT_ID;
  const clientSecret = env.CAKTO_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    // Sem chave da API não dá para cancelar: bloqueia só quem veio da Cakto e ainda pode ser cobrado.
    if (rows.some((row) => row.last_order_id && ['active', 'trialing', 'past_due', 'paused'].includes(row.status))) fail();
    return { canceled: 0 };
  }

  const token = await readJson(await call(fetchImpl, `${BASE}/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret }),
  }));
  if (typeof token?.access_token !== 'string' || !token.access_token) fail();
  const headers = { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' };

  let canceled = 0;
  for (const id of await findSubscriptionIds(email, headers, fetchImpl)) {
    const url = `${BASE}/subscriptions/${encodeURIComponent(id)}/`;
    const subscription = await readJson(await call(fetchImpl, url, { headers }));
    if (ENDED.has(subscription?.status)) continue;
    if (!BILLABLE.has(subscription?.status)) fail();
    const response = await call(fetchImpl, `${url}cancel/`, { method: 'POST', headers });
    if (!response.ok && response.status !== 400) fail();
    // Confere o resultado em vez de confiar na resposta do cancelamento.
    const after = await readJson(await call(fetchImpl, url, { headers }));
    if (!ENDED.has(after?.status)) fail();
    canceled++;
  }
  return { canceled };
}
