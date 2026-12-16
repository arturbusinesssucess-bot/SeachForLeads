import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, describeDay, dueLeads } from './follow-up.js';

const now = new Date(2026, 11, 16, 23, 30);

test('soma dias virando mês e ano', () => {
  assert.equal(dayKey(now, 1), '2026-12-17');
  assert.equal(dayKey(now, 16), '2027-01-01');
});
test('descreve hoje, amanhã e atraso', () => {
  assert.equal(describeDay('2026-12-16', now), 'hoje');
  assert.equal(describeDay('2026-12-17', now), 'amanhã');
  assert.equal(describeDay('2026-12-15', now), 'atrasado 1 dia');
  assert.equal(describeDay('2026-12-13', now), 'atrasado 3 dias');
  assert.match(describeDay('2026-12-23', now), /quarta-feira, 23 de dezembro/);
});
test('só entram no aviso os de hoje e os atrasados, o mais antigo primeiro', () => {
  const leads = [{ id: 'hoje', followUp: '2026-12-16' }, { id: 'depois', followUp: '2026-12-17' },
    { id: 'atrasado', followUp: '2026-12-10' }, { id: 'sem' }, { id: 'lixo', followUp: 'abc' }, { id: 'nulo', followUp: null }];
  assert.deepEqual(dueLeads(leads, now).map((lead) => lead.id), ['atrasado', 'hoje']);
});
