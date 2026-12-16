import { dialLeadPhone, leadLocation, leadMapURL, readLeadContact } from "../shared/lead-contact.mjs?v=facebook-20261216";
import { getDefaultPipeline, getPipeline } from "./pipeline.js?v=mobile-sync-20261126";
import { appLoading } from "./app-loading.js?v=app-loading-skeleton-v2";
import { showToast } from "./toast.js?v=app-toast-20261214";
import { setAvatarGradient } from "../public/user-avatar.v1.js?v=avatar-gradients-20261207";
import { initializeFollowUp } from "./follow-up.js?v=card-20261216";

const limit = 900;
const defaultSearchQuantity = 40;
const quantityPresetValues = [10, 20, 40];
let crmLimit = 10;
const trialLoadingMs = 10000;
const ratingFormat = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const countFormat = new Intl.NumberFormat("pt-BR");
const cacheKey = (uid) => `sfl:search-trial:cache:v1:${uid}`;
const lastSearchKey = (uid) => `sfl:search-trial:last-result:v1:${uid}`;
const contactedStages = new Set(["contacted", "responded", "won"]);

function readSaved(key, fallback = []) {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("invalid-trial-data");
  return readLeads(parsed);
}

function isLead(lead) {
  return lead && typeof lead.id === "string" && lead.id.trim()
    && [lead.company, lead.location, lead.category, lead.stage].every((field) => typeof field === "string");
}

function readLeads(value) {
  const unique = new Map();
  for (const lead of Array.isArray(value) ? value : []) {
    if (!isLead(lead) || unique.has(lead.id)) continue;
    unique.set(lead.id, lead);
    if (unique.size === crmLimit) break;
  }
  return [...unique.values()];
}

function readSearchResults(value) {
  const unique = new Map();
  for (const lead of Array.isArray(value) ? value : []) {
    if (!isLead(lead) || unique.has(lead.id)) continue;
    unique.set(lead.id, lead);
    if (unique.size === limit) break;
  }
  return [...unique.values()];
}

function readLastSearch(uid) {
  try {
    const raw = localStorage.getItem(lastSearchKey(uid));
    if (!raw || raw.length > 1_500_000) return null;
    const result = JSON.parse(raw);
    if (!result || !Array.isArray(result.leads) || result.leads.length > limit || typeof result.scope !== "string"
      || !result.scope.trim() || result.scope.length > 220 || !["trial", "live"].includes(result.mode)) return null;
    if (!result.leads.every(isLead)) return null;
    return { leads: readSearchResults(result.leads), scope: result.scope, mode: result.mode };
  } catch { return null; }
}

const opportunities = {
  hot: { rank: 0, label: "🔥 Quente", reason: "Não tem site e tem telefone ou WhatsApp" },
  warm: { rank: 1, label: "🟡 Morna", reason: "Não tem site, mas tem Instagram" },
  cold: { rank: 2, label: "⚪ Fria", reason: "Já tem site ou não tem como entrar em contato" },
};

function leadOpportunity(lead) {
  const { website, instagram, whatsapp, phone } = readLeadContact(lead);
  if (website) return opportunities.cold;
  if (instagram) return opportunities.warm;
  return whatsapp || dialLeadPhone(phone) ? opportunities.hot : opportunities.cold;
}

