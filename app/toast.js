const MAX_TOASTS = 3;
const DEFAULT_DURATION = 4200;
const toastRecords = new Map();
let host;

function getHost() {
  if (host?.isConnected) return host;
  host = document.querySelector("#app-toast-region");
  if (!host) {
    host = document.createElement("div");
    host.id = "app-toast-region";
    host.className = "app-toast-region";
    host.setAttribute("role", "region");
    host.setAttribute("aria-label", "Avisos");
    document.body.append(host);
  }
  return host;
}

function makeIcon(type) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 20 20");
  icon.setAttribute("aria-hidden", "true");
  if (type === "success") {
    const circle = document.createElementNS(icon.namespaceURI, "circle");
    circle.setAttribute("cx", "10");
    circle.setAttribute("cy", "10");
    circle.setAttribute("r", "9");
    circle.setAttribute("fill", "currentColor");
    const check = document.createElementNS(icon.namespaceURI, "path");
    check.setAttribute("d", "m5.7 10.2 2.7 2.6 5.9-6");
    check.setAttribute("fill", "none");
    check.setAttribute("stroke", "#fff");
    check.setAttribute("stroke-width", "1.8");
    check.setAttribute("stroke-linecap", "round");
    check.setAttribute("stroke-linejoin", "round");
    icon.append(circle, check);
  } else {
    const circle = document.createElementNS(icon.namespaceURI, "circle");
    circle.setAttribute("cx", "10");
    circle.setAttribute("cy", "10");
    circle.setAttribute("r", "9");
    circle.setAttribute("fill", "currentColor");
    const cross = document.createElementNS(icon.namespaceURI, "path");
    cross.setAttribute("d", "m7 7 6 6m0-6-6 6");
    cross.setAttribute("fill", "none");
    cross.setAttribute("stroke", "#fff");
    cross.setAttribute("stroke-width", "1.8");
    cross.setAttribute("stroke-linecap", "round");
    icon.append(circle, cross);
  }
  return icon;
}

function removeRecord(record) {
  clearTimeout(record.timer);
  clearTimeout(record.fallback);
  if (toastRecords.get(record.key) === record) toastRecords.delete(record.key);
  record.element.remove();
}

function dismiss(record) {
  if (record.leaving) return;
  record.leaving = true;
  clearTimeout(record.timer);
  const finish = () => removeRecord(record);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish();
    return;
  }
  record.element.classList.add("is-leaving");
  record.element.addEventListener("animationend", finish, { once: true });
  record.fallback = window.setTimeout(finish, 260);
}

export function showToast(message, type = "success", duration = DEFAULT_DURATION) {
  const text = String(message ?? "").trim().slice(0, 220);
  if (!text) return;
  const tone = type === "error" ? "error" : "success";
  const key = tone + ":" + text;
  const previous = toastRecords.get(key);
  if (previous && !previous.leaving) {
    clearTimeout(previous.timer);
    previous.timer = window.setTimeout(() => dismiss(previous), duration);
    return;
  }

  const region = getHost();
  const records = [...toastRecords.values()].filter((record) => !record.leaving);
  if (records.length >= MAX_TOASTS) dismiss(records[0]);

  const element = document.createElement("div");
  element.className = "app-toast";
  element.dataset.tone = tone;
  element.setAttribute("role", tone === "error" ? "alert" : "status");

  const icon = document.createElement("span");
  icon.className = "app-toast-icon";
  icon.append(makeIcon(tone));

  const copy = document.createElement("span");
  copy.className = "app-toast-message";
  copy.textContent = text;

  const close = document.createElement("button");
  close.className = "app-toast-close";
  close.type = "button";
  close.setAttribute("aria-label", "Fechar aviso");
  close.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>';

  element.append(icon, copy, close);
  const record = { key, element, timer: 0, fallback: 0, leaving: false };
  toastRecords.set(key, record);
  region.prepend(element);
  close.addEventListener("click", () => dismiss(record));
  record.timer = window.setTimeout(() => dismiss(record), duration);
}
