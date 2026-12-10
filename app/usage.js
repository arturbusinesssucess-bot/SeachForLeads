import { getPipeline } from './pipeline.js?v=mobile-sync-20261126';
import { buildUsageCards } from '../shared/usage-model.mjs';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const cardScopes = { crm: 'Total da conta', search: 'Cota mensal', pipeline: 'Total do funil', ai: 'Por análise' };
const cardViews = { crm: 'crm', search: 'search', pipeline: 'analytics', ai: 'search' };

function usageIcon(key) {
  const source = document.querySelector(`[data-view-link="${cardViews[key]}"] svg`);
  if (!source) return null;
  const icon = source.cloneNode(true);
  icon.removeAttribute('id');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  return icon;
}

function accessPresentation(signedIn, access) {
  if (!signedIn) return { label: 'Sem sessão', tone: 'pending', description: 'Entre para acompanhar os recursos da sua conta.' };
  if (access == null) return { label: 'Verificando', tone: 'pending', description: 'Estamos conferindo a disponibilidade do seu acesso.' };
  if (access.verificationFailed) return { label: 'Acesso não confirmado', tone: 'pending', description: 'Não foi possível confirmar o plano desta conta. Recarregue a página.' };
  if (!access.available) return access.planStatus === 'trial_expired'
    ? { label: 'Trial encerrado', tone: 'unavailable', description: 'Seus 14 dias do Reach terminaram. Escolha um plano para continuar.' }
    : { label: 'Indisponível', tone: 'unavailable', description: 'A busca ainda não está liberada para esta conta.' };
  if (access.planStatus === 'trialing' && access.plan === 'Reach') {
    return { label: 'Reach · teste grátis', tone: 'ready', description: 'Busca e CRM com os limites do Reach durante 14 dias.' };
  }
  return access.mode === 'live'
    ? { label: access.plan ? `Plano ${access.plan}` : 'Antecipado', tone: 'ready', description: 'Seu acesso à busca de empresas está liberado.' }
    : { label: 'Demonstração', tone: 'ready', description: 'Explore o app com os recursos do acesso de teste.' };
}

