if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js", { scope: "/app/", updateViaCache: "none" }).catch(() => {});
  }, { once: true });
}

import { getNeonAuth, readNeonSession } from "../public/neon-auth-client.v1.js";
import { setAvatarGradient } from "../public/user-avatar.v1.js?v=avatar-gradients-20261207";
import { migrateLegacyWorkspace } from "./legacy-migration.js?v=neon-migration-20261205";
import { appLoading } from "./app-loading.js?v=app-loading-skeleton-v2";
import { mountMobileNavigation } from "./mobile-navigation-runtime.js?v=feedback-20261216";
import { animatePresence } from "./presence.js?v=app-presence-20261213";
import { showToast } from "./toast.js?v=app-toast-20261214";

import { initializeSettings } from "./settings.js?v=feedback-20261216";
import { initializeUsage } from "./usage.js?v=trial-banner-removed-20261212";
import { initializeNumberCards } from "./number-cards.js?v=number-cards";
import { setPipelineUser, resolveRowStage, getAnalyticsStages } from "./pipeline.js?v=mobile-sync-20261126";
import { initializeSearchCriteria } from "./search-criteria.js?v=interior-20261216";
import { initializeSearchTrial } from "./search-trial.js?v=interior-20261216";
import { initializeHomeOnboarding } from "./home-onboarding.js";
import { initializeAppSelects } from "../public/app-selects.v1.js?v=char-limits-20261213";
import { initializeLeadDetails } from "./crm-lead-details.js?v=maps-crm-20261216";
import { initializeWhatsappMessage } from "./whatsapp-message.js?v=1";
import { initializeCRMViews } from "./crm-views.js?v=fluid-20261216";
import { readCRMRecords, initializeAnalytics } from "./analytics.js?v=cards-20261216";
import { initializeNotifications } from "./notifications.js?v=app-presence-20261213";

initializeAppSelects();
const usageWorkspace = initializeUsage();
const notifications = initializeNotifications();
initializeNumberCards();

const authView = document.body;
const views = [...document.querySelectorAll("[data-view]")];
const viewLinks = [...document.querySelectorAll("[data-view-link]")];
const searchForm = document.querySelector("#lead-search-form");
const searchCriteria = initializeSearchCriteria(searchForm);
const viewNames = { home: "Home", search: "Busca", crm: "CRM", analytics: "Analytics", plans: "Planos", referrals: "Indique e ganhe", settings: "Configurações" };
const planOptions = ["Start", "Reach", "Expansion"];
let selectedPlan = new URLSearchParams(location.search).get("selectedPlan");
if (!planOptions.includes(selectedPlan || "")) {
  try { selectedPlan = sessionStorage.getItem("sfl:pending-plan"); } catch { selectedPlan = null; }
}
if (!planOptions.includes(selectedPlan || "")) selectedPlan = null;
if (selectedPlan) {
  try { sessionStorage.removeItem("sfl:pending-plan"); } catch { /* Keep app navigation working without session storage. */ }
}
let activeView = selectedPlan ? "plans" : viewNames[location.hash.slice(1)] ? location.hash.slice(1) : "home";
let mobileNavigation = null;
let hasShownAppView = false;
const accountToggle = document.querySelector("#account-toggle");
const accountPanel = document.querySelector("#account-panel");
const accountDeleteDialog = document.querySelector("#account-delete-dialog");
const accountDeleteButton = document.querySelector("#delete-account");
const confirmAccountDeleteButton = document.querySelector("#confirm-account-delete");
const accountDeleteError = document.querySelector("#account-delete-error");
const accountActionStatus = document.querySelector("#account-action-status");

function closeAccountPanel() {
  accountToggle.setAttribute("aria-expanded", "false");
  void animatePresence(accountPanel, false, "popover");
}

function showAccountActionError(message) {
  showToast(message, "error");
  accountActionStatus.textContent = message;
  accountActionStatus.hidden = false;
}

accountToggle.addEventListener("click", () => {
  const opening = accountToggle.getAttribute("aria-expanded") !== "true";
  accountToggle.setAttribute("aria-expanded", String(opening));
  void animatePresence(accountPanel, opening, "popover");
  if (opening) accountActionStatus.hidden = true;
  if (opening) notifications.close();
});
document.addEventListener("click", (event) => {
  if (!accountPanel.hidden && !(event.target instanceof Element && event.target.closest(".dashboard-account"))) closeAccountPanel();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !accountPanel.hidden) {
    closeAccountPanel();
    accountToggle.focus();
  }
});

