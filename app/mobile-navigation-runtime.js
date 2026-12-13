import { animatePresence } from "./presence.js?v=app-presence-20261213";

const MAIN_TABS = ["home", "crm", "search", "analytics"];

function iconFor(source) {
  const icon = source?.querySelector("svg");
  if (!icon) return null;
  const clone = icon.cloneNode(true);
  clone.removeAttribute("class");
  clone.setAttribute("aria-hidden", "true");
  return clone;
}

function makeIconSlot(icon) {
  const slot = document.createElement("span");
  slot.className = "mobile-glass-icon";
  if (icon) slot.append(icon);
  return slot;
}

export function mountMobileNavigation({ host, sidebar, settingsLink, onNavigate, signOut }) {
  if (!host || !sidebar) return { setView() {}, destroy() {} };

  const pages = [...sidebar.querySelectorAll("[data-view-link]"), ...(settingsLink ? [settingsLink] : [])]
    .map(source => ({
      id: source.dataset.viewLink,
      label: source.getAttribute("aria-label") || source.textContent.trim(),
      icon: iconFor(source),
    }))
    .filter(item => item.id && item.label && item.icon);
  const mainPages = pages.filter(page => MAIN_TABS.includes(page.id));
  const morePages = pages.filter(page => !MAIN_TABS.includes(page.id));
  if (mainPages.length !== MAIN_TABS.length) return { setView() {}, destroy() {} };

  const nav = document.createElement("nav");
  nav.className = "liquid-glass-tab-bar";
  nav.setAttribute("aria-label", "Navegação móvel");
  nav.style.setProperty("--tab-count", String(MAIN_TABS.length + 1));
  nav.style.setProperty("--mobile-active-index", "0");

  const track = document.createElement("div");
  track.className = "liquid-glass-track";
  track.setAttribute("aria-hidden", "true");
  nav.append(track);

  const morePanel = document.createElement("div");
  morePanel.className = "mobile-more-panel";
  morePanel.id = "mobile-more-panel";
  morePanel.setAttribute("aria-label", "Outras seções");
  morePanel.hidden = true;
  const error = document.createElement("p");
  error.className = "mobile-more-error";
  error.setAttribute("role", "alert");

  for (const page of morePages) {
    const link = document.createElement("a");
    link.className = "mobile-more-link";
    link.href = `#${page.id}`;
    link.dataset.mobilePage = page.id;
    link.append(makeIconSlot(page.icon.cloneNode(true)));
    const label = document.createElement("span");
    label.textContent = page.label;
    link.append(label);
    link.addEventListener("click", event => {
      event.preventDefault();
      setOpen(false);
      onNavigate(page.id);
    });
    morePanel.append(link);
  }

  const signOutButton = document.createElement("button");
  signOutButton.className = "mobile-more-link";
  signOutButton.type = "button";
  signOutButton.append(makeIconSlot());
  const signOutLabel = document.createElement("span");
  signOutLabel.textContent = "Sair da conta";
  signOutButton.append(signOutLabel);
  signOutButton.addEventListener("click", async () => {
    signOutButton.disabled = true;
    signOutLabel.textContent = "Saindo…";
    error.textContent = "";
    try {
      await signOut();
    } catch {
      signOutButton.disabled = false;
      signOutLabel.textContent = "Sair da conta";
      error.textContent = "Não foi possível sair. Tente novamente.";
    }
  });
  morePanel.append(signOutButton, error);

  const tabs = document.createElement("div");
  tabs.className = "mobile-glass-tabs";
  const allTabs = [...mainPages, { id: "more", label: "Mais", icon: null }];
  const buttons = new Map();

  function setOpen(open) {
    buttons.get("more")?.setAttribute("aria-expanded", String(open));
    void animatePresence(morePanel, open, "popover");
    error.textContent = "";
  }

  for (const page of allTabs) {
    const button = document.createElement("button");
    button.className = "mobile-glass-tab";
    button.type = "button";
    button.dataset.mobileTab = page.id;
    button.setAttribute("aria-label", page.label);
    if (page.id === "more") {
      button.setAttribute("aria-controls", morePanel.id);
      button.setAttribute("aria-expanded", "false");
      const moreIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      moreIcon.setAttribute("viewBox", "0 0 24 24");
      moreIcon.setAttribute("aria-hidden", "true");
      for (const x of [5, 12, 19]) {
        const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        dot.setAttribute("cx", String(x));
        dot.setAttribute("cy", "12");
        dot.setAttribute("r", "1.8");
        dot.setAttribute("fill", "currentColor");
        moreIcon.append(dot);
      }
      button.append(makeIconSlot(moreIcon));
    } else {
      button.append(makeIconSlot(page.icon.cloneNode(true)));
    }
    const label = document.createElement("span");
    label.className = "liquid-glass-label";
    label.textContent = page.label;
    button.append(label);
    button.addEventListener("click", () => {
      if (page.id === "more") setOpen(button.getAttribute("aria-expanded") !== "true");
      else {
        setOpen(false);
        onNavigate(page.id);
      }
    });
    buttons.set(page.id, button);
    tabs.append(button);
  }

  function setView(view) {
    const active = MAIN_TABS.includes(view) ? view : "more";
    const index = allTabs.findIndex(page => page.id === active);
    nav.style.setProperty("--mobile-active-index", String(Math.max(index, 0)));
    for (const [id, button] of buttons) {
      if (id === active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    for (const link of morePanel.querySelectorAll("[data-mobile-page]")) {
      if (link.dataset.mobilePage === view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    setOpen(false);
  }

  const outsideClick = event => {
    if (!nav.contains(event.target)) setOpen(false);
  };
  const keydown = event => {
    if (event.key === "Escape" && buttons.get("more")?.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      buttons.get("more")?.focus({ preventScroll: true });
    }
  };
  document.addEventListener("pointerdown", outsideClick);
  document.addEventListener("keydown", keydown);
  nav.append(morePanel, tabs);
  host.replaceChildren(nav);

  return {
    setView,
    destroy() {
      document.removeEventListener("pointerdown", outsideClick);
      document.removeEventListener("keydown", keydown);
      host.replaceChildren();
    },
  };
}
