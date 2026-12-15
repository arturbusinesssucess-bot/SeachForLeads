// Side menu collapse. Starts open on wide screens and remembers the person's choice.
const KEY = "sfl:sidebar-collapsed";
const toggle = document.querySelector("#shell-toggle");
const wide = window.matchMedia("(min-width: 1100px)");
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

function apply() {
  const saved = read();
  const collapsed = saved === null ? !wide.matches : saved === "true";
  document.body.classList.toggle("shell-collapsed", collapsed);
  toggle?.setAttribute("aria-expanded", String(!collapsed));
  const label = collapsed ? "Abrir menu lateral" : "Recolher menu lateral";
  toggle?.setAttribute("aria-label", label);
  toggle?.setAttribute("title", label);
}

toggle?.addEventListener("click", () => {
  const next = !document.body.classList.contains("shell-collapsed");
  try { localStorage.setItem(KEY, String(next)); } catch {}
  apply();
  if (read() === null) document.body.classList.toggle("shell-collapsed", next);
});
wide.addEventListener("change", apply);
apply();
