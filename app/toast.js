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

// Heroicons 24/solid: check-circle and x-circle.
const ICON_PATHS = {
  success: "M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12Zm13.36-1.814a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z",
  error: "M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25Zm-1.72 6.97a.75.75 0 1 0-1.06 1.06L10.94 12l-1.72 1.72a.75.75 0 1 0 1.06 1.06L12 13.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L13.06 12l1.72-1.72a.75.75 0 1 0-1.06-1.06L12 10.94l-1.72-1.72Z",
};

function makeIcon(type) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(icon.namespaceURI, "path");
  path.setAttribute("d", type === "success" ? ICON_PATHS.success : ICON_PATHS.error);
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  icon.append(path);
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
  close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12"/></svg>';

  element.append(icon, copy, close);
  const record = { key, element, timer: 0, fallback: 0, leaving: false };
  toastRecords.set(key, record);
  region.prepend(element);
  close.addEventListener("click", () => dismiss(record));
  record.timer = window.setTimeout(() => dismiss(record), duration);
}
