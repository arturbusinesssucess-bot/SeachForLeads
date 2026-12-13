
import { animatePresence } from "./presence.js?v=app-presence-20261213";

const STORAGE_PREFIX = "sfl:notifications:v1:";
const CRM_MILESTONES = [5, 10, 25, 50, 100];
const MAX_ACTIONS = 150;
const MAX_STATE_IDS = 150;

function emptyData() {
  return { actions: [], milestones: [], dismissed: [], seen: [] };
}

function remainingTime(isoDate) {
  const end = new Date(isoDate).getTime();
  if (!Number.isFinite(end)) return null;
  const milliseconds = Math.max(0, end - Date.now());
  const totalHours = Math.ceil(milliseconds / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0 && hours === 0) return days + (days === 1 ? " dia restante" : " dias restantes");
  if (days > 0) return days + (days === 1 ? " dia" : " dias") + " e " + hours + (hours === 1 ? " hora restante" : " horas restantes");
  if (hours > 0) return hours + (hours === 1 ? " hora restante" : " horas restantes");
  return "Período encerrado";
}

function readStored(uid) {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_PREFIX + uid) || "{}");
    return {
      actions: Array.isArray(value.actions) ? value.actions.filter((item) => (
        item && typeof item.id === "string" && item.type === "deleted" && Number.isFinite(item.at)
      )).sort((a, b) => b.at - a.at).slice(0, MAX_ACTIONS) : [],
      milestones: Array.isArray(value.milestones) ? [...new Set(value.milestones.filter(Number.isInteger))] : [],
      dismissed: Array.isArray(value.dismissed) ? [...new Set(value.dismissed.filter((item) => typeof item === "string"))].slice(-MAX_STATE_IDS) : [],
      seen: Array.isArray(value.seen) ? [...new Set(value.seen.filter((item) => typeof item === "string"))].slice(-MAX_STATE_IDS) : [],
    };
  } catch {
    return emptyData();
  }
}

function mergeData(first, second) {
  const actionMap = new Map();
  for (const action of [...first.actions, ...second.actions]) {
    if (action && typeof action.id === "string" && Number.isFinite(action.at)) actionMap.set(action.id, action);
  }
  return {
    actions: [...actionMap.values()].sort((a, b) => b.at - a.at).slice(0, MAX_ACTIONS),
    milestones: [...new Set([...first.milestones, ...second.milestones].filter(Number.isInteger))],
    dismissed: [...new Set([...first.dismissed, ...second.dismissed])].slice(-MAX_STATE_IDS),
    seen: [...new Set([...first.seen, ...second.seen])].slice(-MAX_STATE_IDS),
  };
}

function normalizeRemote(value) {
  if (!value || typeof value !== "object") return emptyData();
  return {
    actions: Array.isArray(value.actions) ? value.actions.filter((item) => (
      item && typeof item.id === "string" && item.type === "deleted" && Number.isFinite(item.at)
    )).sort((a, b) => b.at - a.at).slice(0, MAX_ACTIONS) : [],
    milestones: Array.isArray(value.milestones) ? [...new Set(value.milestones.filter(Number.isInteger))] : [],
    dismissed: Array.isArray(value.dismissed) ? [...new Set(value.dismissed.filter((item) => typeof item === "string"))].slice(-MAX_STATE_IDS) : [],
    seen: Array.isArray(value.seen) ? [...new Set(value.seen.filter((item) => typeof item === "string"))].slice(-MAX_STATE_IDS) : [],
  };
}

function remoteEvents(local, remote) {
  const knownActions = new Set(remote.actions.map((item) => item.id));
  const knownMilestones = new Set(remote.milestones);
  const events = local.actions
    .filter((item) => !knownActions.has(item.id))
    .map((item) => ({ id: item.id, kind: "lead_deleted", at: item.at }));
  for (const milestone of local.milestones) {
    if (!knownMilestones.has(milestone) && CRM_MILESTONES.includes(milestone)) {
      events.push({ id: "crm:" + milestone, kind: "crm_milestone", milestone, at: Date.now() });
    }
  }
  return events;
}

function remoteStates(local, remote) {
  const localSeen = new Set(local.seen);
  const localDismissed = new Set(local.dismissed);
  const remoteSeen = new Set(remote.seen);
  const remoteDismissed = new Set(remote.dismissed);
  const ids = new Set([...localSeen, ...localDismissed]);
  return [...ids].map((id) => ({
    id,
    seen: localSeen.has(id) && !remoteSeen.has(id),
    dismissed: localDismissed.has(id) && !remoteDismissed.has(id),
  })).filter((state) => state.seen || state.dismissed);
}

