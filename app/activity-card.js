// Leads saved per month, drawn as the bar card beside the funnel.
const MONTHS = 7;
const number = new Intl.NumberFormat("pt-BR");
const change = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0, signDisplay: "exceptZero" });
const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short" });
const longMonth = new Intl.DateTimeFormat("pt-BR", { month: "long" });

export function summarizeActivity(timestamps, now = new Date()) {
  const months = Array.from({ length: MONTHS }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - MONTHS + 1 + index, 1);
    return { start: date.getTime(), short: shortMonth.format(date).replace(".", ""), long: longMonth.format(date), total: 0 };
  });
  const current = months[MONTHS - 1];
  const previous = months[MONTHS - 2];
  // The current month is still open, so it is compared with the same days of the month before.
  const sameDay = Math.min(previous.start + (now.getTime() - current.start), current.start - 1);
  let before = 0;
  for (const time of timestamps) {
    if (time > now.getTime()) continue;
    const month = months.findLast(({ start }) => time >= start);
    if (month) month.total++;
    if (time >= previous.start && time <= sameDay) before++;
  }
  return { months, change: before ? (current.total - before) / before * 100 : null };
}

export function initializeActivity(card) {
  const host = card.querySelector("#analytics-activity");
  const title = card.querySelector("h2");
  const figure = card.querySelector("#activity-number");
  const badge = card.querySelector("#activity-badge");
  const compare = card.querySelector("#activity-compare");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let summary;
  let signature;
  let frame;
  let shown = 0;

  function count(target, animate) {
    cancelAnimationFrame(frame);
    const from = shown;
    if (!animate || reducedMotion.matches || from === target) {
      shown = target;
      figure.textContent = number.format(target);
      return;
    }
    let started;
    frame = requestAnimationFrame(function step(time) {
      started ??= time;
      const progress = Math.min((time - started) / 700, 1);
      shown = Math.round(from + (target - from) * (1 - (1 - progress) ** 3));
      figure.textContent = number.format(shown);
      if (progress < 1) frame = requestAnimationFrame(step);
    });
  }

  function show(index = MONTHS - 1, animate = false) {
    const month = summary.months[index];
    const current = index === MONTHS - 1;
    title.textContent = `Leads salvos em ${month.long}`;
    count(month.total, animate);
    badge.hidden = !current || summary.change === null;
    if (!badge.hidden) badge.textContent = `${change.format(summary.change)}%`;
    if (!summary.months.some(({ total }) => total)) compare.textContent = "Salve leads e veja as barras crescerem aqui.";
    else if (!current) compare.textContent = "";
    else compare.textContent = summary.change === null ? "" : `em relação ao mesmo período de ${summary.months[MONTHS - 2].long}`;
  }

  function activate(column) {
    const bars = host.firstElementChild;
    for (const item of bars.children) item.toggleAttribute("data-active", item === column);
    bars.toggleAttribute("data-active", Boolean(column));
    show(column ? [...bars.children].indexOf(column) : undefined);
  }

  function draw() {
    const { months } = summary;
    const peak = Math.max(1, ...months.map(({ total }) => total));
    let bars = host.querySelector(".activity-bars");
    if (!bars) {
      bars = document.createElement("div");
      bars.className = "activity-bars";
      bars.setAttribute("role", "img");
      months.forEach((_, index) => {
        const column = document.createElement("div");
        column.className = "activity-month";
        const track = document.createElement("span");
        track.className = "activity-track";
        const bar = document.createElement("span");
        bar.className = "activity-bar";
        bar.style.setProperty("--order", String(index));
        track.append(bar);
        column.append(track, document.createElement("span"));
        column.addEventListener("pointerenter", () => activate(column));
        bars.append(column);
      });
      // A tapped month stays selected until the next tap elsewhere.
      bars.addEventListener("pointerleave", ({ pointerType }) => { if (pointerType !== "touch") activate(null); });
      document.addEventListener("pointerdown", ({ target }) => { if (bars.hasAttribute("data-active") && !bars.contains(target)) activate(null); });
      host.replaceChildren(bars);
    }
    bars.setAttribute("aria-label", `Leads salvos por mês. ${months.map(({ long, total }) => `${long}: ${number.format(total)}`).join("; ")}.`);
    months.forEach(({ short, total }, index) => {
      const column = bars.children[index];
      column.querySelector(".activity-bar").style.height = total ? `${Math.max(total / peak * 100, 9)}%` : "0";
      column.lastElementChild.textContent = short;
    });
    activate(null);
  }

  return {
    render(timestamps) {
      summary = summarizeActivity(timestamps);
      const next = JSON.stringify(summary);
      if (next === signature) return;
      signature = next;
      draw();
    },
    enter() {
      if (!summary) return;
      shown = 0;
      show(undefined, true);
    },
  };
}
