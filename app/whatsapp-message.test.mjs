import { test } from "node:test";
import assert from "node:assert/strict";
import { fillMessage, whatsappURL } from "./whatsapp-message.js";

const lead = { company: "Odonto Barra", location: "Salvador, BA" };
test("preenche empresa e cidade", () => {
  assert.equal(fillMessage("Oi {empresa} de {cidade}, {Empresa}!", lead), "Oi Odonto Barra de Salvador, Odonto Barra!");
});
test("lead só com o estado", () => {
  assert.equal(fillMessage("em {cidade}", { company: "X", location: "BA" }), "em sua região");
});
test("nome com símbolo não quebra o link", () => {
  const url = new URL(whatsappURL("https://wa.me/5571988880002", "Oi {empresa}", { company: "Silva & Filhos #1 $&", location: "" }));
  assert.equal(url.pathname, "/5571988880002");
  assert.equal(url.searchParams.get("text"), "Oi Silva & Filhos #1 $&");
});
test("sem mensagem, o link fica como antes", () => {
  assert.equal(whatsappURL("https://wa.me/5571988880002", "", lead), "https://wa.me/5571988880002");
});
test("clicar duas vezes ou trocar a mensagem não acumula texto", () => {
  const once = whatsappURL("https://wa.me/5571988880002", "Oi", lead);
  assert.equal(whatsappURL(once, "Olá", lead), "https://wa.me/5571988880002?text=Ol%C3%A1");
  assert.equal(whatsappURL(once, "", lead), "https://wa.me/5571988880002");
});
