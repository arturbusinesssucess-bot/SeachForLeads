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
function setup({ available = 100, seenTableBroken = false, perQuery = Infinity, failAfter = Infinity, phoneFor = () => undefined } = {}) {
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
      if (asked.length > failAfter) return Response.json({ error: 'rate-limited' }, { status: 429 });
      // Como o servidor de busca: uma pesquisa no Google para cada 60 empresas pedidas.
      const reachable = Math.min(quantity, available, perQuery * Math.ceil(quantity / 60));
      return Response.json({ leads: Array.from({ length: reachable }, (_, i) => ({ id: `p${i}`, company: `Empresa ${i}`, location: 'Salvador, BA', phone: phoneFor(i), whatsapp: phoneFor(i) })) });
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
  assert.deepEqual(ids(other), range(10, 20));
  assert.equal(other.skipped, 10);
});
test('se o histórico falhar, a busca continua funcionando', async () => {
  const { search, used } = setup({ seenTableBroken: true });
  assert.deepEqual(ids(await search()), range(0, 10));
  assert.equal(used(), 10);
});

test('pediu 10 e a primeira pesquisa só achou 3: continua até dar 10', async () => {
  const { search, used } = setup({ perQuery: 3 });
  const result = await search({ onlyNew: false });
  assert.equal(result.leads.length, 10);
  assert.equal(used(), 10);
});
test('se a região só tem 5, entrega 5 e desconta 5', async () => {
  const { search, asked, used } = setup({ available: 5 });
  assert.equal((await search()).leads.length, 5);
  assert.equal(used(), 5);
  assert.ok(asked.length <= 3);
});
test('achou tudo de primeira: não faz pesquisa extra no Google', async () => {
  const { search, asked } = setup();
  await search();
  assert.deepEqual(asked, [10]);
});
test('se a pesquisa extra falhar, entrega o que já achou', async () => {
  const { search, used } = setup({ perQuery: 3, failAfter: 1 });
  assert.equal((await search()).leads.length, 3);
  assert.equal(used(), 3);
});

const everyThirdMobile = (i) => (i % 3 ? '(71) 3333-1234' : '(71) 99999-1234');
test('só com WhatsApp: pula os fixos e continua até dar a quantidade', async () => {
  const { search, used } = setup({ phoneFor: everyThirdMobile });
  const result = await search({ onlyWhatsapp: true });
  assert.equal(result.leads.length, 10);
  assert.ok(result.leads.every((lead) => Number(lead.id.slice(5)) % 3 === 0));
  assert.equal(result.skipped, 0);
  assert.equal(used(), 10);
});
test('só com WhatsApp: se ninguém tem, não desconta nada e para no teto', async () => {
  const { search, asked, used } = setup({ available: 900, phoneFor: () => '(71) 3333-1234' });
  assert.deepEqual((await search({ onlyWhatsapp: true })).leads, []);
  assert.equal(used(), 0);
  assert.ok(Math.max(...asked) <= 420 && asked.length <= 3);
});
