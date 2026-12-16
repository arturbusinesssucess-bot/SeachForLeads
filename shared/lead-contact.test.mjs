import assert from "node:assert/strict";
import test from "node:test";
import { readLeadContact } from "./lead-contact.mjs";

const base = { id: "x", company: "Clínica", location: "Campinas, SP", category: "c", stage: "new" };

test("phone from Google also enables WhatsApp", () => {
  const c = readLeadContact({ ...base, phone: "(19) 99876-5432", whatsapp: "(19) 99876-5432" });
  assert.equal(c.phone, "(19) 99876-5432");
  assert.equal(c.whatsapp, "+5519998765432");
});

test("a normal website stays as the site", () => {
  const c = readLeadContact({ ...base, website: "https://www.clinica.com.br/" });
  assert.equal(c.website, "https://www.clinica.com.br/");
  assert.equal(c.instagram, undefined);
});

test("an Instagram link in the site field becomes the Instagram profile", () => {
  for (const site of ["https://www.instagram.com/clinica.sorriso/", "http://instagram.com/clinica.sorriso?igshid=abc", "instagram.com/clinica.sorriso"]) {
    const c = readLeadContact({ ...base, website: site });
    assert.equal(c.instagram, "https://www.instagram.com/clinica.sorriso/", site);
    assert.equal(c.website, undefined, site);
  }
});

test("a WhatsApp link in the site field becomes WhatsApp and not a site", () => {
  const c = readLeadContact({ ...base, website: "https://wa.me/5519998765432" });
  assert.equal(c.whatsapp, "+5519998765432");
  assert.equal(c.website, undefined);
  assert.equal(readLeadContact({ ...base, website: "https://api.whatsapp.com/send?phone=5519998765432" }).whatsapp, "+5519998765432");
});

test("the phone WhatsApp wins over a WhatsApp link in the site field", () => {
  const c = readLeadContact({ ...base, whatsapp: "(19) 3000-1000", website: "https://wa.me/5519998765432" });
  assert.equal(c.whatsapp, "+551930001000");
});

test("an Instagram post or page that is not a profile stays as a plain link", () => {
  const c = readLeadContact({ ...base, website: "https://www.instagram.com/p/AbCdEf/" });
  assert.equal(c.instagram, undefined);
  assert.equal(c.website, "https://www.instagram.com/p/AbCdEf/");
});

test("an explicit Instagram field wins and the site is kept", () => {
  const c = readLeadContact({ ...base, instagram: "@oficial", website: "https://clinica.com.br" });
  assert.equal(c.instagram, "https://www.instagram.com/oficial/");
  assert.equal(c.website, "https://clinica.com.br/");
});

test("unsafe links are ignored", () => {
  const c = readLeadContact({ ...base, website: "javascript:alert(1)", instagram: "https://evil.example/instagram.com/x" });
  assert.equal(c.website, undefined);
  assert.equal(c.instagram, undefined);
});

test("números que o Google publica sem DDD, 4004 ou com traço especial aparecem", () => {
  for (const phone of ["4004-1234", "3003 1234", "3333-1234", "99999-1234", "0800 722 1234"]) {
    assert.equal(readLeadContact({ phone }).phone, phone);
  }
  assert.equal(readLeadContact({ phone: "(71) 99999\u20111234" }).phone, "(71) 99999-1234");
  assert.equal(readLeadContact({ phone: "(71)\u00a099999\u20131234", whatsapp: true }).whatsapp, "+5571999991234");
});

test("4004 e 0800 não ganham botão de WhatsApp", () => {
  for (const phone of ["4004-1234", "0800 722 1234"]) {
    assert.equal(readLeadContact({ phone, whatsapp: phone }).whatsapp, undefined);
  }
});

test("texto que não é telefone continua de fora", () => {
  for (const phone of ["123", "ligue já", "<b>12345678</b>"]) {
    assert.equal(readLeadContact({ phone }).phone, undefined);
  }
});
