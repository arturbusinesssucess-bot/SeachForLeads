import test from 'node:test';
import assert from 'node:assert/strict';
import { hasLikelyWhatsapp } from '../shared/lead-contact.mjs';

test('celular conta como WhatsApp, fixo e sem número não', () => {
  assert.equal(hasLikelyWhatsapp({ phone: '(71) 99999-1234', whatsapp: '+5571999991234' }), true);
  assert.equal(hasLikelyWhatsapp({ phone: '(71) 3333-1234', whatsapp: '+557133331234' }), false);
  assert.equal(hasLikelyWhatsapp({ phone: '0800 123 4567', whatsapp: '+5508001234567' }), false);
  assert.equal(hasLikelyWhatsapp({}), false);
});

test('link de WhatsApp da empresa vale mesmo com telefone fixo', () => {
  assert.equal(hasLikelyWhatsapp({ phone: '(71) 3333-1234', whatsapp: '+5571988887777' }), true);
  assert.equal(hasLikelyWhatsapp({ whatsapp: '+5571988887777' }), true);
});
