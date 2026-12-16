import { callLeadPhone, dialLeadPhone, leadLocation, leadMapURL, readLeadContact } from "../shared/lead-contact.mjs?v=facebook-20261216";
const savedDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" });
const ratingFormat = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const amountFormat = new Intl.NumberFormat("pt-BR");
const contactStages = new Set(["contacted", "responded", "won"]);
const signalIcons = { check: "check", missing: "close", star: "star" };

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function addField(list, label, value, href) {
  const row = document.createElement("div");
  const content = element("dd", href ? "" : value);
  if (href) {
    const link = element("a", value);
    link.href = href;
    if (!href.startsWith("tel:")) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    content.append(link);
  }
  row.append(element("dt", label), content);
  list.append(row);
}

function signalItem([label, kind, visibleText]) {
  const ns = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(ns, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("focusable", "false");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `/public/app-icons/sprite.svg?v=heroicons-1#${signalIcons[kind] || "check"}`);
  icon.append(use);
  const item = document.createElement("li");
  item.dataset.signalIcon = kind;
  const text = element("span", visibleText ?? label);
  if (visibleText !== undefined) {
    const context = element("span", "Avaliação ");
    context.className = "crm-signal-context";
    text.prepend(context);
  }
  item.append(icon, text);
  return item;
}

export function initializeLeadDetails() {
  const actions = document.querySelector("#crm-contact-actions");
  const contactLinks = actions.querySelectorAll("[data-lead-action]");
  const signals = document.querySelector("#crm-lead-signals");
  const companyFields = document.querySelector("#crm-company-fields");
  let currentLead;
  let leadSignals = [];

  function clear() {
    currentLead = undefined;
  }

  function render(lead) {
    if (currentLead?.id !== lead.id) {
      clear();
    }
    currentLead = lead;
    const contact = readLeadContact(lead);
    const dial = dialLeadPhone(contact.phone);
    const urls = {
      whatsapp: contact.whatsapp || dial ? `https://wa.me/${(contact.whatsapp ?? dial).slice(1)}` : null,
      call: contact.phone ? `tel:${callLeadPhone(contact.phone)}` : null,
      maps: leadMapURL(lead, contact),
      instagram: contact.instagram,
      facebook: contact.facebook,
      website: contact.website,
    };
    for (const link of contactLinks) {
      const href = urls[link.dataset.leadAction];
      if (link.dataset.leadAction === "whatsapp") {
        link.dataset.waCompany = lead.company;
        link.dataset.waLocation = leadLocation(lead);
      }
      if (href) {
        link.href = href;
        link.removeAttribute("aria-disabled");
      } else {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
      }
    }
    const websiteLabel = contact.website ? "Site próprio informado"
      : contact.websiteChecked ? "Site não encontrado na busca" : "Site não informado";
    const rating = contact.rating === undefined ? undefined : ratingFormat.format(contact.rating);
    const reviewSource = contact.mapsUrl || /google maps/i.test(contact.source ?? "") ? " no Google" : "";
    const reviews = contact.reviewCount === undefined ? "Avaliações no Google não informadas"
      : `${amountFormat.format(contact.reviewCount)} ${contact.reviewCount === 1 ? "avaliação" : "avaliações"}${reviewSource}`;
    leadSignals = [
      [websiteLabel, contact.website ? "check" : "missing"],
      [contact.phone ? "Telefone informado" : "Telefone não informado", contact.phone ? "check" : "missing"],
      [rating === undefined ? "Avaliação não informada" : `Avaliação ${rating}`, "star", rating],
      [reviews, "star"],
      [contact.instagram ? "Instagram informado" : "Instagram não informado", contact.instagram ? "check" : "missing"],
      [contact.address ? "Endereço comercial informado" : "Endereço comercial não informado", contact.address ? "check" : "missing"],
    ];
    signals.replaceChildren(...leadSignals.map(signalItem));

    companyFields.replaceChildren();
    const timestamp = Date.parse(lead.savedAt);
    addField(companyFields, "Categoria", lead.category || "Não informada");
    addField(companyFields, "Cidade/Estado", leadLocation(lead) || "Não informada");
    addField(companyFields, "Endereço", contact.address ?? "Não informado", contact.address && urls.maps);
    addField(companyFields, "Telefone", contact.phone ?? "Não informado", urls.call);
    addField(companyFields, "Site", contact.website ? new URL(contact.website).hostname : "Não informado", contact.website);
    addField(companyFields, "Instagram", contact.instagram ? "Abrir perfil" : "Não informado", urls.instagram);
    addField(companyFields, "Facebook", contact.facebook ? "Abrir página" : "Não informado", contact.facebook);
    addField(companyFields, "Fonte do lead", contact.source ?? (lead.id.startsWith("vps:") ? "Busca" : "Busca de teste"));
    addField(companyFields, "Salvo no CRM", Number.isFinite(timestamp) ? savedDate.format(timestamp) : "Data não registrada");
    addField(companyFields, "Contato", lead.contacted === true || contactStages.has(lead.stage) ? "Contato iniciado" : "Aguardando contato");
  }
  return { render, clear };
}
