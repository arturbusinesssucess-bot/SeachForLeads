const overlay = document.querySelector('#app-loading');
const error = document.querySelector('#app-loading-error');
const errorMessage = error.querySelector('p');
const shell = [...document.querySelectorAll('.sidebar-mobile-bar, .app-frame, #mobile-tab-bar')];
const tasks = new Map();
let activeView = location.hash.slice(1) || 'home';
let starting = true;
let shownAt = performance.now();
let previousFocus;
let showTimer;
let hideTimer;
const panels = new Map([...document.querySelectorAll('[data-view]')].map((panel) => [panel.dataset.view, panel]));
const skeletons = new Map();
const skeletonDelay = 600;
const viewLabels = { home:'Home', crm:'CRM', search:'Busca', analytics:'Analytics', plans:'Planos', referrals:'Indique e ganhe', settings:'Configurações' };
const skeletonLayouts = {
  home: '<div class="sk-line sk-title"></div><div class="sk-card sk-hero"></div><div class="sk-grid sk-grid-four">' + '<div class="sk-card"></div>'.repeat(4) + '</div><div class="sk-grid sk-grid-two"><div class="sk-card sk-tall"></div><div class="sk-card sk-tall"></div></div>',
  crm: '<div class="sk-line sk-title"></div><div class="sk-grid sk-grid-three">' + '<div class="sk-card"></div>'.repeat(3) + '</div><div class="sk-line sk-toolbar"></div><div class="sk-grid sk-grid-two">' + '<div class="sk-card sk-row"></div>'.repeat(6) + '</div>',
  search: '<div class="sk-line sk-title"></div><div class="sk-card sk-search"><div class="sk-line sk-medium"></div><div class="sk-line"></div><div class="sk-line"></div><div class="sk-line sk-button"></div></div>',
  analytics: '<div class="sk-line sk-title"></div><div class="sk-line sk-toolbar"></div><div class="sk-grid sk-grid-four">' + '<div class="sk-card"></div>'.repeat(4) + '</div><div class="sk-card sk-chart"></div><div class="sk-grid sk-grid-two"><div class="sk-card sk-tall"></div><div class="sk-card sk-tall"></div></div>',
  plans: '<div class="sk-line sk-title"></div><div class="sk-line sk-medium"></div><div class="sk-grid sk-grid-three">' + '<div class="sk-card sk-plan"></div>'.repeat(3) + '</div>',
  referrals: '<div class="sk-line sk-title"></div><div class="sk-line sk-medium"></div><div class="sk-card sk-hero"></div><div class="sk-grid sk-grid-three">' + '<div class="sk-card"></div>'.repeat(3) + '</div>',
  settings: '<div class="sk-line sk-title"></div><div class="sk-grid sk-grid-two"><div class="sk-card sk-tall"></div><div class="sk-card sk-tall"></div></div>',
};
function showSkeleton(view) {
  let skeleton = skeletons.get(view);
  if (!skeleton) {
    const panel = panels.get(view);
    if (!panel) return;
    skeleton = document.createElement('div');
    skeleton.className = 'view-skeleton';
    skeleton.setAttribute('role', 'status');
    skeleton.setAttribute('aria-label', 'Carregando ' + viewLabels[view]);
    skeleton.innerHTML = skeletonLayouts[view] || skeletonLayouts.home;
    panel.prepend(skeleton);
    skeletons.set(view, skeleton);
  }
  panels.get(view).dataset.skeletonLoading = 'true';
  panels.get(view).setAttribute('aria-busy', 'true');
}
function hideSkeletons() {
  for (const panel of panels.values()) {
    delete panel.dataset.skeletonLoading;
    panel.removeAttribute('aria-busy');
  }
}

let warningTimer;

function isBusy() {
  return [...tasks.values()].some((views) => views.has(activeView));
}

function setVisible(visible) {
  if (visible && overlay.hidden) {
    previousFocus = document.activeElement;
    shownAt = performance.now();
    overlay.hidden = false;
    overlay.focus({ preventScroll: true });
  }
  for (const element of shell) element.inert = visible;
  document.querySelector('.app-frame').setAttribute('aria-busy', String(visible));
  document.body.dataset.loading = String(visible);
  if (visible) {
    warningTimer ??= window.setTimeout(() => {
      errorMessage.textContent = 'O carregamento está demorando. Tente recarregar o app.';
      error.hidden = false;
    }, 25000);
  } else {
    overlay.hidden = true;
    window.clearTimeout(warningTimer);
    warningTimer = undefined;
    error.hidden = true;
    if (previousFocus?.isConnected && !previousFocus.closest('[hidden], [inert]')) {
      previousFocus.focus({ preventScroll: true });
    }
    previousFocus = undefined;
  }
}

function sync() {
  window.clearTimeout(showTimer);
  showTimer = undefined;
  if (starting) {
    hideSkeletons();
    window.clearTimeout(hideTimer);
    hideTimer = undefined;
    setVisible(true);
    return;
  }
  if (!overlay.hidden && !hideTimer) {
    hideTimer = window.setTimeout(() => {
      hideTimer = undefined;
      if (!starting) setVisible(false);
    }, Math.max(0, 600 - (performance.now() - shownAt)));
  }
  hideSkeletons();
  if (isBusy()) {
    const requestedView = activeView;
    showTimer = window.setTimeout(() => {
      showTimer = undefined;
      if (!starting && isBusy() && activeView === requestedView) showSkeleton(requestedView);
    }, skeletonDelay);
  }
}

export const appLoading = {
  begin(views) {
    const token = Symbol();
    tasks.set(token, new Set(Array.isArray(views) ? views : [views]));
    sync();
    return () => {
      tasks.delete(token);
      sync();
    };
  },
  setView(view) {
    activeView = view;
    sync();
  },
  finishStartup() {
    starting = false;
    sync();
  },
  failStartup() {
    if (!starting) return;
    errorMessage.textContent = 'Não foi possível abrir o app. Recarregue para tentar novamente.';
    error.hidden = false;
    setVisible(true);
  },
  restartStartup() {
    starting = true;
    setVisible(true);
    sync();
  },
};

setVisible(true);
document.querySelector('#app-loading-retry').addEventListener('click', () => location.reload());
window.addEventListener('error', (event) => {
  if (event.error || event.target instanceof HTMLScriptElement) appLoading.failStartup();
}, true);
window.addEventListener('unhandledrejection', () => appLoading.failStartup());