function csvCell(value) {
  const text = String(value);
  const safe = /^\s*[=+@-]|^[\t\r\n]/u.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function foundLeadCount(count) {
  return count === 1 ? "1 lead encontrado" : `${countFormat.format(count)} leads encontrados`;
}

async function waitForTrialStep(startedAt, offset, signal) {
  const remaining = startedAt + offset - performance.now();
  if (remaining > 0 && !signal.aborted) {
    await new Promise((resolve) => {
      const finish = () => {
        window.clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = window.setTimeout(finish, remaining);
      signal.addEventListener("abort", finish, { once: true });
    });
  }
  signal.throwIfAborted();
}

export function initializeSearchTrial({ form, criteria, rows, showSearchScreen, leadDetails, onCRMReady, onProgress = () => {}, onAccess = () => {}, onUsageCRM = () => {}, onSearchResult = () => {}, onLeadDeleted = () => {} }) {
  const status = document.querySelector("#search-status");
  const quantityInput = form.querySelector("#search-quantity");
  const quantityHelp = form.querySelector("#search-quantity-help");
  const quantityPresets = [...form.querySelectorAll("[data-search-quantity]")];
  const searchSubmit = form.querySelector('button[type="submit"]');
  const notice = document.querySelector("#trial-search-notice");
  const loaderHost = document.querySelector("#trial-search-flux");
  const accessStatus = document.querySelector("#trial-search-access-status");
  const selectAll = document.querySelector("#trial-select-all");
  const saveSelected = document.querySelector("#trial-save-selected");
  const resultStatus = document.querySelector("#trial-results-status");
  const results = document.querySelector("#trial-result-list");
  const template = document.querySelector("#trial-result-template");
  const resultFilters = document.querySelector("#trial-result-filters");
  const resultFilterButtons = [...resultFilters.querySelectorAll("[data-result-filter]")];
  const drawer = document.querySelector("#crm-lead-drawer");
  const drawerTitle = document.querySelector("#trial-stage-title");
  const editForm = document.querySelector("#trial-stage-form");
  const editSave = editForm.querySelector('[type="submit"]');
  const editStage = document.querySelector("#trial-stage");
  const editStatus = document.querySelector("#trial-stage-status");
  const deleteLeadButton = document.querySelector("#crm-delete-lead");
  const crmStatus = document.querySelector("#trial-crm-status");
  const exportButton = document.querySelector("#export-leads");
  const exportHighlight = exportButton.querySelector(".crm-export-highlight");
  let uid = "";
  let trialUser;
  let trialMode = true;
  let pendingSearch;
  let loaderModule;
  let loader;
  let loaderProgress;
  let savingResults = false;
  let syncClient;
  let stopWatching;
  let legacyLeads = [];
  let snapshotVersion = 0;
  let saved = [];
  // What the server last confirmed, plus stage moves that are on screen but still being saved.
  let confirmedLeads = [];
  const pendingStages = new Map();
  let editingId = null;
  let returnFocus;
  let confirmedStage = "";
  let savingStage = false;
  let deletingLead = false;
  let resultButtons = new Map();
  let revision = 0;
  const siteScans = new Map();
  const siteScanStatus = document.createElement("p");
  siteScanStatus.className = "crm-site-scan";
  siteScanStatus.setAttribute("role", "status");
  document.querySelector("#crm-contact-actions").after(siteScanStatus);
  const followUp = initializeFollowUp({
    openLead: (id) => openLead(id),
    onError: () => showToast("Não foi possível salvar o lembrete. Verifique sua conexão e tente novamente.", "error"),
    async setFollowUp(id, date) {
      const updated = await updateSaved((leads) => {
        const index = leads.findIndex((lead) => lead.id === id);
        if (index === -1) throw new Error("trial-lead-missing");
        const { followUp: _previous, ...lead } = leads[index];
        return leads.with(index, date ? { ...lead, followUp: date } : lead);
      });
      if (updated) showToast(date ? "Lembrete marcado." : "Lembrete concluído.", "success");
    },
  });

  function updateSearchLoader(label, value) {
    loaderProgress = { label, value };
    if (loader) {
      loader.update(loaderProgress);
      return;
    }
    loaderModule ??= import("../public/search-flux-loader.v1.js?v=flux-loader")
      .catch(() => {
        loaderModule = undefined;
        // The HTML progress indicator stays visible if the animation bundle is unavailable.
      });
    loaderModule.then((module) => {
      if (module && loaderProgress && !loader) {
        loader = module.mountSearchFluxLoader(loaderHost, loaderProgress);
      }
    });
  }

  function stopSearchLoader() {
    loaderProgress = undefined;
    loader?.unmount();
    loader = undefined;
  }

  function syncButtons() {
    searchSubmit.disabled = !trialUser || remainingSearchQuantity() < 1;
    const savedIds = new Set(saved.map((lead) => lead.id));
    const availableChoices = [];
    for (const [id, { button, label, choice, row }] of resultButtons) {
      const stored = savedIds.has(id);
      const full = saved.length >= crmLimit;
      button.disabled = stored || full || !trialUser || !syncClient || savingResults;
      choice.disabled = button.disabled;
      if (stored || full) choice.checked = false;
      if (!choice.disabled && !row.hidden) availableChoices.push(choice);
      button.dataset.saved = String(stored);
      button.querySelector(".app-button-label").textContent = stored ? "Salvo" : full ? "Limite do plano" : "Salvar";
      button.setAttribute("aria-label", stored ? "Lead salvo no CRM" : full ? `Limite de ${crmLimit} leads salvos atingido` : label);
    }
    const selected = availableChoices.filter((choice) => choice.checked).length;
    selectAll.disabled = !availableChoices.length;
    selectAll.checked = Boolean(selected) && selected === availableChoices.length;
    selectAll.indeterminate = selected > 0 && !selectAll.checked;
    saveSelected.disabled = selected === 0;
    saveSelected.querySelector(".app-button-label").textContent = selected ? `Salvar ${countFormat.format(selected)} no CRM` : "Salvar no CRM";
    syncStageControls();
    exportButton.disabled = saved.length === 0;
    exportButton.setAttribute("aria-disabled", String(exportButton.disabled));
  }

  function syncStageControls() {
    editStage.disabled = !syncClient || savingStage || deletingLead;
    editSave.disabled = editStage.disabled || !editStage.value || editStage.value === confirmedStage;
    deleteLeadButton.disabled = !syncClient || savingStage || deletingLead || !editingId;
  }

  function closeEditor(restoreFocus = true) {
    const focusTarget = returnFocus;
    returnFocus = undefined;
    editingId = null;
    editStatus.textContent = "";
    leadDetails.clear();
    drawer.close();
    if (restoreFocus) focusTarget?.()?.focus();
  }

  function renderLeadDetails(lead, preserveDraft = false) {
    const draft = preserveDraft && editStage.value && editStage.value !== confirmedStage ? editStage.value : null;
    confirmedStage = lead.stage;
    drawerTitle.textContent = lead.company;
    leadDetails.render(lead);
    followUp.renderLead(lead);
    const stages = getPipeline();
    editStage.replaceChildren(new Option("Selecione uma etapa", ""), ...stages.map(({ label, key }) => new Option(label, key)));
    const selected = draft && stages.some(({ key }) => key === draft) ? draft : confirmedStage;
    editStage.value = stages.some(({ key }) => key === selected) ? selected : "";
    syncStageControls();
  }

  const contactRefreshes = new Map();

  function syncSiteScanStatus() {
    siteScanStatus.textContent = !editingId ? ""
      : contactRefreshes.get(editingId) === "running" ? "Buscando os contatos dessa empresa…"
      : siteScans.get(editingId) === "running" ? "Procurando Instagram e WhatsApp no site…"
      : contactRefreshes.get(editingId) === "missing" ? "Não encontramos os contatos dessa empresa no Google." : "";
  }

  // Leads salvos por versões antigas não têm contato nenhum: buscamos de novo na primeira vez que abrem.
  async function refreshLeadContacts(lead) {
    const contact = readLeadContact(lead);
    if (contact.phone || contact.website || contact.mapsUrl || contact.instagram || contact.whatsapp
      || !lead.id.startsWith("vps:") || !trialUser || !syncClient || contactRefreshes.has(lead.id)) return;
    const session = revision;
    let outcome = "done";
    contactRefreshes.set(lead.id, "running");
    syncSiteScanStatus();
    try {
      const token = await trialUser.getIdToken();
      const response = await fetch("/api/search-trial", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ refreshLead: lead.id }),
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error("lead-refresh-failed");
      const { lead: found } = await response.json();
      if (!found) outcome = "missing";
      if (session !== revision || !found) return;
      const fresh = readLeadContact(found);
      let updatedLead;
      await updateSaved((leads) => {
        const index = leads.findIndex((item) => item.id === lead.id);
        if (index === -1) return leads;
        updatedLead = { ...leads[index], ...fresh };
        return leads.with(index, updatedLead);
      });
      if (updatedLead && session === revision) scanLeadSite(updatedLead);
    } catch {
      // Fica como está; tentamos de novo na próxima vez que o app abrir.
    } finally {
      contactRefreshes.set(lead.id, outcome);
      syncSiteScanStatus();
    }
  }

  // O Google não informa o Instagram: na primeira vez que o lead abre, procuramos no site da empresa.
  async function scanLeadSite(lead) {
    const { website } = readLeadContact(lead);
    if (!website || lead.siteScanned || !lead.id.startsWith("vps:") || !trialUser || !syncClient || siteScans.has(lead.id)) return;
    const session = revision;
    siteScans.set(lead.id, "running");
    syncSiteScanStatus();
    try {
      const token = await trialUser.getIdToken();
      const response = await fetch("/api/search-trial", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ siteContacts: website }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("site-scan-failed");
      const { instagram, whatsapp } = await response.json();
      if (session !== revision) return;
      await updateSaved((leads) => {
        const index = leads.findIndex((item) => item.id === lead.id);
        if (index === -1) return leads;
        const current = leads[index];
        const found = readLeadContact({ instagram, whatsapp });
        return leads.with(index, {
          ...current,
          siteScanned: true,
          ...(found.instagram && !readLeadContact(current).instagram ? { instagram: found.instagram } : {}),
          ...(found.whatsapp ? { whatsapp: found.whatsapp } : {}),
        });
      });
    } catch {
      // Fica sem o extra; tentamos de novo na próxima vez que o app abrir.
    } finally {
      siteScans.set(lead.id, "done");
      syncSiteScanStatus();
    }
  }

  function openLead(id, findReturnFocus) {
    const lead = saved.find((item) => item.id === id);
    if (!lead) return;
    editingId = id;
    returnFocus = findReturnFocus;
    editStatus.textContent = "";
    renderLeadDetails(lead);
    if (!drawer.open) drawer.showModal();
    drawerTitle.focus();
    syncSiteScanStatus();
    scanLeadSite(lead);
    refreshLeadContacts(lead);
  }

  function leadSource(lead) { return readLeadContact(lead).source ?? (lead.id.startsWith("vps:") ? "Busca" : "Busca de teste"); }

  function renderRows() {
    const items = document.createDocumentFragment();
    const stageLabels = new Map(getPipeline().map((stage) => [stage.key, stage.label]));
    for (const lead of saved) {
      const row = document.createElement("tr");
      row.dataset.leadId = lead.id;
      row.dataset.company = lead.company;
      row.dataset.city = leadLocation(lead);
      row.dataset.category = lead.category;
      const { website } = readLeadContact(lead);
      if (website) row.dataset.website = website;
      row.dataset.status = lead.stage;
      row.dataset.contacted = String(lead.contacted === true);
      if (typeof lead.savedAt === "string") row.dataset.savedAt = lead.savedAt;
      for (const value of [lead.company, leadLocation(lead), leadSource(lead), stageLabels.get(lead.stage) || "Outros"]) row.insertCell().textContent = value;
      items.append(row);
    }
    rows.replaceChildren(items);
    followUp.renderList(saved);
    if (editingId) {
      const lead = saved.find(({ id }) => id === editingId);
      if (lead) renderLeadDetails(lead, true);
      else closeEditor(false);
    }
    syncButtons();
  }

  function markCRMProgress(leads) {
    if (leads.some(({ stage, contacted }) => stage !== "new" || contacted === true)) onProgress("search", "save", "move");
    else if (leads.length) onProgress("search", "save");
  }

  function withStage(lead, stage) {
    return { ...lead, stage, contacted: lead.contacted === true || contactedStages.has(stage) };
  }

  function showSaved() {
    const next = pendingStages.size
      ? confirmedLeads.map((lead) => pendingStages.has(lead.id) ? withStage(lead, pendingStages.get(lead.id).stage) : lead)
      : confirmedLeads;
    if (JSON.stringify(saved) !== JSON.stringify(next)) {
      saved = next;
      renderRows();
    }
  }

  function receiveLeads(next) {
    crmStatus.textContent = "";
    onUsageCRM(next, { confirmed: true });
    try {
      localStorage.setItem(cacheKey(uid), JSON.stringify(next));
    } catch { /* CRM stays usable when browser storage is unavailable. */ }
    confirmedLeads = next;
    showSaved();
    onCRMReady(true);
    markCRMProgress(next);
  }

  async function updateSaved(action) {
    if (!syncClient || !uid) throw new Error("trial-not-authorized");
    const account = uid;
    const session = revision;
    const version = snapshotVersion;
    const state = await syncClient.updateWorkspace(account, ({ leads, pipeline }) => {
      const current = readLeads(leads);
      const next = action(current, pipeline);
      return next === current ? null : { leads: next };
    });
    if (session !== revision) return false;
    if (snapshotVersion === version) receiveLeads(readLeads(state.leads));
    return true;
  }

  // The lead changes column right away; saving happens behind it and a failure puts it back.
  async function moveLeadStage(id, stage, expectedStage) {
    if (!syncClient || !uid) throw new Error("trial-not-authorized");
    const session = revision;
    const move = pendingStages.get(id) ?? { queue: Promise.resolve() };
    const token = {};
    move.stage = stage;
    move.token = token;
    pendingStages.set(id, move);
    showSaved();
    const request = move.queue.then(() => session === revision && saveLeadStage(id, stage, expectedStage));
    move.queue = request.catch(() => {});
    try {
      const updated = await request;
      if (updated && session === revision) {
        confirmedLeads = confirmedLeads.map((lead) => lead.id === id ? withStage(lead, stage) : lead);
      }
      return updated;
    } finally {
      if (session === revision && pendingStages.get(id)?.token === token) {
        pendingStages.delete(id);
        showSaved();
      }
    }
  }

  async function saveLeadStage(id, stage, expectedStage) {
    const session = revision;
    const updated = await updateSaved((leads, pipeline) => {
      if (!(pipeline ?? getDefaultPipeline()).some(({ key }) => key === stage)) throw new Error("trial-stage-changed");
      const index = leads.findIndex((lead) => lead.id === id);
      if (index === -1) throw new Error("trial-lead-missing");
      const lead = leads[index];
      if (lead.stage === stage) return leads;
      if (lead.stage !== expectedStage) throw new Error("trial-stage-conflict");
      return leads.with(index, withStage(lead, stage));
    });
    if (updated && session === revision && stage !== expectedStage) onProgress("search", "save", "move");
    return updated;
  }

  async function deleteLead(id) {
    const session = revision;
    let removed = false;
    const updated = await updateSaved((leads) => {
      const exists = leads.some((lead) => lead.id === id);
      removed = exists;
      return exists ? leads.filter((lead) => lead.id !== id) : leads;
    });
    return updated && session === revision && removed;
  }

  async function saveResults(batch) {
    if (!trialUser || !syncClient || savingResults || !batch.length) return;
    const session = revision;
    const activeResults = resultButtons;
    savingResults = true;
    syncButtons();
    let added = 0;
    try {
      const updated = await updateSaved((leads) => {
        const savedIds = new Set(leads.map(({ id }) => id));
        const missing = readLeads(batch).filter(({ id }) => !savedIds.has(id));
        added = missing.length;
        if (leads.length + added > crmLimit) throw new Error("trial-limit");
        const savedAt = new Date().toISOString();
        return added ? [...missing.map((lead) => ({ ...lead, savedAt })), ...leads] : leads;
      });
      if (updated && activeResults === resultButtons) {
        const label = added === 1 ? "Lead salvo no CRM." : added ? `${added} leads salvos no CRM.` : "Esses leads já estão no CRM.";
        resultStatus.textContent = `${label} ${saved.length} de ${crmLimit} leads salvos.`;
        if (added) showToast(label, "success");
      }
      if (updated && session === revision && added) onProgress("search", "save");
    } catch (error) {
      if (session === revision && activeResults === resultButtons) {
        resultStatus.textContent = error.message === "trial-limit"
          ? `A seleção ultrapassa o limite de ${crmLimit} leads no CRM. Selecione menos empresas.`
          : "Não foi possível sincronizar os leads. Verifique sua conexão e tente novamente.";
        showToast(resultStatus.textContent, "error");
      }
    } finally {
      if (session === revision) {
        savingResults = false;
        syncButtons();
      }
    }
  }

  // O Google não informa o Instagram: procuramos no site de cada empresa assim que a busca chega,
  // para o resultado já aparecer com os botões e ir completo para o CRM.
  async function completeResultContacts() {
    const batch = resultButtons;
    const session = revision;
    if (!trialUser) return;
    const queue = [...batch.values()].filter(({ lead }) => lead.id.startsWith("vps:") && !lead.siteScanned && readLeadContact(lead).website);
    const worker = async () => {
      while (queue.length && batch === resultButtons && session === revision) {
        const { lead, row } = queue.shift();
        try {
          const token = await trialUser.getIdToken();
          const response = await fetch("/api/search-trial", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ siteContacts: readLeadContact(lead).website }),
            signal: AbortSignal.timeout(15000),
          });
          if (!response.ok) continue;
          const found = readLeadContact(await response.json());
          if (found.instagram && !readLeadContact(lead).instagram) lead.instagram = found.instagram;
          if (found.whatsapp) lead.whatsapp = found.whatsapp;
          const contact = readLeadContact(lead);
          for (const [selector, href] of [
            ["[data-result-instagram]", contact.instagram],
            ["[data-result-whatsapp]", contact.whatsapp && `https://wa.me/${contact.whatsapp.slice(1)}`],
          ]) {
            const link = row.querySelector(selector);
            if (link && href) { link.href = href; link.hidden = false; }
          }
        } catch {
          // Esse fica sem o extra; o app tenta de novo quando o lead for aberto no CRM.
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  function setContactLink(link, href, unavailable) {
    if (href) {
      link.href = href;
      return;
    }
    link.setAttribute("aria-disabled", "true");
    link.setAttribute("aria-label", `${link.textContent}: ${unavailable}`);
    link.title = unavailable;
  }

  // Rows hidden by the filter are unchecked, so saving never includes a lead the user cannot see.
  function applyResultFilter(filter) {
    for (const button of resultFilterButtons) button.setAttribute("aria-pressed", String(button.dataset.resultFilter === filter));
    for (const { row, choice, hasPhone, hasSite } of resultButtons.values()) {
      row.hidden = (filter === "phone" && !hasPhone) || (filter === "nosite" && hasSite);
      if (row.hidden) choice.checked = false;
    }
    syncButtons();
  }

  resultFilterButtons.forEach((button) => button.addEventListener("click", () => applyResultFilter(button.dataset.resultFilter)));

  function renderResults(batch, scope, mode, restoreFocus = true) {
    onSearchResult({ count: batch.length, scope });
    const [niche, ...place] = scope.split(" · ");
    const items = document.createDocumentFragment();
    resultButtons = new Map();
    const ranked = batch.map((lead) => ({ lead, opportunity: leadOpportunity(lead) }))
      .sort((a, b) => a.opportunity.rank - b.opportunity.rank);
    for (const [index, { lead, opportunity }] of ranked.entries()) {
      const item = template.content.cloneNode(true);
      const tag = item.querySelector("[data-result-tag]");
      tag.textContent = opportunity.label;
      tag.title = opportunity.reason;
      tag.dataset.rank = String(opportunity.rank);
      const row = item.firstElementChild;
      row.style.setProperty("--lead-enter-delay", `${Math.min(index, 12) * 30}ms`);
      const contact = readLeadContact(lead);
      const dial = dialLeadPhone(contact.phone);
      item.querySelector("h3").textContent = lead.company;
      setAvatarGradient(item.querySelector("[data-result-initial]"), lead.company);
      const category = item.querySelector("[data-result-category]");
      category.textContent = lead.category;
      category.hidden = !lead.category || lead.category === niche;
      item.querySelector("[data-result-location]").textContent = /^[A-Z]{2}$/u.test(leadLocation(lead)) ? `${leadLocation(lead)}, cidade não informada` : leadLocation(lead);
      const phone = item.querySelector("[data-result-phone]");
      phone.textContent = contact.phone ?? "Sem telefone informado";
      phone.dataset.missing = String(!contact.phone);
      const rating = item.querySelector("[data-result-rating]");
      const score = contact.rating === undefined ? "" : `${ratingFormat.format(contact.rating)} / 5`;
      const reviews = contact.reviewCount === undefined ? "" : `${countFormat.format(contact.reviewCount)} ${contact.reviewCount === 1 ? "avaliação" : "avaliações"}`;
      rating.textContent = [score, reviews].filter(Boolean).join(" · ");
      rating.parentElement.hidden = !rating.textContent;
      const whatsapp = item.querySelector("[data-result-whatsapp]");
      const whatsappNumber = contact.whatsapp ?? dial;
      whatsapp.hidden = !whatsappNumber;
      if (whatsappNumber) whatsapp.href = `https://wa.me/${whatsappNumber.slice(1)}`;
      whatsapp.dataset.waCompany = lead.company;
      whatsapp.dataset.waLocation = leadLocation(lead);
      const website = item.querySelector("[data-result-website]");
      website.hidden = !contact.website;
      if (contact.website) website.href = contact.website;
      const instagram = item.querySelector("[data-result-instagram]");
      instagram.hidden = !contact.instagram;
      if (contact.instagram) instagram.href = contact.instagram;
      const facebook = item.querySelector("[data-result-facebook]");
      facebook.hidden = !contact.facebook;
      if (contact.facebook) facebook.href = contact.facebook;
      setContactLink(item.querySelector("[data-result-maps]"), leadMapURL(lead, contact), "Localização no Maps indisponível");
      const button = item.querySelector(".trial-result-save");
      const choice = item.querySelector('input[type="checkbox"]');
      const label = `Salvar ${lead.company} no CRM`;
      choice.setAttribute("aria-label", `Selecionar ${lead.company}`);
      choice.addEventListener("change", syncButtons);
      button.addEventListener("click", () => saveResults([lead]));
      resultButtons.set(lead.id, { button, choice, label, lead, row, hasPhone: Boolean(contact.phone), hasSite: Boolean(contact.website) });
      items.append(item);
    }
    results.replaceChildren(items);
    completeResultContacts();
    document.querySelector("#trial-results-summary").textContent = niche;
    document.querySelector("#trial-results-place").textContent = [...place, ...(mode === "trial" ? ["Resultados fictícios do teste"] : [])].join(" · ");
    document.querySelector("#trial-result-count").textContent = foundLeadCount(batch.length);
    document.querySelector("#trial-results-tools").hidden = !batch.length;
    const withPhone = [...resultButtons.values()].filter(({ hasPhone }) => hasPhone).length;
    const withoutSite = [...resultButtons.values()].filter(({ hasSite }) => !hasSite).length;
    const filterCounts = { all: ["Todos", batch.length], phone: ["Com telefone", withPhone], nosite: ["Sem site", withoutSite] };
    for (const button of resultFilterButtons) {
      const filter = button.dataset.resultFilter;
      const [name, count] = filterCounts[filter];
      button.textContent = `${name} (${countFormat.format(count)})`;
      button.hidden = filter !== "all" && (!count || (filter === "phone" && count === batch.length));
    }
    resultFilters.hidden = resultFilterButtons.every((button) => button.dataset.resultFilter === "all" || button.hidden);
    resultStatus.textContent = !batch.length
      ? "Nenhuma empresa encontrada para esse tipo de empresa nesta região. Tente o estado inteiro, uma cidade maior ou outro tipo de empresa. Nada foi descontado da sua cota."
      : batch.length <= 3 ? "Para ver mais empresas, aumente a quantidade, tente uma região maior ou um tipo de empresa parecido." : "";
    applyResultFilter("all");
    onProgress("search");
    showSearchScreen("results", restoreFocus);
  }

  selectAll.addEventListener("change", () => {
    for (const { choice, row } of resultButtons.values()) if (!choice.disabled && !row.hidden) choice.checked = selectAll.checked;
    syncButtons();
  });
  saveSelected.addEventListener("click", () => {
    saveResults([...resultButtons.values()].filter(({ choice }) => choice.checked && !choice.disabled).map(({ lead }) => lead));
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!trialUser) return;
    if (pendingSearch) return;
    const input = criteria?.read();
    if (!input) return;
    try {
      localStorage.removeItem(lastSearchKey(uid));
    } catch { /* The current tab still replaces its results. */ }
    resultButtons = new Map();
    results.replaceChildren();
    resultStatus.textContent = "";
    syncButtons();
    const scope = `${input.niche} · ${input.cityName ? `${input.cityName}, ${input.state}` : input.stateName}`;
    const controller = new AbortController();
    pendingSearch = controller;
    status.textContent = "";
    const startedAt = performance.now();
    const demoExpected = trialMode;
    updateSearchLoader("Preparando filtros", demoExpected ? 8 : undefined);
    showSearchScreen("loading");
    const waitingTimers = demoExpected ? [] : [[9000, "Procurando mais empresas"], [35000, "Ainda procurando, pode levar até 2 minutos"]]
      .map(([delay, label]) => window.setTimeout(() => {
        if (pendingSearch === controller) updateSearchLoader(label);
      }, delay));
    try {
      const token = await trialUser.getIdToken();
      if (pendingSearch !== controller) return;
      if (demoExpected) await waitForTrialStep(startedAt, 1100, controller.signal);
      updateSearchLoader("Buscando empresas", demoExpected ? 34 : undefined);
      const onlyWhatsapp = form.querySelector("#search-only-whatsapp")?.checked === true;
      const requestSearch = () => fetch("/api/search-trial", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, onlyNew: form.querySelector("#search-only-new")?.checked === true, onlyWhatsapp }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(125000)]),
      });
      let response = await requestSearch();
      let payload = await response.json();
      // A busy search server answers 502 and the quota is refunded, so one quiet retry is safe.
      if (response.status === 502 && payload?.error === "search-unavailable" && !controller.signal.aborted) {
        await new Promise((resolve) => window.setTimeout(resolve, 2500));
        if (pendingSearch !== controller) return;
        response = await requestSearch();
        payload = await response.json();
      }
      if (!response.ok) {
        if (payload?.error === "MONTHLY_SEARCH_LIMIT") {
          if (accessPlan && Number.isInteger(payload.used) && Number.isInteger(payload.limit)) {
            accessPlan = { ...accessPlan, limits: { ...accessPlan.limits, companies: payload.limit }, usage: { ...accessPlan.usage, companies: payload.used } };
            syncSearchQuantity();
            onAccess(accessPlan);
          }
          throw new Error("monthly-limit");
        }
        throw new Error("search-response");
      }
      const { leads, mode, usage, skipped } = payload;
      if (usage && accessPlan) {
        accessPlan = { ...accessPlan, usage };
        syncSearchQuantity();
        onAccess(accessPlan);
      }
      if (pendingSearch !== controller) return;
      if (!Array.isArray(leads) || leads.length > limit || !["trial", "live"].includes(mode)) throw new Error("search-results");
      const demo = mode === "trial";
      if (demo) await waitForTrialStep(startedAt, 3500, controller.signal);
      updateSearchLoader("Organizando resultados", 68);
      const batch = readSearchResults(leads);
      if (demo) await waitForTrialStep(startedAt, 7000, controller.signal);
      if (demo) updateSearchLoader("Preparando resultados", 92);
      if (demo) await waitForTrialStep(startedAt, trialLoadingMs, controller.signal);
      try {
        localStorage.setItem(lastSearchKey(uid), JSON.stringify({ leads: batch, scope, mode }));
      } catch { /* The results remain available while this page is open. */ }
      renderResults(batch, scope, mode);
      if (Number.isInteger(skipped) && skipped > 0) {
        resultStatus.textContent = batch.length
          ? skipped === 1 ? "1 empresa que você já tinha recebido ficou de fora e não gastou o seu limite." : `${countFormat.format(skipped)} empresas que você já tinha recebido ficaram de fora e não gastaram o seu limite.`
          : "Você já recebeu todas as empresas que encontramos nessa busca, e nada foi descontado. Tente outra cidade ou outro tipo de empresa. Para ver as mesmas de novo, desmarque “Só empresas novas”.";
      }
      if (onlyWhatsapp && !demo && batch.length < input.quantity) {
        resultStatus.textContent = batch.length
          ? `Achamos ${countFormat.format(batch.length)} com WhatsApp nessa busca. As outras ficaram de fora e não gastaram o seu limite.`
          : "Não achamos empresas com WhatsApp nessa busca, e nada foi descontado. Desligue “Só com WhatsApp” ou tente outra região.";
      }
    } catch (error) {
      if (pendingSearch !== controller) return;
      status.textContent = error?.message === "monthly-limit"
        ? "Você atingiu o limite mensal de empresas do seu plano. A cota será renovada no próximo mês."
        : "Não foi possível concluir a busca. Verifique sua conexão e tente novamente.";
      showToast(status.textContent, "error");
      showSearchScreen("form");
    } finally {
      waitingTimers.forEach((timer) => window.clearTimeout(timer));
      if (pendingSearch === controller) {
        pendingSearch = undefined;
        stopSearchLoader();
      }
    }
  });

  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = editingId;
    const stage = editStage.value;
    if (!id || !syncClient || savingStage || stage === confirmedStage || !getPipeline().some((item) => item.key === stage)) return;
    const session = revision;
    savingStage = true;
    syncStageControls();
    editStatus.textContent = "";
    try {
      const updated = await moveLeadStage(id, stage, confirmedStage);
      if (updated && editingId === id) {
        editStatus.textContent = "Etapa atualizada.";
        showToast("Etapa do lead atualizada.", "success");
      }
    } catch (error) {
      if (session === revision && editingId === id) {
        editStatus.textContent = error.message === "trial-stage-changed"
          ? "Esta etapa mudou em outro dispositivo. Escolha uma opção do funil atual."
          : error.message === "trial-stage-conflict"
            ? "O lead mudou de etapa em outro dispositivo. Confira a nova etapa antes de salvar."
            : "Não foi possível sincronizar a etapa. Verifique sua conexão e tente novamente.";
        showToast(editStatus.textContent, "error");
      }
    } finally {
      if (session === revision) {
        savingStage = false;
        syncStageControls();
      }
    }
  });

  deleteLeadButton.addEventListener("click", async () => {
    const id = editingId;
    if (!id || !saved.some((item) => item.id === id) || !syncClient || deletingLead || savingStage) return;

    const session = revision;
    deletingLead = true;
    syncStageControls();
    try {
      const deleted = await deleteLead(id);
      if (session === revision && deleted) {
        closeEditor(false);
        onLeadDeleted();
        showToast("Lead removido do CRM.", "success");
      }
    } catch {
      showToast("Não foi possível apagar o lead. Tente novamente.", "error");
      editStatus.textContent = "Não foi possível apagar o lead. Tente novamente.";
      // Keep the drawer open if the delete request fails.
    } finally {
      if (session === revision) {
        deletingLead = false;
        syncStageControls();
      }
    }
  });

  editStage.addEventListener("change", () => {
    editStatus.textContent = "";
    syncStageControls();
  });
  document.querySelector("#trial-stage-close").addEventListener("click", () => closeEditor());
  drawer.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeEditor();
  });
  drawer.addEventListener("close", () => {
    if (!drawer.open && editingId) closeEditor();
  });
  drawer.addEventListener("click", (event) => {
    if (event.target !== drawer) return;
    const { left, right, top, bottom } = drawer.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) closeEditor();
  });
  exportButton.addEventListener("click", () => {
    if (!uid || !saved.length) return;
    const labels = new Map(getPipeline().map((stage) => [stage.key, stage.label]));
    const records = [["Empresa", "Localização", "Origem", "Etapa"], ...saved.map((lead) => [lead.company, leadLocation(lead), leadSource(lead), labels.get(lead.stage) || "Outros"])];
    const csv = records.map((row) => row.map(csvCell).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = saved.some((lead) => lead.id.startsWith("vps:")) ? "leads.csv" : "leads-de-teste.csv";
    link.click();
    showToast("Exportação do CRM iniciada.", "success");
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    const [animation] = exportHighlight.getAnimations();
    if (animation) {
      animation.currentTime = 0;
      animation.play();
    }
  });

  window.addEventListener("sfl:pipeline-changed", () => {
    if (uid) renderRows();
  });

  let accessPlan = null;

  function remainingSearchQuantity() {
    if (!trialUser || !Number.isInteger(accessPlan?.limits?.companies)) return 0;
    const used = Number.isInteger(accessPlan.usage?.companies) ? accessPlan.usage.companies : 0;
    return Math.max(0, accessPlan.limits.companies - used);
  }

  function syncSearchQuantity({ clamp = true } = {}) {
    const available = Boolean(trialUser && Number.isInteger(accessPlan?.limits?.companies));
    const remaining = remainingSearchQuantity();
    const maximum = Math.min(limit, remaining);
    quantityInput.max = String(Math.max(1, maximum));
    quantityInput.disabled = !available || maximum < 1;
    searchSubmit.disabled = !available || maximum < 1;

    if (maximum < 1) {
      quantityInput.value = "1";
    } else if (clamp && (!Number.isInteger(Number(quantityInput.value)) || Number(quantityInput.value) < 1 || Number(quantityInput.value) > maximum)) {
      quantityInput.value = String(maximum);
    }

    quantityPresets.forEach((button, index) => {
      const wanted = quantityPresetValues[index] ?? quantityPresetValues.at(-1);
      const value = Math.min(maximum, wanted);
      button.dataset.value = String(value);
      // Hide a button that would repeat the previous number (e.g. only 15 leads left).
      button.hidden = index > 0 && value === Math.min(maximum, quantityPresetValues[index - 1]);
      button.disabled = !available || value < 1;
      const amount = document.createElement("strong");
      amount.textContent = countFormat.format(Math.max(0, value));
      button.replaceChildren(amount);
      button.setAttribute("aria-label", `${countFormat.format(Math.max(0, value))} leads`);
      button.setAttribute("aria-pressed", Number(quantityInput.value) === value && value > 0 ? "true" : "false");
    });

    const planName = accessPlan?.plan || "plano";
    quantityHelp.textContent = !available
      ? "Escolha um plano ativo para liberar a quantidade de leads por busca."
      : maximum > 0
        ? `${planName}: ${countFormat.format(remaining)} empresas restantes neste mês. A busca pode retornar menos resultados que o solicitado.`
        : `${planName}: cota mensal atingida. A quantidade será renovada no próximo mês.`;
  }

  quantityPresets.forEach((button) => button.addEventListener("click", () => {
    if (button.disabled) return;
    quantityInput.value = button.dataset.value;
    quantityInput.setCustomValidity("");
    syncSearchQuantity();
    quantityInput.focus();
  }));
  quantityInput.addEventListener("input", () => syncSearchQuantity({ clamp: false }));
  syncSearchQuantity();

  async function checkSearchAccess(user, current) {
    const requestAccess = (token) => fetch("/api/search-trial", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const unavailableMessage = "Não foi possível verificar o acesso à busca. Recarregue a página para tentar novamente.";
    let message = "";
    let verificationFailed = false;
    try {
      const token = await user.getIdToken();
      if (current !== revision) return;
      let response = await requestAccess(token);
      if (current !== revision) return;
      if (response.status === 401) {
        const refreshedToken = await user.getIdToken(true);
        if (current !== revision) return;
        response = await requestAccess(refreshedToken);
      }
      const access = response.ok ? await response.json() : null;
      if (current !== revision) return;
      if (access?.available === true) {
        accessPlan = access;
        trialUser = user;
        trialMode = access.mode !== "live";
        crmLimit = Number.isInteger(access.limits?.crm) && access.limits.crm > 0 ? access.limits.crm : 10;
        notice.textContent = `Modo de teste. Os resultados são fictícios. O CRM permite salvar até ${countFormat.format(crmLimit)} leads conforme seu plano.`;
      } else {
        accessPlan = null;
      }
      if (!access?.available) {
        if (response.ok && access?.available === false) {
          message = "Escolha um plano para liberar as buscas nesta conta.";
        } else if (response.status === 401) {
          message = "Sua sessão expirou. Entre novamente para fazer novas buscas.";
          verificationFailed = true;
        } else {
          message = unavailableMessage;
          verificationFailed = true;
        }
      }
    } catch {
      if (current !== revision) return;
      message = unavailableMessage;
      verificationFailed = true;
    }
    status.textContent = "";
    accessStatus.textContent = message;
    accessStatus.hidden = !message;
    notice.hidden = !trialUser || !trialMode;
    // The field is held at 1 while the plan loads, so it needs a useful default once the quota is known.
    if (remainingSearchQuantity() > 0) quantityInput.value = String(Math.min(defaultSearchQuantity, remainingSearchQuantity()));
    syncSearchQuantity();
    onAccess(trialUser ? { available: true, mode: trialMode ? "trial" : "live", plan: accessPlan?.plan, planStatus: accessPlan?.planStatus, billingPeriod: accessPlan?.billingPeriod, accessUntil: accessPlan?.accessUntil, limits: accessPlan?.limits, usage: accessPlan?.usage } : { available: false, verificationFailed });
    syncButtons();
  }

  async function connectCRM(account, current) {
    // CRM synchronization must not hide Search or other independent views.
    const finishLoading = saved.length ? () => {} : appLoading.begin('crm');
    const unavailable = () => {
      finishLoading();
      if (current !== revision) return;
      syncClient = undefined;
      onUsageCRM(saved, { confirmed: false });
      syncButtons();
      crmStatus.textContent = saved.length
        ? "Não foi possível sincronizar o CRM. Exibindo os leads salvos neste navegador."
        : "Não foi possível sincronizar o CRM. Recarregue a página para tentar novamente.";
    };
    try {
      const sync = await import("./workspace-sync.js?v=neon-auth-20261205");
      if (current !== revision) { finishLoading(); return; }
      const backup = legacyLeads;
      if (backup.length) {
        await sync.updateWorkspace(account, ({ leads }) => {
          const existing = readLeads(leads);
          const known = new Set(existing.map(({ id }) => id));
          const missing = backup.filter(({ id }) => !known.has(id)).slice(0, Math.max(0, crmLimit - existing.length));
          return missing.length ? { leads: [...existing, ...missing] } : null;
        }).catch(() => { /* An old local backup must not block the live CRM subscription. */ });
      }
      if (current !== revision) { finishLoading(); return; }
      const stop = sync.watchWorkspace(account, ({ leads }) => {
        if (current !== revision) return;
        finishLoading();
        snapshotVersion++;
        syncClient = sync;
        receiveLeads(readLeads(leads));
        syncButtons();
      }, unavailable);
      stopWatching = () => { finishLoading(); stop(); };
    } catch {
      unavailable();
    }
  }

  return {
    openLead,
    moveLeadStage,
    async setUser(user, { deferCRM = false } = {}) {
      const current = ++revision;
      stopWatching?.();
      stopWatching = undefined;
      uid = user?.uid ?? "";
      accessPlan = null;
      crmLimit = 10;
      onAccess(null);
      onSearchResult(null);
      trialUser = undefined;
      syncSearchQuantity();
      pendingSearch?.abort();
      pendingSearch = undefined;
      stopSearchLoader();
      savingResults = false;
      savingStage = false;
      deletingLead = false;
      syncClient = undefined;
      legacyLeads = [];
      saved = [];
      confirmedLeads = [];
      pendingStages.clear();
      resultButtons = new Map();
      results.replaceChildren();
      resultStatus.textContent = "";
      status.textContent = user ? "Verificando acesso à busca…" : "";
      accessStatus.textContent = "";
      accessStatus.hidden = true;
      notice.hidden = true;
      closeEditor(false);
      if (!user) {
        renderRows();
        crmStatus.textContent = "";
        onCRMReady(false);
        showSearchScreen("intro", false);
        return;
      }

      const account = user.uid;
      try { legacyLeads = readSaved(`sfl:search-trial:v1:${account}`); } catch { legacyLeads = []; }
      try { saved = readSaved(cacheKey(account), legacyLeads); } catch { saved = legacyLeads; }
      confirmedLeads = saved;
      onUsageCRM(saved, { confirmed: false });
      crmStatus.textContent = "";
      renderRows();
      onCRMReady(saved.length > 0);
      markCRMProgress(saved);

      const lastSearch = readLastSearch(account);
      if (lastSearch) renderResults(lastSearch.leads, lastSearch.scope, lastSearch.mode, false);
      else showSearchScreen("intro", false);

      await checkSearchAccess(user, current);
      if (current !== revision) return;
      if (!deferCRM) await connectCRM(account, current);
    },
    async connectWorkspace(user) {
      if (!user || user.uid !== uid) return;
      await connectCRM(uid, revision);
    },
  };
}
