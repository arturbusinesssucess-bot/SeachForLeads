import test from 'node:test';
import assert from 'node:assert/strict';
import { searchOverture } from './overture-search.mjs';
import { readLeadContact } from '../shared/lead-contact.mjs';

test('Salvador tem empresas com telefone, Maps e Facebook', () => {
  const leads = searchOverture({ niche: 'Restaurantes', state: 'BA', cityName: 'Salvador' });
  assert.ok(leads.length > 1000);
  for (const lead of leads.slice(0, 40)) {
    const contact = readLeadContact(lead);
    assert.ok(contact.phone && contact.mapsUrl && contact.address);
  }
  assert.ok(leads.some((lead) => readLeadContact(lead).facebook));
});
test('outras cidades e a busca no estado inteiro seguem pelo servidor de sempre', () => {
  assert.equal(searchOverture({ niche: 'Restaurantes', state: 'SP', cityName: 'Campinas' }), null);
  assert.equal(searchOverture({ niche: 'Restaurantes', state: 'BA', cityName: null }), null);
});
