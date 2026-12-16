// Lembrete de retorno: o usuário marca um dia para falar de novo com um lead salvo.
const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });

export function dayKey(date = new Date(), offset = 0) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return dayKey(date) === value ? date : null;
}

function daysFromToday(value, now) {
  const date = parseDay(value);
  if (!date) return null;
  return Math.round((date - parseDay(dayKey(now))) / 86_400_000);
}

export function describeDay(value, now = new Date()) {
  const days = daysFromToday(value, now);
  if (days === null) return "";
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "atrasado 1 dia";
  if (days < 0) return `atrasado ${-days} dias`;
  return longDate.format(parseDay(value));
}

export function dueLeads(leads, now = new Date()) {
  return leads.filter((lead) => daysFromToday(lead.followUp, now) <= 0 && parseDay(lead.followUp))
    .sort((a, b) => a.followUp.localeCompare(b.followUp));
}

export function initializeFollowUp({ setFollowUp, openLead, onError }) {
  const section = document.querySelector("#crm-follow-up");
  const current = section.querySelector("[data-follow-up-current]");
  const choices = section.querySelector("[data-follow-up-choices]");
  const input = section.querySelector('input[type="date"]');
  const banners = [...document.querySelectorAll("[data-follow-up-due]")];
  let lead;
  let leads = [];
  let busy = false;

  function renderLead(next) {
    if (lead?.id !== next.id) input.value = "";
    lead = next;
    const description = describeDay(lead.followUp);
    current.hidden = !description;
    choices.hidden = Boolean(description);
    if (description) current.querySelector("span").textContent = `📌 Falar de novo: ${description}`;
    input.min = dayKey();
  }

  function renderList(next = leads) {
    leads = next;
    const due = dueLeads(leads);
    for (const banner of banners) {
      banner.hidden = !due.length;
      banner.querySelector("h2").textContent = due.length === 1
        ? "📌 1 empresa para chamar hoje" : `📌 ${due.length} empresas para chamar hoje`;
      banner.querySelector("ul").replaceChildren(...due.map((item) => {
        const row = document.createElement("li");
        const button = document.createElement("button");
        const name = document.createElement("strong");
        const when = document.createElement("span");
        button.type = "button";
        name.textContent = item.company;
        when.textContent = describeDay(item.followUp);
        button.append(name, when);
        button.addEventListener("click", () => {
          // The lead drawer lives inside the CRM view, so that view has to be open first.
          if (!banner.closest('[data-view="crm"]')) document.querySelector('[data-open-view="crm"]')?.click();
          window.requestAnimationFrame(() => openLead(item.id));
        });
        row.append(button);
        return row;
      }));
    }
  }

  async function save(value) {
    if (!lead || busy) return;
    busy = true;
    section.setAttribute("aria-busy", "true");
    try {
      await setFollowUp(lead.id, value);
    } catch {
      onError();
    } finally {
      busy = false;
      section.removeAttribute("aria-busy");
    }
  }

  section.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.followUpDays) save(dayKey(new Date(), Number(button.dataset.followUpDays)));
    else if ("followUpSet" in button.dataset) {
      if (parseDay(input.value) && input.value >= dayKey()) save(input.value);
      else input.focus();
    } else if ("followUpClear" in button.dataset) save(null);
  });
  // The date changes while the app stays open in the background.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderList(); });

  return { renderLead, renderList };
}
