// Sala de comando: the SearchForLeads admin. Plain DOM, no external code (strict CSP).
const $ = (selector, root = document) => root.querySelector(selector);
const content = $('#content');
const drawer = $('#drawer');
const tip = $('#tooltip');
const TZ = 'America/Sao_Paulo';

const VIEWS = {
  overview: { title: 'Hoje', group: 'Agora', description: 'O pulso do negócio e quem precisa da sua atenção.' },
  funnel: { title: 'Funil de clientes', group: 'Clientes', description: 'Do cadastro à assinatura, e quem está perto de comprar.' },
  users: { title: 'Usuários', group: 'Clientes', description: 'Todas as contas. Clique numa pessoa para ver o uso e as ações.' },
  sales: { title: 'Vendas', group: 'Dinheiro', description: 'Pagamentos e assinaturas confirmados pela Cakto.' },
  analytics: { title: 'Uso do app', group: 'Produto', description: 'Crescimento de contas e como os leads andam no CRM.' },
  feedback: { title: 'Feedback', group: 'Produto', description: 'O que os usuários mandaram pelo app.' },
  logs: { title: 'Registro de acesso', group: 'Sistema', description: 'Cada consulta feita nesta administração.' },
};
const ORDER = Object.keys(VIEWS);

let view = 'overview', controller, generation = 0, expiryTimer, ownerEmail = '';
let search = '', userFilter = 'all', currentCursor = '', previousCursors = [];
let logsSearch = '', logsOutcome = 'all', logsArea = 'all', funnelList = 'trialEnding', feedbackFilter = 'all', growthMonths = 12;

// ---------- formatting ----------
const fmt = value => new Intl.NumberFormat('pt-BR').format(Number(value) || 0);
const money = (value, cents = false) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }).format(Number(value) || 0);
const plural = (count, one, many) => `${fmt(count)} ${Number(count) === 1 ? one : many}`;
const pct = (part, total) => total ? Math.round(part / total * 100) : 0;
const isDate = value => value && Number.isFinite(Date.parse(value));
const date = value => isDate(value) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: TZ }).format(new Date(value)) : '—';
const dayOnly = value => isDate(value) ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ }).format(new Date(value)).replace(/\./g, '') : '—';
function ago(value) {
  if (!isDate(value)) return '—';
  const seconds = (Date.now() - Date.parse(value)) / 1000;
  const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
  for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(seconds) >= size) return rtf.format(-Math.round(seconds / size), unit);
  }
  return 'agora';
}
function monthName(value, long = false) {
  const [year, month] = String(value).split('-').map(Number);
  if (!year || !month) return String(value || '—');
  const text = new Date(year, month - 1, 1).toLocaleDateString('pt-BR', { month: long ? 'long' : 'short' }).replace('.', '');
  return text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1) + (long ? ` de ${year}` : '');
}
const planNames = { trial: 'Teste 14 dias', start: 'Start', reach: 'Reach', expansion: 'Expansion' };
const planLabel = item => item?.plan ? (planNames[String(item.plan).toLowerCase()] || item.plan) + (item.period === 'annual' && item.plan !== 'trial' ? ' anual' : '') : '—';
const STATES = {
  paid: ['Assinante', 'good'], trial: ['Em teste', 'info'], trial_expired: ['Teste acabou', 'warn'], canceled: ['Cancelado', 'muted'],
  refunded: ['Reembolsado', 'bad'], chargeback: ['Chargeback', 'bad'], past_due: ['Pagamento atrasado', 'warn'], other: ['Outro', 'muted'], none: ['Sem plano', 'muted'],
};
const stageNames = { new: 'Novos', qualified: 'Qualificados', contacted: 'Primeiro contato', responded: 'Em conversa', won: 'Fechados', lost: 'Perdidos' };
const stageOrder = Object.keys(stageNames);

// ---------- DOM helpers ----------
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'vars') for (const [name, v] of Object.entries(value)) node.style.setProperty(`--${name}`, String(v));
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) if (child != null && child !== false) node.append(child instanceof Node ? child : String(child));
  return node;
}
const SVG_NS = 'http://www.w3.org/2000/svg';
function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `/public/app-icons/sprite.svg?v=heroicons-1#${name}`);
  svg.append(use);
  return svg;
}
function block(title, { note = '', span = 12, action = null, className = '' } = {}) {
  return h('section', { class: `block span-${span} ${className}`.trim() },
    h('header', { class: 'block-head' }, h('div', {}, h('h2', { text: title }), note ? h('p', { text: note }) : null), action));
}
function empty(title, text = '') {
  return h('div', { class: 'empty' }, h('b', { text: title }), text ? h('span', { text }) : null);
}
function badge(text, tone = 'muted') { return h('span', { class: `badge badge--${tone}`, text }); }
function stateBadge(state) { const [label, tone] = STATES[state] || STATES.none; return badge(label, tone); }
function initials(text) {
  const parts = String(text || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}
function avatar(seed, name) {
  let hash = 0;
  for (const char of String(seed || '')) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return h('span', { class: 'av', 'aria-hidden': 'true', vars: { hue: hash % 360 }, text: initials(name || seed) });
}
function person(item) {
  return h('span', { class: 'person' }, avatar(item.email, item.name),
    h('span', { class: 'person-copy' }, h('b', { text: item.name || 'Sem nome' }), h('small', { text: item.email || '' })));
}
function copyButton(text, label = 'Copiar e-mail') {
  const button = h('button', { class: 'btn btn--sm', type: 'button', text: label });
  button.addEventListener('click', async event => {
    event.stopPropagation();
    try { await navigator.clipboard.writeText(text); button.textContent = 'Copiado ✓'; button.classList.add('is-done'); }
    catch { button.textContent = 'Não copiou'; }
    setTimeout(() => { button.textContent = label; button.classList.remove('is-done'); }, 1600);
  });
  return button;
}
function chips(options, current, onChange, label) {
  const group = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  for (const option of options) {
    const button = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(option.value === current) },
      h('span', { text: option.label }), option.count != null ? h('b', { text: fmt(option.count) }) : null);
    button.addEventListener('click', () => {
      group.querySelectorAll('.chip').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
      onChange(option.value);
    });
    group.append(button);
  }
  return group;
}

// ---------- tooltip ----------
function showTip(target, parts) {
  tip.replaceChildren(...parts); tip.hidden = false;
  const box = target.getBoundingClientRect(), width = tip.offsetWidth, height = tip.offsetHeight;
  const left = Math.min(window.innerWidth - width - 8, Math.max(8, box.left + box.width / 2 - width / 2));
  const top = box.top - height - 10 < 8 ? box.bottom + 10 : box.top - height - 10;
  tip.style.left = `${left}px`; tip.style.top = `${top}px`;
}
const hideTip = () => { tip.hidden = true; };
function withTip(node, build) {
  node.addEventListener('pointerenter', () => showTip(node, build()));
  node.addEventListener('pointerleave', hideTip);
  node.addEventListener('focus', () => showTip(node, build()));
  node.addEventListener('blur', hideTip);
}

