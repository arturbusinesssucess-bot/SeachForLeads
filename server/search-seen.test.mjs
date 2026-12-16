import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Login e banco são injetados abaixo; as bibliotecas reais não são usadas neste teste.
const stubs = {
  jose: 'export const createRemoteJWKSet = () => {}; export const jwtVerify = () => {};',
  '@neondatabase/serverless': 'export const neon = () => {};',
};
register(`data:text/javascript,${encodeURIComponent(`
  const stubs = ${JSON.stringify(stubs)};
  export async function resolve(specifier, context, next) {
    if (stubs[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
    return next(specifier, context);
  }
`)}`);
const { createSearchTrialHandler } = await import('../api/search-trial.mjs');

// Banco e fonte de mentira: o teste passa pela API inteira, sem rede.
function setup({ available = 100, seenTableBroken = false } = {}) {
  const seen = [];
  let used = 0;
  const asked = [];
  const sql = async (strings, ...values) => {
    const text = strings.join('?');
    if (text.includes('sfl_search_seen') && !text.includes('CREATE')) {
      if (seenTableBroken) throw new Error('tabela indisponível');
      if (text.includes('count(*)')) return [{ total: seen.filter((row) => row.scope === values[1]).length }];
      if (text.includes('SELECT DISTINCT')) return seen.filter((row) => values[1].includes(row.id)).map((row) => ({ lead_id: row.id }));
      for (const id of values[2]) if (!seen.some((row) => row.scope === values[1] && row.id === id)) seen.push({ scope: values[1], id });
      return [];
    }
    if (text.includes('FROM sfl_cakto_subscriptions')) return [{ plan: 'Start', billing_period: 'monthly', status: 'active', access_until: '2999-01-01' }];
    if (text.includes('SELECT companies_used')) return [{ companies_used: used }];
    if (text.includes('INSERT INTO sfl_cakto_search_usage')) { used += values[2]; return [{ companies_used: used }]; }
    if (text.includes('UPDATE sfl_cakto_search_usage')) { used += values[0]; return []; }
    return [];
  };
  const handler = createSearchTrialHandler({
    env: { LEAD_SEARCH_URL: 'https://busca.test/search' },
    getSql: () => sql,
    authenticateUser: async () => ({ sub: 'u1', email: 'a@example.com', emailVerified: true }),
    fetchSearch: async (_url, options) => {
      const { quantity } = JSON.parse(options.body);
      asked.push(quantity);
      return Response.json({ leads: Array.from({ length: Math.min(quantity, available) }, (_, i) => ({ id: `p${i}`, company: `Empresa ${i}`, location: 'Salvador, BA' })) });
    },
  });
  const search = async (over = {}) => {
    const response = await handler(new Request('https://app.test/api/search-trial', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ niche: 'Dentista', state: 'BA', stateName: 'Bahia', cityId: 2927408, cityName: 'Salvador', quantity: 10, onlyNew: true, ...over }),
    }));
    assert.equal(response.status, 200);
    return response.json();
  };
  return { search, asked, used: () => used };
}
const ids = (result) => result.leads.map((lead) => lead.id);
const range = (from, to) => Array.from({ length: to - from }, (_, i) => `vps:p${from + i}`);

test('a segunda busca igual traz as próximas, sem repetir', async () => {
  const { search, used } = setup();
  assert.deepEqual(ids(await search()), range(0, 10));
  assert.deepEqual(ids(await search()), range(10, 20));
  assert.deepEqual(ids(await search()), range(20, 30));
  assert.equal(used(), 30);
});
test('só desconta as novas que vieram', async () => {
  const { search, used } = setup({ available: 14 });
  await search();
  const second = await search();
  assert.deepEqual(ids(second), range(10, 14));
  assert.equal(second.skipped, 10);
  assert.equal(used(), 14);
  assert.equal(second.usage.companies, 14);
});
test('quando já viu todas, não desconta nada', async () => {
  const { search, used } = setup({ available: 10 });
  await search();
  const again = await search();
  assert.deepEqual(again.leads, []);
  assert.equal(again.skipped, 10);
  assert.equal(used(), 10);
});
test('com a opção desligada, funciona como antes', async () => {
  const { search, asked, used } = setup();
  await search();
  assert.deepEqual(ids(await search({ onlyNew: false })), range(0, 10));
  assert.deepEqual(asked, [10, 10]);
  assert.equal(used(), 20);
});
test('app antigo, que não manda a opção, funciona como antes', async () => {
  const { search } = setup();
  await search();
  assert.deepEqual(ids(await search({ onlyNew: undefined })), range(0, 10));
});
test('empresa vista numa busca não volta em outra parecida', async () => {
  const { search } = setup();
  await search();
  const other = await search({ niche: 'Clínica odontológica' });
  assert.deepEqual(other.leads, []);
  assert.equal(other.skipped, 10);
});
test('se o histórico falhar, a busca continua funcionando', async () => {
  const { search, used } = setup({ seenTableBroken: true });
  assert.deepEqual(ids(await search()), range(0, 10));
  assert.equal(used(), 10);
});
