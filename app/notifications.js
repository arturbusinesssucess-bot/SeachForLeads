const STORAGE_PREFIX = "sfl:notifications:v1:";
const CRM_MILESTONES = [5, 10, 25, 50, 100];
const MAX_ACTIONS = 150;

function remainingTime(isoDate) {
  const end = new Date(isoDate).getTime();
  if (!Number.isFinite(end)) return null;
  const milliseconds = Math.max(0, end - Date.now());
  const totalHours = Math.ceil(milliseconds / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0 && hours === 0) return `${days} ${days === 1 ? "dia restante" : "dias restantes"}`;
  if (days > 0) return `${days} ${days === 1 ? "dia" : "dias"} e ${hours} ${hours === 1 ? "hora" : "horas"} restantes`;
  if (hours > 0) return `${hours} ${hours === 1 ? "hora restante" : "horas restantes"}`;
  return "Período encerrado";
}

function readStored(uid) {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_PREFIX + uid) || "{}");
    return {
      actions: Array.isArray(value.actions) ? value.actions.filter((item) => (
        item && typeof item.id === "string" && item.type === "deleted" && Number.isFinite(item.at)
      )).slice(0, MAX_ACTIONS) : [],
      milestones: Array.isArray(value.milestones) ? value.milestones.filter(Number.isInteger) : [],
      dismissed: Array.isArray(value.dismissed) ? value.dismissed.filter((item) => typeof item === "string").slice(-150) : [],
      seen: Array.isArray(value.seen) ? value.seen.filter((item) => typeof item === "string").slice(-150) : [],
    };
  } catch {
    return { actions: [], milestones: [], dismissed: [], seen: [] };
  }
}

export function initializeNotifications() {
  const button = document.querySelector("#notifications-toggle");
  const badge = document.querySelector("#notifications-badge");
  const panel = document.querySelector("#notifications-panel");
  const list = document.querySelector("#notifications-list");
  let uid = null;
  let data = readStored("");
  let access = null;

  function persist() {
    if (!uid) return;
    try { localStorage.setItem(STORAGE_PREFIX + uid, JSON.stringify(data)); }
    catch { /* Keep notifications available for this session. */ }
  }

  function items() {
    const output = [];
    if (access?.accessUntil && access.available) {
      const remainder = remainingTime(access.accessUntil);
      if (remainder && access.planStatus === "trialing" && access.plan === "Reach") {
        output.push({
          id: `trial:${access.accessUntil}`,
          title: "Teste grátis do Reach",
          detail: `${remainder}. Acesso até ${new Date(access.accessUntil).toLocaleDateString("pt-BR")}.`,
          at: new Date(access.accessUntil).getTime(),
        });
      } else if (remainder && ["active", "canceled", "past_due"].includes(access.planStatus) && access.plan) {
        const period = access.billingPeriod === "annual" ? "anual" : access.billingPeriod === "monthly" ? "mensal" : "";
        output.push({
          id: `plan:${access.plan}:${access.accessUntil}`,
          title: `Plano ${access.plan}${period ? ` ${period}` : ""}`,
          detail: `${remainder}. Acesso até ${new Date(access.accessUntil).toLocaleDateString("pt-BR")}.`,
          at: new Date(access.accessUntil).getTime(),
        });
      }
    }
    for (const count of data.milestones) {
      output.push({
        id: `crm:${count}`,
        title: `${count} leads no CRM`,
        detail: `Você alcançou ${count} leads salvos no CRM.`,
        at: count,
      });
    }
    for (const action of data.actions) {
      output.push({
        id: action.id,
        title: "Lead removido",
        detail: `Um lead foi excluído do CRM em ${new Date(action.at).toLocaleDateString("pt-BR")}.`,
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
    badge.textContent = unread <= 4 ? String(unread) : `+${Math.min(99, unread - 4)}`;
    button.setAttribute("aria-label", unread ? `Notificações, ${unread} não lidas` : "Notificações");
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
      dismiss.setAttribute("aria-label", `Dispensar ${item.title}`);
      dismiss.textContent = "×";
      dismiss.addEventListener("click", () => {
        row.classList.add("is-leaving");
        window.setTimeout(() => {
          data.dismissed.push(item.id);
          data.dismissed = data.dismissed.slice(-150);
          persist();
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
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }

  button.addEventListener("click", () => {
    const opening = panel.hidden;
    panel.hidden = !opening;
    button.setAttribute("aria-expanded", String(opening));
    if (opening) {
      data.seen = [...new Set([...data.seen, ...items().map((item) => item.id)])].slice(-150);
      persist();
      render();
    }
  });
  document.addEventListener("click", (event) => {
    if (!panel.hidden && !(event.target instanceof Element && event.target.closest(".dashboard-notifications"))) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      close();
      button.focus();
    }
  });
  window.setInterval(() => {
    if (uid && access?.accessUntil) render();
  }, 60_000);
  window.addEventListener("storage", (event) => {
    if (uid && event.key === STORAGE_PREFIX + uid) {
      data = readStored(uid);
      render();
    }
  });
  render();

  return {
    setUser(nextUid) {
      uid = nextUid || null;
      data = uid ? readStored(uid) : readStored("");
      access = null;
      close();
      render();
    },
    setAccess(nextAccess) {
      access = nextAccess;
      render();
    },
    setCRM(leads, { confirmed = false } = {}) {
      if (!uid || !confirmed || !Array.isArray(leads)) return;
      const count = new Set(leads.map((lead) => lead?.id).filter(Boolean)).size;
      let changed = false;
      for (const milestone of CRM_MILESTONES) {
        if (count >= milestone && !data.milestones.includes(milestone)) {
          data.milestones.push(milestone);
          changed = true;
        }
      }
      if (changed) {
        persist();
        render();
      }
    },
    leadDeleted() {
      if (!uid) return;
      data.actions.unshift({ id: `deleted:${crypto.randomUUID()}`, type: "deleted", at: Date.now() });
      data.actions = data.actions.slice(0, MAX_ACTIONS);
      persist();
      render();
    },
    close,
  };
}
