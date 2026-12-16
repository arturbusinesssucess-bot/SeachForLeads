import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchOverture } from './overture-search.mjs';
import { leadLocation, readLeadContact } from '../shared/lead-contact.mjs';

const { cities, interior } = JSON.parse(readFileSync(new URL('./data/overture/index.json', import.meta.url)));
const localities = JSON.parse(readFileSync(new URL('../public/brazil-localities.v1.json', import.meta.url)));
const namesOf = (state) => localities.states.find(({ code }) => code === state).municipalities.map(([, name]) => name);

function check(state, cityName, minimum) {
  assert.ok(namesOf(state).includes(cityName), cityName);
  const leads = searchOverture({ niche: 'Restaurantes', state, cityName });
  assert.ok(leads?.length > minimum, cityName);
  for (const lead of leads.slice(0, 40)) {
    const contact = readLeadContact(lead);
    assert.ok((contact.phone || contact.website || contact.instagram || contact.facebook || contact.whatsapp) && contact.mapsUrl && contact.address, `${cityName}: ${lead.company}`);
    assert.ok(leadLocation(lead, { cityName, state }).includes(cityName), `${cityName}: ${lead.location}`);
  }
}

test('as 27 capitais têm restaurantes com contato, endereço e Maps, com o nome que o app envia', () => {
  assert.equal(Object.keys(cities).length, 27);
  for (const [state, cityName] of Object.entries(cities)) check(state, cityName, 300);
});
test('as cidades grandes do interior também vêm com contato', () => {
  let total = 0;
  for (const [state, files] of Object.entries(interior)) for (const cityName of Object.keys(files)) { check(state, cityName, 40); total++; }
  assert.ok(total > 100);
});
test('sem cidade escolhida, a busca é feita na capital do estado', () => {
  for (const [state, capital] of Object.entries(cities)) {
    const leads = searchOverture({ niche: 'Dentistas', state, cityName: null });
    assert.deepEqual(leads, searchOverture({ niche: 'Dentistas', state, cityName: capital }));
    assert.ok(leads.length > 40, capital);
    assert.ok(leadLocation(leads[0], { cityName: null, state }).includes(capital), leads[0].location);
  }
});
test('cidades pequenas e nomes inventados seguem pelo servidor de sempre', () => {
  assert.equal(searchOverture({ niche: 'Restaurantes', state: 'SP', cityName: 'Borá' }), null);
  assert.equal(searchOverture({ niche: 'Restaurantes', state: 'BA', cityName: 'Campinas' }), null);
  assert.equal(searchOverture({ niche: 'Restaurantes', state: 'SP', cityName: 'constructor' }), null);
  assert.equal(searchOverture({ niche: 'Restaurantes', state: '../BA', cityName: 'Salvador' }), null);
  assert.equal(searchOverture({ niche: '../../index', state: 'BA', cityName: 'Salvador' }), null);
});