// ---------- data pieces ----------
function niceMax(value) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value)), n = value / power;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(step => n <= step) || 10) * power;
}
function monthPoints(months = [], key) {
  return months.map(item => ({ label: monthName(item.month, true), short: monthName(item.month), value: Number(item[key]) || 0 }));
}
// Single-series column chart: thin rounded bars, recessive grid, hover/focus tooltip, last value labelled.
function columns(points, { format = fmt, emptyText = 'Sem dados ainda.', unit = '' } = {}) {
  const values = points.map(point => point.value);
  if (!values.some(Boolean)) return empty('Nada por aqui ainda', emptyText);
  const max = niceMax(Math.max(...values));
  const chart = h('div', { class: 'cols' });
  chart.append(h('div', { class: 'cols-grid', 'aria-hidden': 'true' }, [1, 0.5, 0].map(f => h('span', { 'data-v': format(max * f) }))));
  const bars = h('div', { class: 'cols-bars', role: 'list' });
  let lastFilled = -1;
  values.forEach((value, index) => { if (value) lastFilled = index; });
  points.forEach((point, index) => {
    const column = h('div', { class: 'col', role: 'listitem', tabindex: '0', 'aria-label': `${point.label}: ${format(point.value)}${unit}`, vars: { h: `${point.value / max * 100}%`, d: index } },
      h('div', { class: 'col-track' }, h('i', { class: point.value ? 'col-bar' : 'col-bar is-zero' }), index === lastFilled ? h('b', { class: 'col-val', text: format(point.value) }) : null),
      h('span', { class: 'col-label', text: point.short }));
    withTip(column, () => [h('strong', { text: `${format(point.value)}${unit}` }), h('span', { text: point.label })]);
    bars.append(column);
  });
  chart.append(bars);
  return chart;
}
function hbars(items, { format = fmt, max } = {}) {
  const top = max || Math.max(1, ...items.map(item => Number(item.value) || 0));
  return h('ul', { class: 'hbars' }, items.map((item, index) => h('li', { class: 'hbar', vars: { w: `${(Number(item.value) || 0) / top * 100}%`, d: index } },
    h('div', { class: 'hbar-row' }, h('span', { text: item.label }), h('strong', { text: item.display ?? format(item.value) })),
    h('div', { class: 'hbar-track' }, h('i')),
    item.note ? h('small', { text: item.note }) : null)));
}
function stageBars(stages = []) {
  if (!stages.length) return empty('CRM vazio', 'Ainda não há leads nas etapas do CRM.');
  const rank = key => stageOrder.includes(key) ? stageOrder.indexOf(key) : stageOrder.length;
  return hbars([...stages].sort((a, b) => rank(a.key) - rank(b.key)).map(item => ({ label: stageNames[item.key] || item.key || 'Sem etapa', value: item.count })));
}
function meter(label, part, total, { note = '', tone = 'good', format = fmt } = {}) {
  const percent = pct(part, total);
  return h('div', { class: 'meter', 'data-tone': tone, role: 'img', 'aria-label': `${label}: ${percent}%` },
    h('div', { class: 'meter-top' }, h('span', { text: label }), h('strong', { text: `${percent}%` })),
    h('div', { class: 'meter-track', vars: { w: `${Math.min(100, percent)}%` } }, h('i')),
    h('small', { text: note || `${format(part)} de ${format(total)}` }));
}
function strip(cells) {
  return h('div', { class: 'strip span-12' }, cells.map(cell => h('div', { class: 'strip-cell' },
    h('p', { class: 'strip-label', text: cell.label }),
    h('strong', { class: 'num', 'data-count': '', text: cell.value }),
    h('p', { class: 'strip-note', text: cell.note || '' }))));
}
function minis(items) {
  return h('p', { class: 'minis span-12' }, items.map(([value, label]) => h('span', {}, h('b', { text: value }), label)));
}
function table(headers, rows, { sortBy = 0, direction = -1, label = 'Tabela' } = {}) {
  const wrap = h('div', { class: 'table-wrap' });
  const tableNode = h('table', { 'aria-label': label });
  const headRow = h('tr');
  const body = h('tbody');
  const sorters = headers.map((header, index) => {
    const config = typeof header === 'string' ? { label: header } : header;
    const th = h('th', { scope: 'col', class: config.numeric ? 'is-num' : '' });
    if (config.sort === false) { th.textContent = config.label; headRow.append(th); return { th, config }; }
    const arrow = h('span', { class: 'sort-arrow', 'aria-hidden': 'true' });
    const button = h('button', { type: 'button' }, config.label, arrow);
    button.addEventListener('click', () => { if (sortBy === index) direction *= -1; else { sortBy = index; direction = -1; } draw(); });
    th.append(button); headRow.append(th);
    return { th, arrow, config };
  });
  tableNode.append(h('thead', {}, headRow), body); wrap.append(tableNode);
  function draw() {
    sorters.forEach(({ th, arrow }, index) => {
      if (!arrow) return;
      th.setAttribute('aria-sort', index === sortBy ? (direction === 1 ? 'ascending' : 'descending') : 'none');
      arrow.textContent = index === sortBy ? (direction === 1 ? '↑' : '↓') : '';
    });
    const sorted = [...rows].sort((left, right) => {
      const a = left.values?.[sortBy] ?? '', b = right.values?.[sortBy] ?? '';
      return (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { numeric: true, sensitivity: 'base' })) * direction;
    });
    body.replaceChildren(...sorted.map(row => {
      const tr = h('tr', {}, row.cells.map((cell, index) => h('td', { class: sorters[index]?.config.numeric ? 'is-num' : '' }, cell)));
      if (row.open) {
        tr.className = 'is-clickable'; tr.tabIndex = 0; tr.setAttribute('aria-label', row.openLabel || 'Abrir detalhes');
        tr.append(h('td', { class: 'row-go', 'aria-hidden': 'true' }, icon('chevron-right')));
        tr.addEventListener('click', row.open);
        tr.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); row.open(); } });
      }
      return tr;
    }));
  }
  if (rows.some(row => row.open)) headRow.append(h('th', { class: 'row-go', 'aria-hidden': 'true' }));
  draw();
  return wrap;
}
function toolbar(...children) { return h('div', { class: 'toolbar' }, children); }
function searchField({ value, placeholder, label, type = 'search', onSubmit }) {
  const input = h('input', { type, value, placeholder, 'aria-label': label, autocomplete: 'off', maxlength: '254' });
  const form = h('form', { class: 'field', role: 'search', 'aria-label': label }, icon('search'), input);
  form.addEventListener('submit', event => { event.preventDefault(); onSubmit(input.value.trim()); });
  return form;
}