export function initializeUsage() {
  const hosts = [...document.querySelectorAll('[data-usage-panel]')];
  const appMain = document.querySelector('.app-main');
  const planNotice = element('aside', 'plan-access-notice');
  planNotice.setAttribute('role', 'status');
  const planNoticeCopy = element('p', '', '');
  const planNoticeButton = element('button', 'plan-access-notice-action app-button app-button--primary');
  planNoticeButton.type = 'button';
  const plansIconSource = document.querySelector('[data-view-link="plans"] svg');
  if (plansIconSource) {
    const plansIcon = plansIconSource.cloneNode(true);
    plansIcon.removeAttribute('id');
    plansIcon.setAttribute('class', 'app-button-icon');
    plansIcon.setAttribute('aria-hidden', 'true');
    plansIcon.setAttribute('focusable', 'false');
    planNoticeButton.append(plansIcon);
  }
  planNoticeButton.append(element('span', 'app-button-label', 'Ver planos'));
  planNoticeButton.type = 'button';
  planNoticeButton.addEventListener('click', () => document.querySelector('[data-view-link="plans"]')?.click());
  planNotice.append(planNoticeCopy, planNoticeButton);
  planNotice.hidden = true;
  appMain?.prepend(planNotice);
  let uid = null;
  let activeView = 'home';
  let planNoticeEligible = false;
  let state = {};
  const panels = hosts.map((host, index) => {
    const section = element('section', 'account-usage');
    const heading = element('header', 'account-usage-heading');
    const title = element('h2', '', 'Seu plano e uso');
    title.id = `account-usage-title-${index}`;
    section.setAttribute('aria-labelledby', title.id);
    heading.append(title, element('p', '', 'Seu acesso atual e os limites disponíveis em um só lugar.'));
    const grid = element('div', 'account-usage-grid');
    const rules = element('div', 'account-usage-rules');
    rules.append(element('h3', '', 'Entenda seus limites'));
    const list = element('ul');
    for (const [label, description] of [
      ['Leads no CRM', 'Todos os leads salvos contam, em qualquer etapa do funil.'],
      ['Busca de empresas', 'Cada empresa encontrada conta para a cota mensal do plano.'],
      ['Etapas do funil', 'Fechado e Perdido também fazem parte do total de etapas.'],
    ]) {
      const item = element('li');
      item.append(element('strong', '', label), element('p', '', description));
      list.append(item);
    }
    rules.append(list);
    section.append(heading, grid, rules);
    host.replaceChildren(section);
    return grid;
  });

  function render() {
    const cards = buildUsageCards({ ...state, signedIn: Boolean(uid) });
    const access = state.access;
    planNoticeEligible = Boolean(uid && access != null && !access.verificationFailed && !(access.available === true && access.planStatus !== 'trialing'));
    planNotice.hidden = !planNoticeEligible || activeView === 'analytics' || activeView === 'plans';
    if (planNoticeEligible) {
      if (access.planStatus === 'trial_expired') {
        planNoticeCopy.textContent = 'Seus 14 dias grátis do Reach terminaram. Assine o Reach para continuar usando Busca e IA ou escolha outro plano.';
      } else if (access.planStatus === 'trialing') {
        const end = access.accessUntil ? new Date(access.accessUntil) : null;
        const date = end && Number.isFinite(end.getTime()) ? end.toLocaleDateString('pt-BR') : 'em 14 dias';
        planNoticeCopy.textContent = `Teste grátis do Reach ativo até ${date}. Depois, escolha um plano para continuar usando Busca e IA.`;
      } else {
        planNoticeCopy.textContent = 'Sem plano ativo: Busca e IA ficam bloqueadas. Escolha Start, Reach (14 dias grátis) ou Expansion.';
      }
    }
    for (const grid of panels) {
      const content = document.createDocumentFragment();
      for (const card of cards) {
        const article = element('article', 'account-usage-card');
        article.dataset.usageCard = card.key;
        article.dataset.state = card.state;
        const label = element('h3', 'account-usage-label', card.label);
        if (card.key === 'access') {
          const access = accessPresentation(Boolean(uid), state.access);
          article.dataset.accessState = access.tone;
          const main = element('div', 'account-usage-access-main');
          const brand = element('span', 'account-usage-brand');
          const logo = element('img');
          logo.src = '/public/brand-cat-v1-192.png';
          logo.alt = '';
          logo.width = 40;
          logo.height = 40;
          brand.append(logo);
          const copy = element('div', 'account-usage-access-copy');
          const top = element('div', 'account-usage-access-top');
          top.append(label, element('span', 'account-usage-status', access.label));
          copy.append(top, element('p', 'account-usage-value', card.value), element('p', 'account-usage-access-description', access.description));
          main.append(brand, copy);
          const note = element('div', 'account-usage-access-note');
          note.append(element('span', 'account-usage-note-label', 'Assinaturas'), element('p', 'account-usage-detail', card.detail));
          article.append(main, note);
          content.append(article);
          continue;
        }
        const top = element('div', 'account-usage-card-top');
        const iconWrap = element('span', 'account-usage-icon');
        const icon = usageIcon(card.key);
        if (icon) iconWrap.append(icon);
        iconWrap.setAttribute('aria-hidden', 'true');
        top.append(iconWrap, element('span', 'account-usage-scope', cardScopes[card.key]));
        const amount = element('div', 'account-usage-amount');
        amount.append(element('p', 'account-usage-value', card.value));
        if (card.suffix) amount.append(element('p', 'account-usage-suffix', card.suffix));
        article.append(top, label, amount);
        if (card.progress) {
          const progress = element('div', 'account-usage-progress');
          progress.setAttribute('role', 'progressbar');
          progress.setAttribute('aria-label', card.label);
          progress.setAttribute('aria-valuemin', '0');
          progress.setAttribute('aria-valuemax', String(card.progress.limit));
          progress.setAttribute('aria-valuenow', String(Math.min(card.progress.used, card.progress.limit)));
          progress.setAttribute('aria-valuetext', `${card.progress.used} de ${card.progress.limit}`);
          const fill = element('span');
          fill.style.width = `${Math.min(100, 100 * card.progress.used / card.progress.limit)}%`;
          progress.append(fill);
          article.append(progress);
        }
        if (!card.progress || card.state === 'pending') {
          const footer = element('div', 'account-usage-card-footer');
          footer.append(element('p', 'account-usage-detail', card.detail));
          article.append(footer);
        }
        content.append(article);
      }
      grid.replaceChildren(content);
    }
  }

  window.addEventListener('sfl:pipeline-changed', (event) => {
    if (!uid || event.detail?.uid !== uid) return;
    state.pipelineCount = getPipeline().length;
    render();
  });
  render();
  return {
    setView(view) {
      activeView = view;
      planNotice.hidden = !planNoticeEligible || activeView === 'analytics' || activeView === 'plans';
    },
    setUser(user) {
      uid = user?.uid ?? null;
      state = {};
      render();
    },
    setAccess(access) {
      if (!uid) return;
      state.access = access;
      render();
      window.dispatchEvent(new CustomEvent('sfl:plan-access-changed', { detail: access }));
    },
    getAccess() {
      return state.access ?? null;
    },
    setCRM(leads, { confirmed = false } = {}) {
      if (!uid) return;
      const count = Array.isArray(leads) ? new Set(leads.map((lead) => lead.id).filter(Boolean)).size : null;
      state.crmCount = count === 0 && !confirmed ? null : count;
      state.crmConfirmed = confirmed;
      render();
    },
    setSearch(search) {
      if (!uid) return;
      state.search = search ? { count: search.count } : null;
      render();
    },
    setAI(ai) {
      if (!uid) return;
      state.ai = ai;
      render();
    },
  };
}

