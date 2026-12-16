import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimTrial, isDisposableEmail, normalizeEmail, rememberTrialBeforeDelete } from './trial-guard.mjs';

// Banco de mentira com as duas tabelas que o bloqueio usa.
function db(subscriptions = []) {
  const used = new Set();
  const sql = async (strings, ...values) => {
    const text = strings.join('?');
    if (text.includes('split_part')) return subscriptions.filter((email) => values[0].includes(email.split('@')[1])).map((email_key) => ({ email_key }));
    if (text.includes('SELECT email_key')) return subscriptions.filter((email) => email === values[0]).map((email_key) => ({ email_key }));
    if (text.includes('unnest')) { values[0].forEach((key) => used.add(key)); return []; }
    if (text.includes('INSERT INTO sfl_trial_used')) {
      if (used.has(values[0])) return [];
      used.add(values[0]);
      return [{ email_hash: values[0] }];
    }
    throw new Error(`consulta inesperada: ${text}`);
  };
  return { sql, used, subscriptions };
}

test('cliente novo ganha o teste', async () => {
  assert.equal(await claimTrial(db().sql, 'maria@gmail.com'), true);
});
test('o mesmo e-mail não ganha duas vezes', async () => {
  const { sql } = db();
  await claimTrial(sql, 'maria@gmail.com');
  assert.equal(await claimTrial(sql, 'maria@gmail.com'), false);
});
test('apagar a conta e criar de novo não devolve o teste', async () => {
  const state = db(['joao@empresa.com.br']);
  await rememberTrialBeforeDelete(state.sql, 'joao@empresa.com.br', 'u1');
  state.subscriptions.length = 0;
  assert.equal(await claimTrial(state.sql, 'joao@empresa.com.br'), false);
});
test('apagar uma conta que nunca teve plano não gasta o teste', async () => {
  const { sql, used } = db();
  await rememberTrialBeforeDelete(sql, 'nunca@empresa.com.br', 'u2');
  assert.equal(used.size, 0);
});
test('variações do Gmail são a mesma pessoa', async () => {
  const { sql } = db();
  await claimTrial(sql, 'joao@gmail.com');
  for (const email of ['joao+1@gmail.com', 'jo.ao@gmail.com', 'J.O.A.O+abc@GMail.com', 'joao@googlemail.com']) {
    assert.equal(await claimTrial(sql, email), false, email);
  }
});
test('quem já tinha teste antes desta mudança também não repete', async () => {
  assert.equal(await claimTrial(db(['jo.ao@gmail.com']).sql, 'joao+2@gmail.com'), false);
});
test('fora do Gmail, ponto e + continuam sendo e-mails diferentes', () => {
  assert.notEqual(normalizeEmail('jo.ao@empresa.com.br'), normalizeEmail('joao@empresa.com.br'));
  assert.notEqual(normalizeEmail('joao+1@empresa.com.br'), normalizeEmail('joao@empresa.com.br'));
});
test('e-mail descartável é barrado, inclusive em subdomínio', () => {
  for (const email of ['x@mailinator.com', 'x@YOPMAIL.com', 'x@abc.mailinator.com', 'x@temp-mail.org']) assert.equal(isDisposableEmail(email), true, email);
});
test('e-mail normal não é barrado', () => {
  for (const email of ['x@gmail.com', 'x@hotmail.com', 'x@outlook.com.br', 'x@uol.com.br', 'x@icloud.com', 'x@minhaempresa.com.br', 'x@notmailinator.com']) assert.equal(isDisposableEmail(email), false, email);
});