// ---------- views ----------
function attention(funnel) {
  if (!funnel) return empty('Lista indisponível', 'Não deu pra carregar quem precisa de atenção. Tente atualizar.');
  const items = [
    ...(funnel.trialEnding || []).map(item => ({ item, why: item.daysLeft === 0 ? 'Teste acaba hoje' : `Teste acaba em ${item.daysLeft} dia${item.daysLeft === 1 ? '' : 's'}`, tone: 'warn', meta: `${fmt(item.used)} buscas · ${fmt(item.leads)} leads` })),
    ...(funnel.trialExpired || []).map(item => ({ item, why: 'Testou e não comprou', tone: 'bad', meta: `Acabou em ${dayOnly(item.trialEndsAt)} · ${fmt(item.used)} buscas` })),
    ...(funnel.stalled || []).map(item => ({ item, why: 'Nunca usou', tone: 'muted', meta: `Cadastrou ${ago(item.createdAt)}` })),
  ];
  const seen = new Set();
  const unique = items.filter(({ item }) => { const key = String(item.email).toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  if (!unique.length) return empty('Tudo em dia', 'Ninguém com teste acabando, teste perdido ou cadastro parado.');
  const list = h('ul', { class: 'todo' }, unique.slice(0, 6).map(({ item, why, tone, meta }) => h('li', {},
    avatar(item.email, item.name),
    h('div', { class: 'todo-main' }, h('div', { class: 'todo-line' }, h('b', { text: item.name || item.email }), badge(why, tone)), h('small', { text: `${item.email} · ${meta}` })),
    copyButton(item.email, 'Copiar'))));
  const more = unique.length > 6 ? h('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: `Ver todos os ${fmt(unique.length)} no funil →`, onclick: () => go('funnel') }) : null;
  return h('div', { class: 'todo-wrap' }, list, more);
}
function renderOverview(data, funnel) {
  const users = data.users || {}, workspace = data.workspace || {}, billing = data.billing || {};
  const customers = data.customers || funnel?.summary || {};
  const grid = h('div', { class: 'grid' });
  grid.append(strip([
    { label: 'Receita total', value: billing.available ? money(billing.revenue) : '—', note: billing.available ? plural(billing.paidOrders, 'pagamento aprovado', 'pagamentos aprovados') : 'A Cakto ainda não sincronizou' },
    { label: 'Assinantes pagos', value: fmt(customers.paid), note: `${plural(billing.activeSubscriptions, 'assinatura ativa', 'assinaturas ativas')} na Cakto` },
    { label: 'Testes ativos', value: fmt(customers.trialsActive), note: 'contas nos 14 dias grátis' },
    { label: 'Teste → pago', value: `${String(customers.conversion || 0).replace('.', ',')}%`, note: `${fmt(customers.paid)} de ${fmt(customers.startedTrial)} que testaram` },
  ]));
  const todo = block('Precisa de você', { note: 'Gente perto de comprar ou de desistir', span: 5 });
  todo.append(attention(funnel));
  const revenue = block('Receita por mês', { note: 'Pagamentos aprovados nos últimos 12 meses', span: 7 });
  revenue.append(columns(monthPoints(billing.months, 'revenue'), { format: value => money(value), emptyText: 'Quando a primeira venda cair, ela aparece aqui.' }));
  const signups = block('Novos cadastros', { note: `${plural(users.total, 'conta', 'contas')} no total${users.partial ? ' (amostra)' : ''}`, span: 7 });
  signups.append(columns(monthPoints(users.months, 'count'), { unit: ' cadastros', emptyText: 'Sem cadastros neste período.' }));
  const crm = block('CRM dos clientes', { note: `${plural(workspace.leads, 'lead', 'leads')} em ${plural(workspace.workspaces, 'conta', 'contas')}`, span: 5 });
  crm.append(meter('Leads já contatados', workspace.contacted || 0, workspace.leads || 0), stageBars(Array.isArray(workspace.stages) ? workspace.stages : []));
  grid.append(todo, revenue, signups, crm, minis([
    [fmt(customers.signupsToday), 'cadastros hoje'], [fmt(customers.signupsWeek), 'nos últimos 7 dias'],
    [fmt(users.active30), 'contas ativas em 30 dias'], [fmt(billing.webhookEvents), 'avisos recebidos da Cakto'],
  ]));
  content.append(grid);
}
function renderFunnel(data) {
  const summary = data.summary || {};
  const grid = h('div', { class: 'grid' });
  grid.append(strip([
    { label: 'Teste → pago', value: `${String(summary.conversion || 0).replace('.', ',')}%`, note: `${fmt(summary.paid)} de ${fmt(summary.startedTrial)} que testaram` },
    { label: 'Cadastros hoje', value: fmt(summary.signupsToday), note: `${fmt(summary.signupsWeek)} nos últimos 7 dias` },
    { label: 'Testes ativos', value: fmt(summary.trialsActive), note: 'contas nos 14 dias grátis' },
    { label: 'Assinantes', value: fmt(summary.paid), note: `de ${plural(summary.total, 'conta', 'contas')}` },
  ]));
  const steps = data.steps || [];
  const funnel = block('Funil de conversão', { note: data.partial ? 'Amostra das 5.000 contas mais recentes' : 'Quantas contas chegaram em cada passo' });
  if (!steps.length) funnel.append(empty('Sem dados do funil'));
  else {
    const base = Math.max(1, steps[0].count || 0);
    const list = h('ol', { class: 'fsteps' });
    steps.forEach((step, index) => {
      if (index) {
        const previous = steps[index - 1].count || 0, lost = Math.max(0, previous - step.count);
        list.append(h('li', { class: 'fdrop', 'aria-hidden': 'true' }, h('span', { text: `↓ ${pct(step.count, previous)}% seguiram${lost ? ` · ${fmt(lost)} ficaram` : ''}` })));
      }
      list.append(h('li', { class: 'fstep', vars: { w: `${step.count ? Math.max(1.5, step.count / base * 100) : 0}%`, d: index } },
        h('span', { class: 'fstep-label', text: step.label }),
        h('span', { class: 'fstep-bar' }, h('i')),
        h('span', { class: 'fstep-num' }, fmt(step.count), h('small', { text: `${pct(step.count, base)}% do total` }))));
    });
    funnel.append(list, h('p', { class: 'fine', text: 'Cada passo conta quem fez aquela ação, mesmo que tenha pulado algum passo antes.' }));
  }
  const lists = {
    trialEnding: { label: 'Teste acabando', note: 'Terminam em até 3 dias. Chame antes que acabe.', headers: ['Pessoa', 'Plano', 'Acaba', { label: 'Buscas', numeric: true }, { label: 'Leads', numeric: true }],
      cells: item => [person(item), planLabel(item), item.daysLeft === 0 ? 'hoje' : `em ${item.daysLeft} dia(s)`, fmt(item.used), fmt(item.leads)], values: item => [item.name || item.email, planLabel(item), item.daysLeft, item.used, item.leads], sort: 2, dir: 1, emptyText: 'Nenhum teste acaba nos próximos 3 dias.' },
    trialExpired: { label: 'Testou e não comprou', note: 'Teste acabou nos últimos 7 dias, sem compra.', headers: ['Pessoa', 'Acabou em', { label: 'Buscas', numeric: true }, { label: 'Leads', numeric: true }],
      cells: item => [person(item), dayOnly(item.trialEndsAt), fmt(item.used), fmt(item.leads)], values: item => [item.name || item.email, Date.parse(item.trialEndsAt || '') || 0, item.used, item.leads], sort: 1, dir: -1, emptyText: 'Ninguém perdeu o teste nos últimos 7 dias.' },
    topUsers: { label: 'Mais engajados', note: 'Quem mais busca e salva leads. Os mais perto de comprar.', headers: ['Pessoa', 'Situação', { label: 'Buscas', numeric: true }, { label: 'Leads', numeric: true }],
      cells: item => [person(item), stateBadge(item.state), fmt(item.used), fmt(item.leads)], values: item => [item.name || item.email, item.state || '', item.used, item.leads], sort: 2, dir: -1, emptyText: 'Ninguém usou o app ainda.' },
    stalled: { label: 'Cadastros parados', note: 'Criaram conta há mais de 1 dia e nunca buscaram nem salvaram leads.', headers: ['Pessoa', 'E-mail', 'Cadastro'],
      cells: item => [person(item), item.verified ? badge('Confirmado', 'good') : badge('Pendente', 'warn'), ago(item.createdAt)], values: item => [item.name || item.email, item.verified ? 1 : 0, Date.parse(item.createdAt || '') || 0], sort: 2, dir: -1, emptyText: 'Nenhum cadastro parado.' },
  };
  const people = block('Pessoas para chamar', { note: lists[funnelList].note });
  const holder = h('div');
  const drawList = key => {
    funnelList = key; const config = lists[key], items = data[key] || [];
    people.querySelector('.block-head p').textContent = config.note;
    holder.replaceChildren(items.length ? table([...config.headers, { label: '', sort: false }], items.map(item => ({ cells: [...config.cells(item), copyButton(item.email, 'Copiar')], values: [...config.values(item), ''] })), { sortBy: config.sort, direction: config.dir, label: config.label }) : empty('Ninguém aqui', config.emptyText));
  };
  people.append(chips(Object.entries(lists).map(([value, config]) => ({ value, label: config.label, count: (data[value] || []).length })), funnelList, drawList, 'Escolher lista'), holder);
  drawList(funnelList);
  grid.append(funnel, people);
  content.append(grid);
}
function renderUsers(data) {
  const items = data.items || [];
  const stateOf = user => user.state || 'none';
  const filters = [
    { value: 'all', label: 'Todos', test: () => true }, { value: 'paid', label: 'Assinantes', test: u => stateOf(u) === 'paid' },
    { value: 'trial', label: 'Em teste', test: u => stateOf(u) === 'trial' }, { value: 'trial_expired', label: 'Teste acabou', test: u => stateOf(u) === 'trial_expired' },
    { value: 'none', label: 'Sem plano', test: u => stateOf(u) === 'none' }, { value: 'pending', label: 'E-mail pendente', test: u => !u.verified && !u.disabled },
  ];
  const results = h('div');
  const draw = () => {
    const test = filters.find(filter => filter.value === userFilter)?.test || (() => true);
    const visible = items.filter(test);
    const count = h('p', { class: 'fine', 'aria-live': 'polite', text: `${fmt(visible.length)} de ${fmt(items.length)} nesta página${search ? ` · busca por "${search}"` : ''}` });
    if (!visible.length) return results.replaceChildren(count, empty(items.length ? 'Ninguém neste filtro' : 'Nenhum usuário encontrado', items.length ? 'Escolha outro filtro.' : 'Confira o e-mail exato ou limpe a busca.'));
    results.replaceChildren(count, table(
      ['Pessoa', 'Situação', 'Plano', { label: 'Buscas', numeric: true }, { label: 'Leads', numeric: true }, 'Cadastro', 'Último acesso'],
      visible.map(user => ({
        cells: [person(user), user.disabled ? badge('Desativado', 'bad') : stateBadge(stateOf(user)), planLabel(user), fmt(user.used), fmt(user.leads), dayOnly(user.createdAt), ago(user.lastSignInAt)],
        values: [user.name || user.email, stateOf(user), planLabel(user), user.used || 0, user.leads || 0, Date.parse(user.createdAt || '') || 0, Date.parse(user.lastSignInAt || '') || 0],
        open: () => openUser(user), openLabel: `Abrir detalhes de ${user.name || user.email}`,
      })), { sortBy: 5, direction: -1, label: 'Usuários' }));
  };
  const field = searchField({ value: search, type: 'email', placeholder: 'Buscar pelo e-mail exato', label: 'Buscar usuário pelo e-mail exato', onSubmit: value => { search = value; currentCursor = ''; previousCursors = []; loadView(); } });
  if (search) field.append(h('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Limpar', onclick: () => { search = ''; currentCursor = ''; previousCursors = []; loadView(); } }));
  content.append(toolbar(field, chips(filters.map(filter => ({ value: filter.value, label: filter.label, count: filter.value === 'all' ? items.length : items.filter(filter.test).length })), userFilter, value => { userFilter = value; draw(); }, 'Filtrar situação')), results);
  draw();
  const pager = h('nav', { class: 'pager', 'aria-label': 'Páginas de usuários' }, h('span', { text: `Página ${previousCursors.length + 1}` }));
  if (previousCursors.length) pager.append(h('button', { class: 'btn btn--sm', type: 'button', text: '← Anterior', onclick: () => { currentCursor = previousCursors.pop() || ''; loadView(); } }));
  if (data.nextCursor) pager.append(h('button', { class: 'btn btn--sm', type: 'button', text: 'Próxima →', onclick: () => { previousCursors.push(currentCursor); currentCursor = data.nextCursor; loadView(); } }));
  content.append(pager);
}
function renderSales(data) {
  const totals = data.totals || {}, subscriptions = data.subscriptions || {};
  const grid = h('div', { class: 'grid' });
  grid.append(strip([
    { label: 'Receita confirmada', value: money(totals.revenue, true), note: 'Soma dos pagamentos aprovados' },
    { label: 'Pagamentos', value: fmt(totals.count), note: data.partial ? 'Últimas 100 vendas' : 'Todas as vendas sincronizadas' },
    { label: 'Ticket médio', value: money(data.average, true), note: 'Receita ÷ pagamentos' },
    { label: 'Assinaturas ativas', value: fmt(subscriptions.active), note: `${fmt(subscriptions.trialing)} em teste agora` },
  ]));
  const chart = block('Receita por mês', { note: 'Pelo mês em que o pagamento foi confirmado', span: 8 });
  chart.append(columns((data.months || []).slice().sort((a, b) => String(a.month).localeCompare(String(b.month))).slice(-12).map(item => ({ label: monthName(item.month, true), short: monthName(item.month), value: Number(item.revenue) || 0 })), { format: value => money(value), emptyText: 'Quando a primeira venda cair, ela aparece aqui.' }));
  const health = block('Saúde das assinaturas', { note: 'O que pede cuidado', span: 4 });
  const churn = (subscriptions.canceled || 0) + (subscriptions.refunded || 0) + (subscriptions.chargeback || 0);
  health.append(hbars([
    { label: 'Ativas', value: subscriptions.active || 0 },
    { label: 'Em teste', value: subscriptions.trialing || 0 },
    { label: 'Pagamento atrasado', value: subscriptions.past_due || 0 },
    { label: 'Canceladas', value: subscriptions.canceled || 0 },
    { label: 'Reembolsos e chargebacks', value: (subscriptions.refunded || 0) + (subscriptions.chargeback || 0) },
  ]), h('p', { class: 'fine', text: churn ? `${plural(churn, 'assinatura saiu', 'assinaturas saíram')} até agora.` : 'Nenhuma assinatura perdida até agora.' }));
  const plans = block('Vendas por plano', { note: 'Quanto cada plano e cobrança trouxe', span: 6 });
  plans.append((data.plans || []).length ? table(['Plano', 'Cobrança', { label: 'Pagamentos', numeric: true }, { label: 'Receita', numeric: true }],
    data.plans.map(item => ({ cells: [planNames[String(item.plan).toLowerCase()] || item.plan, item.period === 'annual' ? 'Anual' : 'Mensal', fmt(item.count), money(item.revenue, true)], values: [item.plan, item.period, item.count, Number(item.revenue) || 0] })), { sortBy: 3, label: 'Vendas por plano' }) : empty('Nenhuma venda ainda'));
  const recent = block('Pagamentos recentes', { note: 'Recebidos pelo aviso automático da Cakto', span: 6 });
  recent.append((data.items || []).length ? table(['Plano', 'Valor', 'Data', 'Status'],
    data.items.map(item => ({ cells: [`${planNames[String(item.plan).toLowerCase()] || item.plan} ${item.period === 'annual' ? 'anual' : 'mensal'}`, money(item.amount, true), date(item.paidAt), item.status === 'paid' ? badge('Confirmado', 'good') : badge(item.status || '—', 'warn')], values: [item.plan, Number(item.amount) || 0, Date.parse(item.paidAt || '') || 0, item.status] })), { sortBy: 2, label: 'Pagamentos recentes' }) : empty('Nenhum pagamento recebido ainda'));
  grid.append(chart, health, plans, recent);
  content.append(grid);
}
function renderAnalytics(data) {
  const users = data.users || {}, workspace = data.workspace || {};
  const months = users.months || [];
  const grid = h('div', { class: 'grid' });
  grid.append(strip([
    { label: 'Novos cadastros', value: fmt(months.reduce((total, item) => total + (Number(item.count) || 0), 0)), note: 'nos últimos 12 meses' },
    { label: 'Ativos em 30 dias', value: fmt(users.active30), note: `${pct(users.active30, users.total)}% das contas` },
    { label: 'Leads salvos', value: fmt(workspace.leads), note: `em ${plural(workspace.workspaces || workspace.sampled, 'conta', 'contas')}` },
    { label: 'Contas desativadas', value: fmt(users.disabled), note: users.partial ? 'na amostra de até 5.000 contas' : 'na base inteira' },
  ]));
  const chartHolder = h('div');
  const drawGrowth = count => { growthMonths = count; chartHolder.replaceChildren(columns(monthPoints(months.slice(-count), 'count'), { unit: ' cadastros', emptyText: 'Sem cadastros neste período.' })); animateIn(chartHolder); };
  const growth = block('Crescimento de contas', { note: 'Novas contas por mês', span: 8, action: chips([{ value: 3, label: '3 meses' }, { value: 6, label: '6 meses' }, { value: 12, label: '12 meses' }], growthMonths, drawGrowth, 'Período do gráfico') });
  growth.append(chartHolder); drawGrowth(growthMonths);
  const quality = block('Qualidade da base', { note: plural(users.total, 'conta', 'contas'), span: 4 });
  quality.append(meter('E-mails confirmados', users.verified || 0, users.total || 0), meter('Ativas em 30 dias', users.active30 || 0, users.total || 0, { tone: 'info' }), meter('Leads já contatados', workspace.contacted || 0, workspace.leads || 0, { tone: 'info' }));
  const stages = block('Leads por etapa do CRM', { note: workspace.partial ? `Amostra de ${fmt(workspace.sampled)} contas` : 'Somando o CRM de todas as contas' });
  stages.append(stageBars(Array.isArray(workspace.stages) ? workspace.stages : []));
  grid.append(growth, quality, stages);
  content.append(grid);
}
function renderFeedback(data) {
  const items = data.items || [];
  let resolved = new Set();
  try { resolved = new Set(JSON.parse(localStorage.getItem('sfl:admin-feedback-done') || '[]').map(String)); } catch { /* start empty */ }
  const save = () => { try { localStorage.setItem('sfl:admin-feedback-done', JSON.stringify([...resolved].slice(-1000))); } catch { /* ignore */ } };
  const kinds = { bug: ['Bug', 'bad'], suggestion: ['Sugestão', 'info'], like: ['Elogio', 'good'] };
  const filters = [
    { value: 'all', label: 'Todos', test: () => true }, { value: 'open', label: 'Pendentes', test: item => !resolved.has(String(item.id)) },
    { value: 'bug', label: 'Bugs', test: item => item.kind === 'bug' }, { value: 'suggestion', label: 'Sugestões', test: item => item.kind === 'suggestion' }, { value: 'like', label: 'Elogios', test: item => item.kind === 'like' },
  ];
  const list = h('div', { class: 'fb-list' });
  const bar = h('div');
  const draw = () => {
    bar.replaceChildren(chips(filters.map(filter => ({ value: filter.value, label: filter.label, count: items.filter(filter.test).length })), feedbackFilter, value => { feedbackFilter = value; draw(); }, 'Filtrar feedback'));
    const test = filters.find(filter => filter.value === feedbackFilter)?.test || (() => true);
    const visible = items.filter(test);
    if (!visible.length) return list.replaceChildren(empty(items.length ? 'Nada neste filtro' : 'Ainda não há feedback', items.length ? 'Escolha outro filtro.' : 'O que os usuários mandarem pelo app aparece aqui.'));
    list.replaceChildren(...visible.map((item, index) => {
      const done = resolved.has(String(item.id));
      const [kindLabel, tone] = kinds[item.kind] || ['Feedback', 'muted'];
      const toggle = h('button', { class: 'btn btn--sm', type: 'button', text: done ? 'Reabrir' : 'Marcar resolvido', onclick: () => { if (done) resolved.delete(String(item.id)); else resolved.add(String(item.id)); save(); draw(); } });
      return h('article', { class: `fb${done ? ' is-done' : ''}`, vars: { i: Math.min(index, 12) } },
        h('header', { class: 'fb-head' }, badge(kindLabel, tone), done ? badge('Resolvido', 'good') : null, h('time', { text: ago(item.createdAt), title: date(item.createdAt) })),
        h('p', { class: 'fb-msg', text: item.message || 'Marcou que gostou do app.' }),
        h('footer', { class: 'fb-foot' }, h('span', { text: item.userName || 'Usuário do app' }), toggle));
    }));
  };
  content.append(toolbar(bar, h('p', { class: 'fine', text: '"Resolvido" fica salvo só neste navegador.' })), list);
  draw();
}
function renderLogs(data) {
  const items = data.items || [];
  const areaName = key => VIEWS[key]?.title || (key === 'users' ? 'Usuários' : 'Consulta');
  const actionName = action => {
    const [, area, verb] = String(action || '').split('.');
    if (area === 'users' && verb === 'delete') return 'Apagou uma conta';
    if (area === 'user') return 'Abriu detalhes de conta';
    return areaName(area);
  };
  const results = h('div');
  const draw = () => {
    const query = logsSearch.toLocaleLowerCase('pt-BR');
    const visible = items.filter(item => {
      const area = String(item.action || '').split('.')[1] || '';
      return (!query || `${item.action || ''} ${item.actor || ''} ${actionName(item.action)}`.toLocaleLowerCase('pt-BR').includes(query))
        && (logsOutcome === 'all' || item.outcome === logsOutcome) && (logsArea === 'all' || area === logsArea);
    });
    const count = h('p', { class: 'fine', 'aria-live': 'polite', text: `${fmt(visible.length)} de ${fmt(items.length)} eventos · últimos ${fmt(data.limit || 100)} registros` });
    if (!visible.length) return results.replaceChildren(count, empty(items.length ? 'Nenhum evento com esses filtros' : 'Nenhum registro ainda', items.length ? 'Mude os filtros.' : 'As consultas ao painel aparecem aqui.'));
    results.replaceChildren(count, table(['Quando', 'O que', 'Quem', 'Resultado'], visible.map(item => ({
      cells: [h('span', { title: date(item.createdAt), text: ago(item.createdAt) }), actionName(item.action), h('code', { class: 'code', text: item.actor || '—' }), item.outcome === 'success' ? badge('Autorizado', 'good') : badge('Falhou', 'bad')],
      values: [Date.parse(item.createdAt || '') || 0, actionName(item.action), item.actor || '', item.outcome || ''],
    })), { sortBy: 0, label: 'Registro de acesso' }));
  };
  const area = h('select', { class: 'select', 'aria-label': 'Filtrar área' }, [['all', 'Todas as áreas'], ...ORDER.map(key => [key, VIEWS[key].title])].map(([value, label]) => h('option', { value, text: label })));
  area.value = logsArea; area.addEventListener('change', () => { logsArea = area.value; draw(); });
  content.append(toolbar(
    searchField({ value: logsSearch, placeholder: 'Buscar ação ou identificador', label: 'Buscar no registro', onSubmit: value => { logsSearch = value; draw(); } }),
    h('div', { class: 'toolbar-group' }, chips([{ value: 'all', label: 'Tudo' }, { value: 'success', label: 'Autorizados' }, { value: 'failure', label: 'Falhas' }], logsOutcome, value => { logsOutcome = value; draw(); }, 'Filtrar resultado'), area)),
    results, h('p', { class: 'fine', text: 'Aqui ficam as leituras autorizadas. Tentativas negadas ficam nos logs da Vercel.' }));
  draw();
}

// ---------- user drawer ----------
const deleteMessages = {
  CONFIRMATION_MISMATCH: 'O e-mail digitado não é igual ao da conta.',
  CANNOT_DELETE_OWNER: 'A conta do dono não pode ser apagada por aqui.',
  USER_NOT_FOUND: 'Essa conta não existe mais.',
  EMAIL_NOT_VERIFIED: 'A pessoa tem assinatura mas não confirmou o e-mail. Cancele a assinatura na Cakto antes.',
  SUBSCRIPTION_CANCEL_FAILED: 'Não consegui cancelar a assinatura na Cakto. Nada foi apagado. Tente de novo ou cancele pela Cakto.',
  DELETE_ACCOUNT_NOT_CONFIGURED: 'Falta configuração do Neon na Vercel para apagar contas.',
  ACCOUNT_DATA_DELETE_FAILED: 'Falhou ao apagar os dados. Tente de novo.',
  AUTH_ACCOUNT_DELETE_FAILED: 'Os dados foram apagados, mas o login não. Tente de novo para terminar.',
};
function facts(pairs) {
  return h('dl', { class: 'facts' }, pairs.map(([label, value]) => h('div', {}, h('dt', { text: label }), h('dd', {}, value))));
}
function openUser(user) {
  hideTip();
  $('#drawer-title').textContent = 'Conta';
  const more = h('div', { class: 'drawer-more' }, h('div', { class: 'sk', style: 'height:160px' }), h('div', { class: 'sk', style: 'height:120px' }));
  $('#drawer-body').replaceChildren(
    h('div', { class: 'who' }, avatar(user.email, user.name), h('div', {}, h('b', { text: user.name || 'Sem nome' }), h('small', { text: user.email })), copyButton(user.email)),
    h('div', { class: 'who-tags' }, user.disabled ? badge('Desativado', 'bad') : stateBadge(user.state || 'none'), user.verified ? badge('E-mail confirmado', 'good') : badge('E-mail pendente', 'warn')),
    facts([['Plano', planLabel(user)], ['Teste acaba', dayOnly(user.trialEndsAt)], ['Acesso até', dayOnly(user.accessUntil)], ['Cadastro', dayOnly(user.createdAt)], ['Último acesso', ago(user.lastSignInAt)], ['Leads salvos', fmt(user.leads)]]),
    more);
  if (!drawer.open) drawer.showModal();
  loadUserDetail(more, user);
}
async function loadUserDetail(holder, user) {
  let detail;
  try {
    const response = await fetch(`/api/admin?${new URLSearchParams({ view: 'user', uid: user.uid })}`, { credentials: 'same-origin', cache: 'no-store' });
    if (response.status === 401 && renewViaApp()) return;
    if (!response.ok) throw new Error('fail');
    detail = (await response.json()).data;
  } catch { holder.replaceChildren(empty('Não carregou o uso', 'Feche e abra de novo, ou atualize a página.')); return; }
  if (!holder.isConnected) return;
  const used = detail.usage?.companiesThisMonth || 0, limit = detail.limits?.companies || 0, crm = detail.crm || {};
  const usage = h('section', { class: 'drawer-section' }, h('h3', { text: `Uso em ${monthName(detail.usage?.period, true)}` }));
  usage.append(limit ? meter('Empresas buscadas', used, limit, { tone: used / limit >= 0.9 ? 'warn' : 'info', note: `${fmt(used)} de ${fmt(limit)} do plano` }) : h('p', { class: 'fine', text: `${fmt(used)} empresas buscadas este mês (sem limite de plano).` }));
  if (detail.limits?.crm) usage.append(meter('Leads no CRM', crm.leads || 0, detail.limits.crm, { tone: (crm.leads || 0) / detail.limits.crm >= 0.9 ? 'warn' : 'info', note: `${fmt(crm.leads)} de ${fmt(detail.limits.crm)} do plano` }));
  usage.append(facts([['Empresas no total', fmt(detail.usage?.totalCompanies)], ['Leads contatados', fmt(crm.contacted)], ['Leads com WhatsApp', fmt(crm.withWhatsapp)], ['Feedbacks enviados', fmt(detail.feedback)], ['Último uso do CRM', ago(crm.updatedAt)], ['Último acesso', ago(detail.user?.lastSignInAt)]]));
  holder.replaceChildren(usage);
  if ((detail.usage?.months || []).some(item => item.count)) holder.append(h('section', { class: 'drawer-section' }, h('h3', { text: 'Buscas por mês' }), columns(monthPoints(detail.usage.months, 'count'), { unit: ' empresas' })));
  if ((crm.stages || []).length) holder.append(h('section', { class: 'drawer-section' }, h('h3', { text: 'CRM por etapa' }), stageBars(crm.stages)));
  if (String(user.email).toLowerCase() !== ownerEmail.toLowerCase()) holder.append(dangerZone(user));
  animateIn(holder);
}
function dangerZone(user) {
  const input = h('input', { type: 'email', placeholder: user.email, autocomplete: 'off', 'aria-label': `Digite ${user.email} para confirmar` });
  const button = h('button', { class: 'btn btn--danger', type: 'submit', disabled: true, text: 'Apagar conta' });
  const status = h('p', { class: 'fine', role: 'status' });
  const matches = () => input.value.trim().toLowerCase() === String(user.email).toLowerCase();
  let armed = false, disarm;
  input.addEventListener('input', () => { button.disabled = !matches(); armed = false; button.textContent = 'Apagar conta'; status.textContent = ''; });
  const form = h('form', { class: 'danger-form' }, input, button);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!matches()) { status.textContent = deleteMessages.CONFIRMATION_MISMATCH; return; }
    if (!armed) {
      armed = true; button.textContent = 'Clique de novo para apagar'; button.classList.add('is-armed');
      clearTimeout(disarm); disarm = setTimeout(() => { armed = false; button.textContent = 'Apagar conta'; button.classList.remove('is-armed'); }, 5000);
      return;
    }
    clearTimeout(disarm); button.disabled = true; input.disabled = true; status.textContent = 'Apagando…';
    try {
      const response = await fetch('/api/admin', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete-user', uid: user.uid, confirmEmail: input.value.trim() }) });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401 && renewViaApp()) return;
      if (!response.ok) { status.textContent = deleteMessages[result.error] || 'Não foi possível apagar. Tente de novo.'; input.disabled = false; button.disabled = !matches(); armed = false; button.textContent = 'Apagar conta'; button.classList.remove('is-armed'); return; }
      status.textContent = 'Conta apagada.';
      setTimeout(() => { drawer.close(); loadView(); }, 900);
    } catch { status.textContent = 'Sem conexão. Tente de novo.'; input.disabled = false; button.disabled = false; }
  });
  return h('section', { class: 'danger' },
    h('h3', { text: 'Apagar conta' }),
    h('p', { text: 'Cancela a assinatura na Cakto e apaga o CRM, o uso e o login. Não dá pra desfazer, e esse e-mail não ganha outro teste grátis.' }),
    h('label', { class: 'fine', text: 'Digite o e-mail da conta para liberar o botão:' }), form, status);
}
drawer.addEventListener('click', event => { if (event.target === drawer || event.target.closest('[data-close]')) drawer.close(); });

