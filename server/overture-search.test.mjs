import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchOverture } from './overture-search.mjs';
import { leadLocation, readLeadContact } from '../shared/lead-contact.mjs';

const { cities } = JSON.parse(readFileSync(new URL('./data/overture/index.json', import.meta.url)));
const localities = JSON.parse(readFileSync(new URL('../public/brazil-localities.v1.json', import.meta.url)));

test('as 27 capitais têm restaurantes com telefone, endereço e Maps, com o nome que o app envia', () => {
  assert.equal(Object.keys(cities).length, 27);
  for (const [state, cityName] of Object.entries(cities)) {
    const names = localities.states.find(({ code }) => code === state).municipalities.map(([, name]) => name);
    assert.ok(names.includes(cityName), cityName);
    const leads = searchOverture({ niche: 'Restaurantes', state, cityName });
    assert.ok(leads?.length > 300, cityName);
    for (const lead of leads.slice(0, 40)) {
      const contact = readLeadContact(lead);
      assert.ok(contact.phone && contact.mapsUrl && contact.address, `${cityName}: ${lead.company}`);
      assert.match(leadLocation(lead, { cityName, state }), new RegExp(cityName));
    }
  }
});
test('outras cidades, o estado inteiro e nomes inventados seguem pelo servidor de sempre', () => {
  assert.equal(searchOverture({ niche: 'Restaurantes', state: 'SP', cityName: 'Campinas' }), null);
  assert.equal(searchOverture({ niche: 'Restaurantes', state: 'BA', cityName: null }), null);
  assert.equal(searchOverture({ niche: 'Restaurantes', state: '../BA', cityName: 'Salvador' }), null);
  assert.equal(searchOverture({ niche: '../../index', state: 'BA', cityName: 'Salvador' }), null);
});
