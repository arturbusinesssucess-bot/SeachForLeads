const key = (uid) => `sfl:whatsapp-message:v1:${uid}`;
const maxLength = 1000;
const suggestion = "Oi! Encontrei a {empresa} no Google Maps e queria falar com o responsável. Posso te mostrar uma ideia pra trazer mais clientes aí em {cidade}?";
const sample = { company: "Odonto Barra", location: "Salvador, BA" };

export function fillMessage(template, { company = "", location = "" }) {
  const city = location.split(",")[0].trim();
  const values = {
    empresa: company.trim() || "sua empresa",
    cidade: city && !/^[A-Z]{2}$/u.test(city) ? city : "sua região",
  };
  return template.replace(/\{(empresa|cidade)\}/giu, (_, name) => values[name.toLowerCase()]);
}

export function whatsappURL(href, template, lead) {
  const url = new URL(href);
  url.search = "";
  const message = template.trim() ? fillMessage(template.trim(), lead) : "";
  return message ? `${url.href}?text=${encodeURIComponent(message)}` : url.href;
}

export function initializeWhatsappMessage() {
  const dialog = document.querySelector("#whatsapp-message-dialog");
  const field = dialog.querySelector("textarea");
  const preview = dialog.querySelector("[data-wa-preview]");
  const status = dialog.querySelector("[data-wa-status]");
  // Outside any view, so it can open over the results and over the CRM drawer alike.
  document.body.append(dialog);
  let uid = "";
  let template = "";

  function read() {
    try { return (uid && localStorage.getItem(key(uid)) || "").slice(0, maxLength); } catch { return ""; }
  }

  function showPreview() {
    preview.textContent = field.value.trim() ? fillMessage(field.value.trim(), sample) : "Sem mensagem: o WhatsApp abre com a conversa em branco.";
  }

  function save(value) {
    status.textContent = "";
    try {
      if (value) localStorage.setItem(key(uid), value);
      else localStorage.removeItem(key(uid));
    } catch {
      status.textContent = "Não foi possível salvar neste navegador.";
      return;
    }
    template = value;
    dialog.close();
  }

  // The link is completed at click time, so editing the message applies to rows already on screen.
  function prepare(event) {
    const link = event.target.closest?.("a[data-wa-company][href^='https://wa.me/']");
    if (link) link.href = whatsappURL(link.href, template, { company: link.dataset.waCompany, location: link.dataset.waLocation });
  }
  document.addEventListener("click", prepare, true);
  document.addEventListener("auxclick", prepare, true);
  document.addEventListener("contextmenu", prepare, true);

  document.addEventListener("click", (event) => {
    if (!event.target.closest?.("[data-wa-edit]")) return;
    field.value = template || suggestion;
    status.textContent = "";
    showPreview();
    dialog.showModal();
  });
  field.addEventListener("input", showPreview);
  dialog.addEventListener("click", (event) => {
    const insert = event.target.closest("[data-wa-insert]");
    if (insert) {
      const token = insert.dataset.waInsert;
      if (field.value.length + token.length <= maxLength) field.setRangeText(token, field.selectionStart, field.selectionEnd, "end");
      field.focus();
      showPreview();
    } else if (event.target.closest("[data-wa-cancel]")) dialog.close();
    else if (event.target.closest("[data-wa-clear]")) save("");
    else if (event.target.closest("[data-wa-save]")) save(field.value.trim());
  });

  return {
    setUser(next) {
      uid = next || "";
      template = read();
      if (dialog.open) dialog.close();
    },
  };
}
