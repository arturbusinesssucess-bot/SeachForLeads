import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshLead } from './lead-refresh.mjs';

function setup(leads) {
  const done = new Set();
  const sql = async (strings, ...values) => {
    const text = strings.join('?');
    if (text.includes('FROM sfl_workspaces')) return [{ data: { leads } }];
    if (text.includes('count(*)')) return [{ total: done.size }];
    if (text.includes('INSERT INTO sfl_lead_refresh')) { if (done.has(values[1])) return []; done.add(values[1]); return [{ lead_id: values[1] }]; }
    if (text.includes('DELETE')) done.delete(values[1]);
    return [];
  };
  return { sql, done };
}
const saved = [{ id: 'vps:abc', company: 'Casarão de Pedra', location: 'Maraú, BA' }];
const found = [{ id: 'vps:outro', phone: '1' }, { id: 'vps:abc', company: 'Casarão de Pedra', phone: '(73) 3259-2029', instagram: 'https://www.instagram.com/casarao/', location: 'Maraú, BA' }];

test('completa o lead salvo com os dados do mesmo lugar no Google, uma vez só', async () => {
  const { sql } = setup(saved);
  let calls = 0;
  const search = async () => { calls += 1; return found; };
  assert.deepEqual(await refreshLead(sql, 'u1', 'vps:abc', search), { lead: { phone: '(73) 3259-2029', instagram: 'https://www.instagram.com/casarao/', location: 'Maraú, BA' } });
  assert.deepEqual(await refreshLead(sql, 'u1', 'vps:abc', search), { lead: null });
  assert.equal(calls, 1);
});
test('não pesquisa lead que não está no CRM da conta', async () => {
  const { sql } = setup(saved);
  assert.deepEqual(await refreshLead(sql, 'u1', 'vps:inventado', async () => assert.fail()), { lead: null });
});
test('se o Google falhar, dá para tentar de novo depois', async () => {
  const { sql, done } = setup(saved);
  await assert.rejects(refreshLead(sql, 'u1', 'vps:abc', async () => { throw new Error('fora'); }));
  assert.equal(done.size, 0);
});
test('acha a empresa pelo nome quando o Google trocou o id', async () => {
  const { sql } = setup(saved);
  const leads = [{ id: 'vps:novo', company: 'Pousada e Restaurante Casarão de Pedra', phone: '(73) 3259-2029' }, { id: 'vps:x', company: 'Hotel Sol' }];
  assert.deepEqual(await refreshLead(sql, 'u1', 'vps:abc', async () => leads), { lead: { phone: '(73) 3259-2029' } });
});
test('com duas empresas parecidas, não chuta', async () => {
  const { sql } = setup(saved);
  const leads = [{ id: 'vps:a', company: 'Pousada Casarão de Pedra' }, { id: 'vps:b', company: 'Bar Casarão de Pedra' }];
  assert.deepEqual(await refreshLead(sql, 'u1', 'vps:abc', async () => leads), { lead: null });
});