// ---------- loading, motion ----------
function showLoading() {
  const sk = (height, span = 12) => h('div', { class: `sk span-${span}`, style: `height:${height}px` });
  const layouts = {
    overview: [sk(132), sk(320, 5), sk(320, 7), sk(300, 7), sk(300, 5)], funnel: [sk(132), sk(280), sk(260)], sales: [sk(132), sk(300, 8), sk(300, 4), sk(220, 6), sk(220, 6)],
    analytics: [sk(132), sk(320, 8), sk(320, 4), sk(220)], users: [sk(48), sk(420)], logs: [sk(48), sk(420)], feedback: [sk(48), sk(180, 4), sk(180, 4), sk(180, 4)],
  };
  content.replaceChildren(h('div', { class: 'grid' }, layouts[view] || [sk(320)]));
}
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function countUp(node) {
  const text = node.textContent || '';
  const match = text.match(/\d[\d.]*(?:,\d+)?/);
  if (!match) return;
  const raw = match[0], decimals = raw.includes(',') ? raw.split(',')[1].length : 0;
  const target = Number(raw.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(target) || target === 0) return;
  const format = value => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
  const start = performance.now(), duration = 850;
  const step = now => {
    if (!node.isConnected) return;
    const t = Math.min(1, (now - start) / duration), eased = 1 - Math.pow(1 - t, 3);
    node.textContent = t < 1 ? text.replace(raw, format(target * eased)) : text;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function animateIn(root = content) {
  if (reduceMotion()) return;
  root.querySelectorAll('.block, .strip, .minis, .toolbar, .table-wrap, .fb').forEach((node, index) => { node.classList.add('reveal'); node.style.setProperty('--i', String(Math.min(index, 10))); });
  root.querySelectorAll('[data-count]').forEach(countUp);
}

// ---------- navigation and loading ----------
function placePill() {
  const pill = $('.rail-pill'), active = $('.rail-nav [aria-current="page"]');
  if (!pill || !active) return;
  pill.style.width = `${active.offsetWidth}px`; pill.style.height = `${active.offsetHeight}px`;
  pill.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
  pill.classList.add('is-ready');
}
function markNav() {
  document.querySelectorAll('[data-view]').forEach(button => { if (button.dataset.view === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
  placePill();
  $('.rail-nav [aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
function go(next) {
  if (!VIEWS[next]) return;
  view = next; search = ''; userFilter = 'all'; currentCursor = ''; previousCursors = []; logsSearch = ''; logsOutcome = 'all'; logsArea = 'all'; feedbackFilter = 'all';
  window.scrollTo({ top: 0 });
  loadView({ focusHeading: true });
}
function clear() {
  controller?.abort(); generation++; clearTimeout(expiryTimer); hideTip();
  if (drawer.open) drawer.close();
  content.replaceChildren(); $('#owner-email').textContent = ''; $('#updated-at').textContent = ''; $('#dashboard').hidden = true;
}
function gate(message) {
  clear(); $('#gate').hidden = false; $('#gate-message').textContent = message; $('#gate-sign-out').hidden = false; $('#gate-title').focus();
}
// On an expired session, go through the app once to renew it; never loop.
function renewViaApp() {
  try {
    const last = Number(sessionStorage.getItem('sfl:admin-renew') || 0);
    if (Date.now() - last < 60000) return false;
    sessionStorage.setItem('sfl:admin-renew', String(Date.now()));
  } catch { return false; }
  window.location.replace('/app/?openAdmin=1');
  return true;
}
async function getView(name, params, signal) {
  const response = await fetch(`/api/admin?${new URLSearchParams({ view: name, ...params })}`, { credentials: 'same-origin', cache: 'no-store', signal });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    throw Object.assign(new Error('request failed'), { status: response.status, code: failure.error });
  }
  return response.json();
}
const renderers = { overview: renderOverview, funnel: renderFunnel, users: renderUsers, sales: renderSales, analytics: renderAnalytics, feedback: renderFeedback, logs: renderLogs };
async function loadView({ focusHeading = false } = {}) {
  controller?.abort(); controller = new AbortController(); const id = ++generation, signal = controller.signal;
  const meta = VIEWS[view];
  document.title = `${meta.title} · Admin SearchForLeads`;
  $('#crumb').textContent = meta.group; $('#page-title').textContent = meta.title; $('#page-description').textContent = meta.description;
  $('#page-status').textContent = 'Consultando dados…'; $('#refresh').disabled = true; $('#refresh').setAttribute('aria-busy', 'true'); content.setAttribute('aria-busy', 'true');
  hideTip(); showLoading();
  $('#gate').hidden = true; $('#dashboard').hidden = false; markNav();
  try {
    const params = view === 'users' ? { ...(search && { q: search }), ...(currentCursor && { cursor: currentCursor }) } : {};
    const [result, extra] = await Promise.all([
      getView(view, params, signal),
      view === 'overview' ? getView('funnel', {}, signal).catch(error => { if (error.name === 'AbortError') throw error; return null; }) : null,
    ]);
    if (id !== generation) return;
    ownerEmail = result.actor?.email || ''; $('#owner-email').textContent = ownerEmail;
    content.replaceChildren();
    renderers[view](result.data || {}, extra?.data);
    animateIn();
    if (focusHeading) $('#page-title').focus({ preventScroll: true });
    $('#page-status').textContent = `${meta.title} carregado.`;
    $('#updated-at').textContent = `Atualizado ${new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: TZ }).format(new Date(result.generatedAt || Date.now()))}`;
    clearTimeout(expiryTimer);
    expiryTimer = setTimeout(() => { if (!renewViaApp()) gate('Sua sessão de administração expirou. Abra o admin de novo pelo app.'); }, 14 * 60 * 1000);
  } catch (error) {
    if (error.name === 'AbortError' || id !== generation) return;
    if (error.status) {
      if (error.status === 401 && renewViaApp()) return;
      const messages = { 401: 'Sua sessão de administração expirou. Abra o admin de novo pelo app.', 403: 'Esta conta não tem acesso à administração.', 503: error.code === 'ADMIN_NOT_CONFIGURED' ? 'A administração ainda precisa da configuração do Neon no servidor. O acesso continua bloqueado.' : 'A administração está fora do ar por um instante. Tente de novo.' };
      if (messages[error.status]) return gate(messages[error.status]);
    }
    if ($('#dashboard').hidden) return gate('Não foi possível verificar o acesso. Tente de novo.');
    content.replaceChildren(h('div', { class: 'grid' }, h('div', { class: 'span-12' }, empty('Não deu pra carregar', 'Confira a conexão e tente de novo.'), h('button', { class: 'btn', type: 'button', text: 'Tentar de novo', onclick: () => loadView() }))));
    $('#page-status').textContent = 'Falha na consulta.';
  } finally {
    if (id === generation) { content.setAttribute('aria-busy', 'false'); $('#refresh').disabled = false; $('#refresh').removeAttribute('aria-busy'); }
  }
}
async function exit() {
  try { await fetch('/api/admin-session', { method: 'DELETE', credentials: 'same-origin' }); } catch { /* still leave */ }
  window.location.replace('/app/#settings');
}

$('#sign-out').addEventListener('click', exit);
$('#gate-sign-out').addEventListener('click', exit);
$('#refresh').addEventListener('click', () => loadView());
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => go(button.dataset.view)));
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || drawer.open || $('#dashboard').hidden) return;
  if (event.target.closest?.('input, select, textarea, [contenteditable]')) return;
  const index = Number(event.key) - 1;
  if (index >= 0 && index < ORDER.length) { event.preventDefault(); go(ORDER[index]); }
  else if (event.key === 'r' || event.key === 'R') { event.preventDefault(); loadView(); }
});
window.addEventListener('resize', placePill);
window.addEventListener('scroll', hideTip, { passive: true });
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', event => { if (event.persisted) loadView(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); else loadView(); });
$('#gate-message').textContent = 'Verificando a sessão segura…';
loadView();
