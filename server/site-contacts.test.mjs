import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedSiteURL, findSiteContacts, isPublicAddress, readSiteContacts } from './site-contacts.mjs';

test('acha Instagram e WhatsApp nos links do site', () => {
  assert.deepEqual(readSiteContacts(`<a href="https://www.instagram.com/hotel.mar/">i</a>
    <a href="https://api.whatsapp.com/send?text=oi&amp;phone=5582999998888">z</a>`),
  { instagram: 'https://www.instagram.com/hotel.mar/', whatsapp: '+5582999998888' });
  assert.equal(readSiteContacts('<a href="https://wa.me/82999998888">').whatsapp, '+5582999998888');
});

test('ignora posts, links genéricos e páginas sem contato', () => {
  assert.deepEqual(readSiteContacts('<a href="https://instagram.com/p/abc/"></a><a href="https://instagram.com/explore/"></a>'),
    { instagram: null, whatsapp: null });
});

test('só aceita endereços públicos', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '192.168.0.4', '169.254.169.254', '172.20.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
    assert.equal(isPublicAddress(address), false, address);
  }
  assert.equal(isPublicAddress('8.8.8.8'), true);
  for (const url of ['http://localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'file:///etc/passwd', 'https://a.com:8443/', 'https://u:p@a.com/', 'http://2130706433/']) {
    assert.equal(allowedSiteURL(url), null, url);
  }
  assert.ok(allowedSiteURL('https://hotel.com.br/'));
});

test('site fora do ar não quebra nada', async () => {
  assert.deepEqual(await findSiteContacts('https://hotel.com.br/', async () => { throw new Error('x'); }), { instagram: null, whatsapp: null });
});