const onboarding = initializeHomeOnboarding((view) => {
  showView(view);
  if (view === "search" && searchScreen === "intro") openSearchEditor();
});
let loadingPlans;
let referralUser;
let referralsLoading;
function showReferrals() {
  const host = document.querySelector('#referrals-root');
  if (!referralUser || referralsLoading || host.dataset.referralUser === referralUser.uid) return;
  const user = referralUser;
  const finishLoading = appLoading.begin('referrals');
  host.dataset.referralUser = user.uid;
  referralsLoading = import('../public/app-referrals.v1.js?v=app-toast-20261214')
    .then(({ mountReferrals }) => mountReferrals(host, user))
    .catch(() => {
      delete host.dataset.referralUser;
      host.textContent = 'Não foi possível carregar seus convites. Abra esta aba novamente para tentar.';
    })
    .finally(() => { referralsLoading = null; finishLoading(); });
}

function showPlansPricing() {
  if (loadingPlans) return;
  const host = document.querySelector("#plans-pricing-root");
  const status = host.querySelector("[role=status]");
  status.textContent = "Carregando planos…";
  const finishLoading = appLoading.begin('plans');
  loadingPlans = import("../public/plans-pricing.v1.js?v=plans-public-icons-20261212")
    .then(({ renderPlansPricing }) => renderPlansPricing(host, "app", {
      access: usageWorkspace.getAccess(),
      selectedPlan,
      onStartTrial: startReachTrialFromPlans,
    }))
    .catch(() => {
      loadingPlans = undefined;
      status.textContent = "Não foi possível carregar os planos. Abra esta aba novamente para tentar.";
    })
    .finally(finishLoading);
}

let appViewTransition = 0;
function transitionAppView(activePanel) {
  const transitionId = ++appViewTransition;
  const outgoingPanels = views.filter((panel) => panel !== activePanel && !panel.hidden);
  void Promise.all(outgoingPanels.map((panel) => animatePresence(panel, false, "view"))).then(() => {
    if (transitionId !== appViewTransition) return;
    void animatePresence(activePanel, true, "view");
  });
}

