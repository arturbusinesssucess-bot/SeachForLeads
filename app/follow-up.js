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

const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long" });

// Calendário no estilo do iPhone, no lugar do seletor de data do navegador (que não aceita estilo).
function createCalendar(section, onPick) {
  let selected = "";
  const trigger = document.createElement("button");
  const panel = document.createElement("div");
  trigger.type = "button";
  trigger.className = "ios-date-trigger";
  trigger.setAttribute("aria-expanded", "false");
  panel.className = "ios-calendar";
  panel.hidden = true;
  panel.innerHTML = '<div class="ios-calendar-head"><strong aria-live="polite"></strong><button type="button" data-step="-1" aria-label="Mês anterior">‹</button><button type="button" data-step="1" aria-label="Próximo mês">›</button></div>'
    + '<div class="ios-calendar-week" aria-hidden="true"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div><div class="ios-calendar-days"></div>';
  trigger.textContent = "Outro dia";
  section.querySelector(".crm-follow-up-quick").append(trigger);
  section.querySelector("[data-follow-up-choices]").append(panel);
  const title = panel.querySelector("strong");
  const days = panel.querySelector(".ios-calendar-days");
  const previous = panel.querySelector('[data-step="-1"]');
  let year;
  let month;

  function draw() {
    const today = dayKey();
    const name = monthName.format(new Date(year, month, 1));
    title.textContent = `${name[0].toLocaleUpperCase("pt-BR")}${name.slice(1)} de ${year}`;
    previous.disabled = dayKey(new Date(year, month, 1)) <= today;
    const cells = Array.from({ length: new Date(year, month, 1).getDay() }, () => document.createElement("span"));
    for (let day = 1; day <= new Date(year, month + 1, 0).getDate(); day += 1) {
      const date = new Date(year, month, day);
      const key = dayKey(date);
      const cell = document.createElement("button");
      cell.type = "button";
      cell.textContent = String(day);
      cell.dataset.day = key;
      cell.disabled = key < today;
      cell.setAttribute("aria-label", longDate.format(date));
      cell.setAttribute("aria-pressed", String(key === selected));
      if (key === today) cell.setAttribute("aria-current", "date");
      cells.push(cell);
    }
    days.replaceChildren(...cells);
  }

  function open(show) {
    panel.hidden = !show;
    trigger.setAttribute("aria-expanded", String(show));
    if (!show) return;
    const start = new Date();
    year = start.getFullYear();
    month = start.getMonth();
    draw();
    panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  trigger.addEventListener("click", () => open(panel.hidden));
  panel.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.step) {
      const next = new Date(year, month + Number(button.dataset.step), 1);
      year = next.getFullYear();
      month = next.getMonth();
      draw();
    } else if (button.dataset.day) {
      selected = button.dataset.day;
      open(false);
      onPick(selected);
      selected = "";
    }
  });
  return { open };
}

export function initializeFollowUp({ setFollowUp, openLead, onError }) {
  const section = document.querySelector("#crm-follow-up");
  const current = section.querySelector("[data-follow-up-current]");
  const choices = section.querySelector("[data-follow-up-choices]");
  const banners = [...document.querySelectorAll("[data-follow-up-due]")];
  let lead;
  let leads = [];
  let busy = false;
  const calendar = createCalendar(section, (day) => save(day));

  function renderLead(next) {
    if (lead?.id !== next.id) calendar.open(false);
    lead = next;
    const description = describeDay(lead.followUp);
    current.hidden = !description;
    choices.hidden = Boolean(description);
    if (description) {
      current.querySelector("span").textContent = `📌 Falar de novo: ${description}`;
      calendar.open(false);
    }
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
    else if ("followUpClear" in button.dataset) save(null);
  });
  // The date changes while the app stays open in the background.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderList(); });

  return { renderLead, renderList };
}
