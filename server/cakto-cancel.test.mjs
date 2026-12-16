import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancelCaktoSubscriptions } from './cakto-cancel.mjs';
import { CAKTO_CATALOG } from './cakto-billing.mjs';

const START = Object.keys(CAKTO_CATALOG.products)[0];
const email = 'cliente@example.com';
const env = { CAKTO_CLIENT_ID: 'id-teste', CAKTO_CLIENT_SECRET: 'segredo-teste' };
const sqlWith = (rows) => async () => rows;
const order = (subscription, over = {}) => ({ subscription, customer: { email }, product: { id: START }, ...over });

function fakeCakto({ orders = [], scheduled = [], subs = {}, cancelStatus = 200, cancelWorks = true, down = false }) {
  const canceled = [];
  const fetchImpl = async (input, options = {}) => {
    if (down) throw new Error('offline');
    const url = new URL(input);
    if (url.pathname.endsWith('/token/')) return Response.json({ access_token: 'token-teste' });
    if (url.pathname.endsWith('/orders/')) {
      const list = url.searchParams.get('status') === 'scheduled' ? scheduled : orders;
      return Response.json({ results: url.searchParams.get('product') === START ? list : [], next: null });
    }
    const match = url.pathname.match(/\/subscriptions\/([^/]+)\/(cancel\/)?$/);
    if (match[2]) {
      assert.equal(options.method, 'POST');
      canceled.push(match[1]);
      if (cancelWorks) subs[match[1]] = 'canceled';
      return Response.json({ detail: 'ok' }, { status: cancelStatus });
    }
    return Response.json({ id: match[1], status: subs[match[1]] });
  };
  return { fetchImpl, canceled };
}
const run = (cakto, over = {}) => cancelCaktoSubscriptions({ sql: sqlWith([]), email, emailVerified: true, env, fetchImpl: cakto.fetchImpl, ...over });

for (const status of ['active', 'trial', 'late', 'paused']) {
  test(`cancela assinatura ${status}`, async () => {
    const cakto = fakeCakto({ orders: [order('s1')], subs: { s1: status } });
    assert.deepEqual(await run(cakto), { canceled: 1 });
    assert.deepEqual(cakto.canceled, ['s1']);
  });
}
test('acha teste grátis com pedido agendado', async () => {
  const cakto = fakeCakto({ scheduled: [order('s2')], subs: { s2: 'trial' } });
  await run(cakto);
  assert.deepEqual(cakto.canceled, ['s2']);
});
test('conta sem assinatura não cancela nada', async () => {
  const cakto = fakeCakto({});
  assert.deepEqual(await run(cakto), { canceled: 0 });
});
test('assinatura já cancelada não é chamada de novo', async () => {
  const cakto = fakeCakto({ orders: [order('s1')], subs: { s1: 'canceled' } });
  await run(cakto);
  assert.deepEqual(cakto.canceled, []);
});
test('não toca em assinatura de outro cliente', async () => {
  const cakto = fakeCakto({ orders: [order('s9', { customer: { email: 'x' + email } })], subs: { s9: 'active' } });
  await run(cakto);
  assert.deepEqual(cakto.canceled, []);
});
test('não toca em assinatura de outro produto', async () => {
  const cakto = fakeCakto({ orders: [order('s9', { product: { id: 'outro-produto' } })], subs: { s9: 'active' } });
  await run(cakto);
  assert.deepEqual(cakto.canceled, []);
});
test('erro da Cakto no cancelamento bloqueia', async () => {
  const cakto = fakeCakto({ orders: [order('s1')], subs: { s1: 'active' }, cancelStatus: 500, cancelWorks: false });
  await assert.rejects(run(cakto), { code: 'SUBSCRIPTION_CANCEL_FAILED' });
});
test('resposta 200 sem cancelar de verdade bloqueia', async () => {
  const cakto = fakeCakto({ orders: [order('s1')], subs: { s1: 'active' }, cancelWorks: false });
  await assert.rejects(run(cakto), { code: 'SUBSCRIPTION_CANCEL_FAILED' });
});
test('Cakto fora do ar bloqueia', async () => {
  await assert.rejects(run(fakeCakto({ down: true })), { code: 'SUBSCRIPTION_CANCEL_FAILED' });
});
test('sem chave da API e com plano pago bloqueia', async () => {
  await assert.rejects(run(fakeCakto({}), { env: {}, sql: sqlWith([{ status: 'active', last_order_id: 'o1' }]) }), { code: 'SUBSCRIPTION_CANCEL_FAILED' });
});
test('sem chave da API e sem plano deixa excluir', async () => {
  assert.deepEqual(await run(fakeCakto({}), { env: {} }), { canceled: 0 });
});
test('teste interno, sem compra na Cakto, deixa excluir', async () => {
  assert.deepEqual(await run(fakeCakto({}), { env: {}, sql: sqlWith([{ status: 'trialing', last_order_id: null }]) }), { canceled: 0 });
});
test('e-mail não confirmado não cancela a assinatura de ninguém', async () => {
  const cakto = fakeCakto({ orders: [order('s1')], subs: { s1: 'active' } });
  await assert.rejects(run(cakto, { emailVerified: false, sql: sqlWith([{ status: 'active', last_order_id: 'o1' }]) }), { code: 'EMAIL_NOT_VERIFIED' });
  assert.deepEqual(await run(cakto, { emailVerified: false }), { canceled: 0 });
  assert.deepEqual(cakto.canceled, []);
});