export function initializeNotifications() {
  const button = document.querySelector("#notifications-toggle");
  const badge = document.querySelector("#notifications-badge");
  const panel = document.querySelector("#notifications-panel");
  const list = document.querySelector("#notifications-list");
  let uid = null;
  let getIdToken = null;
  let data = readStored("");
  let access = null;
  let syncPromise = null;
  let lastSyncAt = 0;

  function persist() {
    if (!uid) return;
    try {
      const key = STORAGE_PREFIX + uid;
      const value = JSON.stringify(data);
      if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
    } catch { /* Keep notifications available for this session. */ }
  }

  async function postChanges({ events = [], states = [] } = {}) {
    const currentUid = uid;
    const tokenProvider = getIdToken;
    if (!currentUid || !tokenProvider || (!events.length && !states.length)) return false;
    try {
      const token = await tokenProvider();
      if (!token || uid !== currentUid || getIdToken !== tokenProvider) return false;
      const response = await fetch("/api/workspace?resource=notifications", {
        method: "PATCH",
        cache: "no-store",
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ events, states }),
      });
      return response.ok && uid === currentUid && getIdToken === tokenProvider;
    } catch {
      return false;
    }
  }

  async function syncRemote() {
    if (!uid || !getIdToken) return;
    if (syncPromise) return syncPromise;
    if (Date.now() - lastSyncAt < 15_000) return;
    const currentUid = uid;
    syncPromise = (async () => {
      try {
        const token = await getIdToken();
        if (!token || uid !== currentUid) return;
        const response = await fetch("/api/workspace?resource=notifications", {
          cache: "no-store",
          credentials: "same-origin",
          signal: AbortSignal.timeout(12000),
          headers: { Authorization: "Bearer " + token },
        });
        if (!response.ok || uid !== currentUid) return;
        lastSyncAt = Date.now();
        const remote = normalizeRemote(await response.json());
        const local = data;
        data = mergeData(local, remote);
        persist();
        await postChanges({ events: remoteEvents(local, remote), states: remoteStates(local, remote) });
        if (button.getAttribute("aria-expanded") === "true") {
          const newlySeen = items().filter((item) => !data.seen.includes(item.id)).map((item) => item.id);
          if (newlySeen.length) {
            data.seen = [...new Set([...data.seen, ...newlySeen])].slice(-MAX_STATE_IDS);
            persist();
            await postChanges({ states: newlySeen.map((id) => ({ id, seen: true, dismissed: false })) });
          }
        }
        render();
      } catch {
        /* Preserve the local notification cache when Neon is unavailable. */
      }
    })().finally(() => { syncPromise = null; });
    return syncPromise;
  }

  function items() {
    const output = [];
    if (access?.accessUntil && access.available) {
      const remainder = remainingTime(access.accessUntil);
      if (remainder && access.planStatus === "trialing" && access.plan === "Reach") {
        output.push({
          id: "trial:" + access.accessUntil,
          title: "Teste grátis do Reach",
          detail: remainder + ". Acesso até " + new Date(access.accessUntil).toLocaleDateString("pt-BR") + ".",
          at: new Date(access.accessUntil).getTime(),
        });
      } else if (remainder && ["active", "canceled", "past_due"].includes(access.planStatus) && access.plan) {
        const period = access.billingPeriod === "annual" ? "anual" : access.billingPeriod === "monthly" ? "mensal" : "";
        output.push({
          id: "plan:" + access.plan + ":" + access.accessUntil,
          title: "Plano " + access.plan + (period ? " " + period : ""),
          detail: remainder + ". Acesso até " + new Date(access.accessUntil).toLocaleDateString("pt-BR") + ".",
          at: new Date(access.accessUntil).getTime(),
        });
      }
    }
    for (const count of data.milestones) {
      output.push({
        id: "crm:" + count,
        title: count + " leads no CRM",
        detail: "Você alcançou " + count + " leads salvos no CRM.",
        at: count,
      });
    }
    for (const action of data.actions) {
      output.push({
        id: action.id,
        title: "Lead removido",
        detail: "Um lead foi excluído do CRM em " + new Date(action.at).toLocaleDateString("pt-BR") + ".",
        at: action.at,
      });
    }
    return output.filter((item) => !data.dismissed.includes(item.id))
      .sort((a, b) => b.at - a.at);
  }

  function render() {
    const notifications = uid ? items() : [];
    const unread = notifications.filter((item) => !data.seen.includes(item.id)).length;
    badge.hidden = unread === 0;
    badge.textContent = unread <= 4 ? String(unread) : "+" + Math.min(99, unread - 4);
    button.setAttribute("aria-label", unread ? "Notificações, " + unread + " não lidas" : "Notificações");
    const fragment = document.createDocumentFragment();
    if (notifications.length === 0) {
      const empty = document.createElement("li");
      empty.className = "notifications-empty";
      empty.textContent = "Nenhuma notificação por enquanto.";
      fragment.append(empty);
    }
    for (const item of notifications) {
      const row = document.createElement("li");
      row.className = "notification-item";
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "notification-dismiss";
      dismiss.setAttribute("aria-label", "Dispensar " + item.title);
      dismiss.textContent = "×";
      dismiss.addEventListener("click", () => {
        row.classList.add("is-leaving");
        window.setTimeout(() => {
          data.dismissed = [...new Set([...data.dismissed, item.id])].slice(-MAX_STATE_IDS);
          persist();
          void postChanges({ states: [{ id: item.id, seen: true, dismissed: true }] });
          render();
        }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 190);
      }, { once: true });
      const copy = document.createElement("div");
      copy.className = "notification-copy";
      const title = document.createElement("strong");
      title.className = "notification-title";
      title.textContent = item.title;
      const detail = document.createElement("p");
      detail.className = "notification-detail";
      detail.textContent = item.detail;
      copy.append(title, detail);
      row.append(dismiss, copy);
      fragment.append(row);
    }
    list.replaceChildren(fragment);
  }

  function close() {
    button.setAttribute("aria-expanded", "false");
    void animatePresence(panel, false, "popover");
  }

  button.addEventListener("click", () => {
    const opening = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(opening));
    void animatePresence(panel, opening, "popover");
    if (opening) {
      const notificationIds = items().map((item) => item.id);
      data.seen = [...new Set([...data.seen, ...notificationIds])].slice(-MAX_STATE_IDS);
      persist();
      void postChanges({ states: notificationIds.map((id) => ({ id, seen: true, dismissed: false })) });
      render();
      lastSyncAt = 0;
      void syncRemote();
    }
  });
  document.addEventListener("click", (event) => {
    if (button.getAttribute("aria-expanded") === "true" && !(event.target instanceof Element && event.target.closest(".dashboard-notifications"))) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && button.getAttribute("aria-expanded") === "true") {
      close();
      button.focus();
    }
  });
  window.addEventListener("focus", () => { void syncRemote(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncRemote();
  });
  window.setInterval(() => {
    if (uid && access?.accessUntil) render();
  }, 60_000);
  window.addEventListener("storage", (event) => {
    if (uid && event.key === STORAGE_PREFIX + uid) {
      data = mergeData(data, readStored(uid));
      persist();
      render();
      void syncRemote();
    }
  });
  render();

  return {
    setUser(nextUid, tokenProvider) {
      if (uid !== (nextUid || null)) lastSyncAt = 0;
      uid = nextUid || null;
      getIdToken = typeof tokenProvider === "function" ? tokenProvider : null;
      data = uid ? readStored(uid) : readStored("");
      access = null;
      close();
      render();
      void syncRemote();
    },
    setAccess(nextAccess) {
      access = nextAccess;
      render();
    },
    setCRM(leads, { confirmed = false } = {}) {
      if (!uid || !confirmed || !Array.isArray(leads)) return;
      const count = new Set(leads.map((lead) => lead?.id).filter(Boolean)).size;
      const added = [];
      for (const milestone of CRM_MILESTONES) {
        if (count >= milestone && !data.milestones.includes(milestone)) {
          data.milestones.push(milestone);
          added.push({ id: "crm:" + milestone, kind: "crm_milestone", milestone, at: Date.now() });
        }
      }
      if (added.length) {
        persist();
        void postChanges({ events: added });
        render();
      }
    },
    leadDeleted() {
      if (!uid) return;
      const action = { id: "deleted:" + crypto.randomUUID(), type: "deleted", at: Date.now() };
      data.actions.unshift(action);
      data.actions = data.actions.slice(0, MAX_ACTIONS);
      persist();
      void postChanges({ events: [{ id: action.id, kind: "lead_deleted", at: action.at }] });
      render();
    },
    close,
  };
}