function showView(name, updateUrl = true) {
  const view = viewNames[name] ? name : "home";
  activeView = view;
  mobileNavigation?.setView(view);
  appLoading.setView(view);
  notifications.close();
  closeAccountPanel();
  if (view !== "crm") document.querySelector("#crm-lead-drawer")?.close();
  if (view !== "search" && searchScreen === "form" && searchFormReturn === "results") {
    showSearchScreen("results", false);
  }
  const activePanel = views.find((panel) => panel.dataset.view === view);
  if (!hasShownAppView) {
    views.forEach((panel) => { panel.hidden = panel !== activePanel; panel.inert = panel !== activePanel; });
    hasShownAppView = true;
  } else {
    transitionAppView(activePanel);
  }
  if (activePanel) activePanel.scrollTop = 0;
  viewLinks.forEach((link) => {
    if (link.dataset.viewLink === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (view === "analytics") onboarding.complete("analytics");
  if (view === "plans") showPlansPricing();
  if (view === "referrals") showReferrals();
  if (updateUrl && location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

viewLinks.forEach((link) => link.addEventListener("click", (event) => {
  event.preventDefault();
  showView(link.dataset.viewLink);
}));
document.querySelectorAll("[data-open-view]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.openView));
});
window.addEventListener("hashchange", () => showView(location.hash.slice(1), false));
const searchIntro = document.querySelector("#search-intro");
const searchEditor = document.querySelector("#search-editor");
const openSearchForm = document.querySelector("#open-search-form");
const closeSearchForm = document.querySelector("#close-search-form");
const searchScreens = {
  restoring: document.querySelector("#trial-search-restoring"),
  intro: searchIntro,
  form: searchEditor,
  loading: document.querySelector("#trial-search-loading"),
  results: document.querySelector("#trial-results"),
};
const searchFocusTargets = {
  intro: openSearchForm,
  get form() { return document.querySelector("#search-niche-control") || document.querySelector("#search-niche"); },
  loading: document.querySelector("#trial-search-loading-title"),
  results: document.querySelector("#search-title"),
};
let searchScreen = "restoring";
let searchFormReturn = "intro";
let searchScreenTransition = 0;


function showSearchScreen(screen, restoreFocus = true) {
  searchScreen = screen;
  if (screen === "loading") searchFormReturn = "intro";
  const transitionId = ++searchScreenTransition;
  const activePanel = searchScreens[screen];
  const outgoingPanels = Object.entries(searchScreens)
    .filter(([key, panel]) => key !== screen && panel && !panel.hidden)
    .map(([, panel]) => panel);
  openSearchForm.setAttribute("aria-expanded", String(screen === "form"));
  void Promise.all(outgoingPanels.map((panel) => animatePresence(panel, false, "panel"))).then(() => {
    if (transitionId !== searchScreenTransition) return;
    void animatePresence(activePanel, true, "panel");
    if (!restoreFocus || searchIntro.closest("[data-view]").hidden) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    searchFocusTargets[screen]?.focus({ preventScroll: true });
  });
}
function openSearchEditor() {
  searchFormReturn = searchScreen;
  showSearchScreen("form");
}
openSearchForm.addEventListener("click", openSearchEditor);
document.querySelector("#trial-new-search").addEventListener("click", openSearchEditor);
closeSearchForm.addEventListener("click", () => showSearchScreen(searchFormReturn));
showView(selectedPlan ? "plans" : location.hash.slice(1) || "home", false);


const installCard = document.querySelector("#pwa-install-card");
const installButton = document.querySelector("#pwa-install-button");
const installDismiss = document.querySelector("#pwa-install-dismiss");
const installHelp = document.querySelector("#pwa-install-help");

if (installCard && installButton && installHelp) {
  const installKey = "sfl:pwa-installed";
  const dismissKey = "sfl:pwa-dismissed-until";
  const dismissalDuration = 7 * 24 * 60 * 60 * 1000;
  let deferredInstallPrompt = null;
  let installConfirmed = false;
  let installDismissed = false;

  function hideInstallCard() {
    installConfirmed = true;
    deferredInstallPrompt = null;
    installCard.hidden = true;
  }

  function rememberInstall() {
    hideInstallCard();
    try { localStorage.setItem(installKey, "1"); } catch { /* Keep the card hidden for this session if storage is blocked. */ }
  }

  async function checkInstallation() {
    if (window.matchMedia("(display-mode: standalone), (display-mode: minimal-ui)").matches || navigator.standalone === true) {
      rememberInstall();
      return;
    }
    try {
      if (localStorage.getItem(installKey) === "1") {
        hideInstallCard();
        return;
      }
      const dismissedUntil = Number(localStorage.getItem(dismissKey));
      installDismissed = Number.isFinite(dismissedUntil) && dismissedUntil > Date.now();
    } catch { /* Installation detection can still work without storage. */ }
    try {
      const relatedApps = await navigator.getInstalledRelatedApps?.();
      if (relatedApps?.some(({ platform }) => platform === "webapp")) rememberInstall();
    } catch { /* Browsers can restrict installation detection. */ }
    if (!installConfirmed && !installDismissed) installCard.hidden = false;
  }

  function showInstallHelp() {
    const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    installHelp.textContent = isAppleMobile
      ? "No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início."
      : "No Chrome ou Edge, abra o menu do navegador e escolha Instalar SearchForLeads ou Adicionar à tela inicial.";
    installHelp.hidden = false;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    if (installConfirmed) return;
    deferredInstallPrompt = event;
    installHelp.hidden = true;
  });

  window.addEventListener("appinstalled", rememberInstall);
  window.addEventListener("storage", (event) => {
    if (event.key === installKey && event.newValue === "1") hideInstallCard();
    if (event.key === dismissKey) {
      const dismissedUntil = Number(event.newValue);
      installDismissed = Number.isFinite(dismissedUntil) && dismissedUntil > Date.now();
      if (installDismissed) installCard.hidden = true;
    }
  });

  installButton.addEventListener("click", async () => {
    if (installConfirmed) return;
    if (deferredInstallPrompt) {
      const prompt = deferredInstallPrompt;
      deferredInstallPrompt = null;
      installButton.disabled = true;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice.outcome === "accepted") installCard.hidden = true;
      } catch {
        if (!installConfirmed) showInstallHelp();
      } finally {
        installButton.disabled = false;
      }
      return;
    }

    showInstallHelp();
  });

  installDismiss?.addEventListener("click", () => {
    installDismissed = true;
    installCard.hidden = true;
    try {
      localStorage.setItem(dismissKey, String(Date.now() + dismissalDuration));
    } catch { /* Keep the dismissal for this session when browser storage is unavailable. */ }
  });
  checkInstallation();
}

const crmSearch = document.querySelector("#crm-lead-search");
const crmFilter = document.querySelector("#crm-filter");
const crmStage = document.querySelector("#crm-search-stage");
const crmRows = document.querySelector("#crm-rows");
let crmReady = false;
const leadDetails = initializeLeadDetails();
const whatsappMessage = initializeWhatsappMessage();
const searchTrial = initializeSearchTrial({
  form: searchForm,
  criteria: searchCriteria,
  rows: crmRows,
  showSearchScreen,
  leadDetails,
  onProgress: onboarding.complete,
  onAccess(access) {
    usageWorkspace.setAccess(access);
    notifications.setAccess(access);
  },
  onUsageCRM(leads, context) {
    usageWorkspace.setCRM(leads, context);
    notifications.setCRM(leads, context);
  },
  onSearchResult: usageWorkspace.setSearch,
  onLeadDeleted: notifications.leadDeleted,
  onCRMReady(ready) {
    if (crmReady === ready) return;
    crmReady = ready;
    renderCRM();
  },
});
const settingsWorkspace = initializeSettings({
  getAuthInstance: () => auth,
  isStageInUse: (key) => [...crmRows.rows].some((row) => resolveRowStage(row) === key),
  onProfileUpdated(name) {
    document.querySelector("#account-name").textContent = name;
    const firstName = name.trim().split(/\s+/)[0].split(/[._-]/)[0] || "você";
    document.querySelector("#home-greeting-name").textContent = firstName.charAt(0).toLocaleUpperCase("pt-BR") + firstName.slice(1);
    setAvatarGradient(document.querySelector("#account-avatar"), document.querySelector("#account-email").textContent || name);
  },
});
document.querySelector("#crm-configure-pipeline").addEventListener("click", () => {
  showView("settings");
  settingsWorkspace?.open("pipeline");
  document.querySelector("#settings-panel-pipeline").focus({ preventScroll: true });
});
const crmMetrics = document.querySelector("#crm-metrics");
const crmEmpty = document.querySelector("#crm-empty");
const crmNoResults = document.querySelector("#crm-no-results");
const crmWorkspace = document.querySelector("#crm-workspace");
const crmViews = initializeCRMViews({ openLead: searchTrial.openLead, moveLeadStage: searchTrial.moveLeadStage });
const crmAnalytics = initializeAnalytics(crmRows);

function syncCRMStageOptions(records) {
  const counts = new Map();
  for (const { stage } of records) counts.set(stage, (counts.get(stage) ?? 0) + 1);

  const stages = getAnalyticsStages()
    .filter(({ key }) => key !== "other" || counts.has(key))
    .map(({ key, label }) => ({ key, label, count: counts.get(key) ?? 0 }));
  const options = [{ key: "all", label: "Todos", count: records.length }, ...stages];
  const current = [...crmStage.options];

  if (current.length === options.length && options.every(({ key, label, count }, index) => (
    current[index].value === key && current[index].text === label && current[index].dataset.selectCount === String(count)
  ))) return;

  const selection = crmStage.value;
  crmStage.replaceChildren(...options.map(({ key, label, count }) => {
    const option = new Option(label, key);
    option.dataset.selectCount = String(count);
    return option;
  }));
  crmStage.value = options.some(({ key }) => key === selection) ? selection : "all";
}

function renderCRM() {
  crmAnalytics?.refresh();
  const query = crmFilter.value.trim().toLocaleLowerCase("pt-BR");
  const records = readCRMRecords(crmRows);
  syncCRMStageOptions(records);
  const stageFilter = crmStage.value;
  const visible = records.filter(({ row, stage }) => {
    const matchesText = !query || row.textContent.toLocaleLowerCase("pt-BR").includes(query)
      || row.dataset.category?.toLocaleLowerCase("pt-BR").includes(query);
    const matches = matchesText && (stageFilter === "all" || stage === stageFilter);
    row.hidden = !matches;
    return matches;
  });
  const hasLeads = records.length > 0;
  crmWorkspace.hidden = !crmReady || !hasLeads;
  crmSearch.hidden = crmWorkspace.hidden;
  crmMetrics.hidden = !crmReady;
  crmEmpty.hidden = !crmReady || hasLeads;
  crmNoResults.hidden = crmWorkspace.hidden || visible.length > 0;
  crmViews.render(crmReady ? visible : [], stageFilter);
}
crmFilter.addEventListener("input", renderCRM);
crmStage.addEventListener("change", renderCRM);
crmSearch.addEventListener("submit", (event) => {
  event.preventDefault();
  renderCRM();
});
window.addEventListener("sfl:pipeline-changed", renderCRM);
new MutationObserver(renderCRM).observe(crmRows, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-status", "data-contacted", "data-contacted-at", "data-city", "data-company", "data-saved-at"] });
renderCRM();


async function signOutAccount(destination = "/") {
  if (auth) await auth.signOut();
  window.location.replace(destination);
}

document.querySelector("#switch-account").addEventListener("click", async () => {
  try {
    await signOutAccount("/auth.html?mode=login");
  } catch {
    showAccountActionError("Não foi possível encerrar a sessão. Tente novamente.");
  }
});

accountDeleteButton.addEventListener("click", () => {
  closeAccountPanel();
  accountDeleteError.hidden = true;
  accountDeleteError.textContent = "";
  accountDeleteDialog.showModal();
});

document.querySelector("#cancel-account-delete").addEventListener("click", () => accountDeleteDialog.close());
accountDeleteDialog.addEventListener("close", () => accountToggle.focus());

confirmAccountDeleteButton.addEventListener("click", async () => {
  if (!activeUser || !auth) {
    accountDeleteError.textContent = "Sua sessão expirou. Entre novamente e tente de novo.";
    accountDeleteError.hidden = false;
    return;
  }
  confirmAccountDeleteButton.disabled = true;
  confirmAccountDeleteButton.querySelector("span").textContent = "Apagando…";
  accountDeleteError.hidden = true;
  try {
    const token = await activeUser.getIdToken();
    const response = await fetch("/api/delete-account", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(60000),
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const messages = {
        SUBSCRIPTION_CANCEL_FAILED: "Não conseguimos cancelar sua assinatura agora, então sua conta não foi apagada. Tente de novo em alguns minutos ou chame o suporte no WhatsApp (73) 99984-4036.",
        EMAIL_NOT_VERIFIED: "Confirme seu e-mail antes de apagar a conta, para podermos cancelar sua assinatura. Se precisar, chame o suporte no WhatsApp (73) 99984-4036.",
        DELETE_ACCOUNT_NOT_CONFIGURED: "Não conseguimos apagar sua conta por aqui agora. Chame o suporte no WhatsApp (73) 99984-4036 que a gente apaga para você.",
        AUTH_ACCOUNT_DELETE_FAILED: "Não foi possível concluir a exclusão. Seus dados do app podem já ter sido removidos; tente novamente.",
        ACCOUNT_DATA_DELETE_FAILED: "Não foi possível apagar os dados da conta. Nada foi concluído; tente novamente.",
      };
      throw new Error(messages[result.error] || "Não foi possível apagar a conta. Tente novamente.");
    }
    try { await auth.signOut(); } catch { /* The Neon account was already deleted. */ }
    window.location.replace("/");
  } catch (error) {
    accountDeleteError.textContent = error?.name === "TimeoutError"
      ? "A exclusão demorou demais para responder. Confira sua conexão e tente novamente."
      : error instanceof Error ? error.message : "Não foi possível apagar a conta. Tente novamente.";
    accountDeleteError.hidden = false;
  } finally {
    confirmAccountDeleteButton.disabled = false;
    confirmAccountDeleteButton.querySelector("span").textContent = "Confirmar exclusão";
  }
});

const mobileTabHost = document.querySelector("#mobile-tab-bar");
if (mobileTabHost) {
  mobileNavigation = mountMobileNavigation({
    host: mobileTabHost,
    sidebar: document.querySelector("#app-sidebar"),
    settingsLink: document.querySelector('.dashboard-actions a[data-view-link="settings"]'),
    onNavigate: showView,
    signOut: signOutAccount,
  });
  mobileNavigation.setView(activeView);
}

document.querySelector("#sign-out").addEventListener("click", async () => {
  try {
    await signOutAccount();
  } catch {
    const accountEmail = document.querySelector("#account-email");
    accountEmail.textContent = "Não foi possível sair. Tente novamente.";
    showToast(accountEmail.textContent, "error");
  }
});

let auth = null;
let activeUser = null;
let lastAuthUid = undefined;
let authRefreshPending = false;
async function requestReachTrial(user) {
  if (user?.emailVerified !== true) return { ok: false, message: 'Confirme seu e-mail para iniciar os 14 dias grátis do Reach.' };
  try {
    const token = await user.getIdToken();
    const response = await fetch('/api/trial-start', {
      method: 'POST', cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(12000),
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = await response.json().catch(() => ({}));
    if (response.ok && result.available) return { ok: true, message: 'Teste grátis do Reach ativado por 14 dias.' };
    if (response.status === 409) return { ok: false, message: 'O teste grátis do Reach já foi usado com este e-mail. Escolha um plano pago para continuar.' };
    if (response.status === 422 && result.error === 'DISPOSABLE_EMAIL') return { ok: false, message: 'O teste grátis não funciona com e-mail temporário. Crie a conta com o seu e-mail de uso normal.' };
    if (response.status === 403) return { ok: false, message: 'Confirme seu e-mail para iniciar os 14 dias grátis do Reach.' };
    return { ok: false, message: 'Não foi possível iniciar o teste do Reach. Tente novamente.' };
  } catch {
    return { ok: false, message: 'Não foi possível iniciar o teste do Reach. Verifique sua conexão e tente novamente.' };
  }
}

async function startReachTrialFromPlans() {
  if (!activeUser) {
    const result = { ok: false, message: 'Entre na sua conta para ativar o teste grátis.' };
    showToast(result.message, "error");
    return result;
  }
  const result = await requestReachTrial(activeUser);
  if (result.ok) searchTrial.setUser(activeUser);
  showToast(result.message, result.ok ? "success" : "error");
  return result;
}

async function activatePendingTrial(user) {
  const url = new URL(window.location.href);
  let pendingAt = 0;
  try { pendingAt = Number(sessionStorage.getItem('sfl:pending-reach-trial')); } catch { /* Continue with URL intent only. */ }
  const pendingInSession = Number.isFinite(pendingAt) && pendingAt > 0 && Date.now() - pendingAt < 86400000;
  if (url.searchParams.get('startTrial') !== 'Reach' && !pendingInSession) return '';
  if (user.emailVerified !== true) return 'Confirme seu e-mail para iniciar os 14 dias grátis do Reach.';
  url.searchParams.delete('startTrial');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  const result = await requestReachTrial(user);
  if (result.ok || result.message.includes('já foi usado')) {
    try { sessionStorage.removeItem('sfl:pending-reach-trial'); } catch { /* Ignore unavailable storage. */ }
  }
  return result.ok ? '' : result.message;
}
const isAdminAccount = (user) => user?.email?.toLowerCase() === 'artur.business.sucess@gmail.com'
  && user.emailVerified === true;
async function connectAdminSession() {
  const session = await auth.getSession();
  const token = session?.data?.session?.token;
  if (!token) throw new Error('AUTH_INVALID');
  const response = await fetch('/api/admin-session', {
    method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    const messages = {
      NEON_AUTH_NOT_CONFIGURED: 'O Neon Auth ainda não está configurado no Vercel.',
      NEON_DATABASE_NOT_CONFIGURED: 'A conexão do Neon ainda não está configurada no Vercel.',
      ADMIN_UNAVAILABLE: 'O Neon não respondeu. Tente novamente em instantes.',
      AUTH_INVALID: 'A sessão não foi validada. Saia e entre novamente.',
      ACCESS_DENIED: 'Esta conta não tem acesso à administração.',
    };
    throw new Error(messages[failure.error] || `Falha ao ativar o acesso (HTTP ${response.status}).`);
  }
  return true;
}
async function applyAuthUser(user) {
    const nextUid = user?.uid || null;
    if (nextUid === lastAuthUid) return;
    activeUser = user || null;
    whatsappMessage.setUser(user?.uid ?? "");
    // A missing session must redirect before optional UI initialization can fail.
    if (!user) {
      appLoading.restartStartup();
      window.location.replace("/auth?mode=login");
      return;
    }
    if (isAdminAccount(user)) {
      const wantsAdmin = new URL(window.location.href).searchParams.get('openAdmin') === '1';
      const renewAdmin = () => connectAdminSession().then(() => true).catch((error) => {
        console.error("Admin session activation failed", error);
        return false;
      });
      renewAdmin().then((ok) => { if (ok && wantsAdmin) window.location.replace('/admin/'); });
      // The admin cookie lasts 15 minutes: renew it while the app stays open.
      setInterval(() => { if (!document.hidden) renewAdmin(); }, 8 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) renewAdmin(); });
    }
    referralUser = user;
    if (activeView === 'referrals') showReferrals();
    usageWorkspace.setUser(user);
    notifications.setUser(user.uid, () => user.getIdToken());
    onboarding.setUser(user.uid);
    const name = user.displayName?.trim() || user.email?.split("@")[0] || "Sua conta";
    document.querySelector("#account-name").textContent = name;
    const firstName = name.trim().split(/\s+/)[0].split(/[._-]/)[0] || "você";
    document.querySelector("#home-greeting-name").textContent = firstName.charAt(0).toLocaleUpperCase("pt-BR") + firstName.slice(1);
    document.querySelector("#account-email").textContent = user.email || "";
    setAvatarGradient(document.querySelector("#account-avatar"), user.email || name);
    authView.dataset.auth = "ready";
    // Read saved stages now; defer edits and default writes until legacy migration finishes.
    setPipelineUser(user.uid, { readOnly: true });
    settingsWorkspace?.setUser(user, { pipelinePending: true });
    // Open the authenticated shell even if optional legacy migration is slow.
    appLoading.finishStartup();
    // Avoid leaving the Search view on its restoration placeholder if a later startup step fails.
    if (activeView === "search") showSearchScreen("intro", false);
    if (!document.querySelector('[data-view="analytics"]').hidden) onboarding.complete("analytics");
    // Start search access independently; the optional legacy CRM import can be slow.
    const trialNotice = await activatePendingTrial(user);
    const finishSearchLoading = appLoading.begin('search');
    const searchReady = searchTrial.setUser(user, { deferCRM: true });
    if (trialNotice) {
      const status = document.querySelector('#trial-search-access-status');
      status.textContent = trialNotice;
      status.hidden = false;
    }
    // Start the CRM read/sync independently; legacy migration may take a long time.
    searchTrial.connectWorkspace(user).catch((error) => {
      console.error("CRM initialization failed", error);
    });
    try {
      await searchReady;
    } finally {
      finishSearchLoading();
    }
    // Import legacy data in the background before settings can seed workspace defaults.
    void migrateLegacyWorkspace(auth, user).then(() => {
      if (user.uid !== activeUser?.uid) return;
      setPipelineUser(user.uid);
      settingsWorkspace?.setUser(user);
    }).catch(() => {});
    // Only deduplicate sessions whose essential UI initialization succeeded.
    lastAuthUid = nextUid;
    appLoading.finishStartup();
}

async function refreshAuthState() {
  if (!auth || authRefreshPending) return;
  authRefreshPending = true;
  try { await applyAuthUser(await readNeonSession(auth)); }
  catch (error) {
    console.error("App initialization failed", error);
    if (lastAuthUid === undefined) {
      appLoading.restartStartup();
      appLoading.failStartup();
    }
  }
  finally { authRefreshPending = false; }
}

try {
  auth = await getNeonAuth();
  await refreshAuthState();
  window.setInterval(refreshAuthState, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAuthState(); });
} catch {
  appLoading.failStartup();
}
