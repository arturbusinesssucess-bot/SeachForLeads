import { setAvatarGradient } from "/public/user-avatar.v1.js?v=avatar-gradients-20261207";
const $ = selector => document.querySelector(selector);
const content = $('#content');
const labels = { overview: ['Dashboard', 'Uma visão do produto, com dados reais e status das integrações.'], users: ['Usuários', 'Contas cadastradas e últimos acessos ao SearchForLeads.'], sales: ['Vendas mensais', 'Acompanhe pagamentos confirmados quando a integração estiver conectada.'], analytics: ['Analytics', 'Cadastros dos últimos 12 meses e distribuição dos leads por etapa no CRM.'], logs: ['Logs de acesso', 'Histórico das consultas realizadas nesta administração.'] , feedback: ['Feedback dos usuários', 'Opiniões e relatos enviados nas Configurações do app.']};
let view = 'overview', controller, generation = 0, expiryTimer, nextCursor = null, currentCursor = '', previousCursors = [], search = '', userStatusFilter = 'all', logsSearch = '', logsOutcomeFilter = 'all', logsAreaFilter = 'all';
const fmt = value => new Intl.NumberFormat('pt-BR').format(value);
const date = value => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value)) : '—';
function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
function clear() { controller?.abort(); generation++; clearTimeout(expiryTimer); content.replaceChildren(); $('#owner-email').textContent = ''; $('#updated-at').textContent = ''; $('#dashboard').hidden = true; }
function gate(message) { const returnFocus = !$('#dashboard').hidden && $('#dashboard').contains(document.activeElement); clear(); $('#gate').hidden = false; $('#gate-message').textContent = message; $('#gate-sign-out').hidden = false; if (returnFocus) $('#gate-title').focus(); }
function metric(label, value, note) { const node = el('article', 'metric'); node.append(el('p', 'metric-label', label), el('strong', 'metric-value', value), el('p', 'metric-note', note)); return node; }
function panel(title, description) { const node = el('section', 'panel'); node.append(el('h2', '', title)); if (description) node.append(el('p', '', description)); return node; }
function row(parent, label, value) { const node = el('div', 'detail-row'); node.append(el('span', '', label), el('strong', '', value)); parent.append(node); }
function empty(title, message) { const node = panel(title, message); node.classList.add('empty'); return node; }
const SVG_NS = 'http://www.w3.org/2000/svg';
function svgElement(tag, attributes = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}
function financeGradient(name) {
  const colors = {
    blue: ['#b9a6ff', '#2e43ff', '#6d7dff', '#05082a'],
    graph: ['#9a9aa8', '#3a3a44', '#55555f', '#060608'],
    pink: ['#ffb3d6', '#ff2a85', '#ff6aa8', '#3a031c'],
    copper: ['#f6bf96', '#c2683a', '#dc8a5c', '#1d0b05'],
    green: ['#a6e8c8', '#36956f', '#58b58c', '#061d15'],
    lime: ['#f4ffb8', '#a3c400', '#c9e03a', '#121700'],
  }[name];
  return `<div class="g" style="background:linear-gradient(180deg,${colors[0]} 0%,${colors[1]} 36%,${colors[1]} 74%,${colors[2]} 100%)"></div><div class="core" style="background:${colors[3]}"></div>`;
}
function financeInside(card, contentHtml) {
  card.insertAdjacentHTML('beforeend', `<div class="in-c">${contentHtml}</div><div class="rim"></div>`);
}
function financeMonth(value) {
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
}
function financeLineChart(months, className, stroke = '#fff') {
  const gradientId = `finance-wave-${className}`;
  const svg = svgElement('svg', { class: className, viewBox: '0 0 800 220', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Cadastros mensais' });
  const title = svgElement('title'); title.textContent = 'Novos cadastros por mês'; svg.append(title);
  if (!months.length || !months.some(item => item.count > 0)) {
    const label = svgElement('text', { x: 400, y: 112, 'text-anchor': 'middle', fill: 'rgba(255,255,255,.62)', 'font-size': 13 });
    label.textContent = 'Sem cadastros neste período'; svg.append(label); return svg;
  }
  const left = 16, right = 784, top = 28, bottom = 172;
  const max = Math.max(1, ...months.map(item => item.count));
  const points = months.map((item, index) => ({
    x: left + (months.length < 2 ? (right - left) / 2 : index / (months.length - 1) * (right - left)),
    y: bottom - item.count / max * (bottom - top), item,
  }));
  for (const fraction of [.25, .5, .75]) {
    const y = bottom - (bottom - top) * fraction;
    svg.append(svgElement('line', { x1: left, x2: right, y1: y, y2: y, stroke: 'rgba(255,255,255,.14)', 'stroke-width': 1 }));
  }
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ');
  svg.append(svgElement('path', { d: `${line} L${right},${bottom} L${left},${bottom} Z`, fill: `url(#${gradientId})` }));
  svg.append(svgElement('path', { d: line, fill: 'none', stroke, 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  points.forEach((point, index) => {
    if (index % Math.max(1, Math.ceil(points.length / 6)) === 0 || index === points.length - 1) {
      svg.append(svgElement('circle', { cx: point.x, cy: point.y, r: 3.5, fill: '#fff', stroke: 'rgba(0,0,0,.3)', 'stroke-width': 2 }));
      const label = svgElement('text', { x: point.x, y: 205, 'text-anchor': 'middle', fill: 'rgba(255,255,255,.68)', 'font-size': 11, 'font-family': 'Geist Mono,monospace' });
      label.textContent = financeMonth(point.item.month); svg.append(label);
    }
  });
  const defs = svgElement('defs');
  const gradient = svgElement('linearGradient', { id: gradientId, x1: '0', x2: '0', y1: '0', y2: '1' });
  gradient.append(svgElement('stop', { offset: '0', 'stop-color': stroke, 'stop-opacity': '.34' }), svgElement('stop', { offset: '1', 'stop-color': stroke, 'stop-opacity': '0' }));
  defs.append(gradient); svg.prepend(defs);
  return svg;
}
function renderDashboard(data) {
  const grid = el('div', 'admin-web3-grid');
  const currency = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(Number(value) || 0);
  const users = data.users || {}, workspace = data.workspace || {}, billing = data.billing || {};
  const stages = Array.isArray(workspace.stages) ? workspace.stages : [];
  const verifiedPercent = users.total ? Math.round(users.verified / users.total * 100) : 0;
  const contactPercent = workspace.leads ? Math.round(workspace.contacted / workspace.leads * 100) : 0;
  const maxStage = Math.max(...stages.map(item => Number(item.count) || 0), 1);
  const tile = (title, className, note = '') => {
    const node = el('section', `admin-web3-tile ${className}`);
    const header = el('header', 'admin-web3-tile-head');
    header.append(el('h2', '', title));
    if (note) header.append(el('span', 'admin-web3-note', note));
    node.append(header);
    return node;
  };
  const stat = (parent, label, value, note = '') => {
    const node = el('div', 'admin-web3-stat');
    node.append(el('span', '', label), el('strong', '', value));
    if (note) node.append(el('small', '', note));
    parent.append(node);
    return node;
  };
  const progress = (parent, label, value, percent, accent = false) => {
    const wrap = el('div', `admin-web3-progress${accent ? ' is-accent' : ''}`);
    const labelRow = el('div', 'admin-web3-progress-label');
    labelRow.append(el('span', '', label), el('strong', '', `${value} · ${percent}%`));
    const track = el('div', 'admin-web3-track');
    track.setAttribute('role', 'progressbar'); track.setAttribute('aria-label', label);
    track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100'); track.setAttribute('aria-valuenow', String(percent));
    const fill = el('span', 'admin-web3-fill'); fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    track.append(fill); wrap.append(labelRow, track); parent.append(wrap);
  };
  const topbar = el('div', 'admin-web3-topbar');
  const brand = el('span', 'admin-web3-pill'); brand.append(el('i', '', ''), 'SearchForLeads');
  const owner = $('#owner-email').textContent || 'Admin';
  topbar.append(brand, el('span', 'admin-web3-account', owner));

  const hero = tile('Resumo da plataforma', 'admin-web3-hero', users.partial ? 'Amostra' : 'Visão geral');
  const heroTop = el('div', 'admin-web3-hero-top');
  const heroMain = el('div', 'admin-web3-hero-main');
  heroMain.append(el('span', 'admin-web3-overline', 'Contas cadastradas'), el('strong', 'admin-web3-value', fmt(users.total || 0)));
  heroMain.append(el('span', 'admin-web3-subline', users.partial ? `Amostra de ${fmt(users.sampled || users.total || 0)} contas` : 'Base completa do Neon Auth'));
  const activeBadge = el('span', 'admin-web3-live'); activeBadge.append(el('i', '', ''), `${fmt(users.active30 || 0)} ativos · 30 dias`);
  heroTop.append(heroMain, activeBadge);
  hero.append(heroTop);
  const months = Array.isArray(users.months) ? users.months : [];
  const maxUsers = Math.max(...months.map(item => Number(item.count) || 0), 1);
  const bars = el('div', 'admin-web3-month-bars');
  bars.setAttribute('role', 'img'); bars.setAttribute('aria-label', 'Novas contas por mês nos últimos 12 meses');
  months.forEach((item, index) => {
    const bar = el('span', 'admin-web3-month-bar');
    bar.style.setProperty('--bar-height', `${Math.max(5, (Number(item.count || 0) / maxUsers) * 100)}%`);
    bar.style.transitionDelay = `${index * 35}ms`;
    bars.append(bar);
  });
  const chartCaption = el('div', 'admin-web3-chart-caption'); chartCaption.append(el('span', '', 'Novos cadastros'), el('span', '', 'Últimos 12 meses'));
  hero.append(chartCaption, bars);

  const sales = tile('Receita e assinaturas', 'admin-web3-revenue', billing.available ? 'Cakto · Sincronizado' : 'Cakto · Aguardando');
  const revenue = stat(sales, 'Receita confirmada', billing.available ? currency(billing.revenue) : '—', billing.available ? 'Pagamentos aprovados' : 'Nenhum dado de cobrança disponível');
  revenue.classList.add('admin-web3-revenue-main');
  const salesFoot = el('div', 'admin-web3-mini-stats');
  stat(salesFoot, 'Pagamentos', billing.available ? fmt(billing.paidOrders || 0) : '—');
  stat(salesFoot, 'Assinaturas', billing.available ? fmt(billing.activeSubscriptions || 0) : '—');
  sales.append(salesFoot);

  const connections = tile('Conexões', 'admin-web3-connections', 'Estado dos serviços');
  const neon = el('div', 'admin-web3-connection'); neon.append(el('i', 'is-connected', ''), el('span', '', 'Neon'), el('strong', '', 'Conectado'));
  const caktoReady = billing.available === true;
  const cakto = el('div', 'admin-web3-connection'); cakto.append(el('i', caktoReady ? 'is-connected' : 'is-pending', ''), el('span', '', 'Cakto'), el('strong', '', caktoReady ? `${fmt(billing.webhookEvents || 0)} eventos` : 'Sem sincronização'));
  connections.append(neon, cakto, el('p', 'admin-web3-footnote', 'Os checkouts da interface seguem desativados enquanto a busca real não estiver disponível.'));

  const chart = tile('Receita mensal', 'admin-web3-chart', 'Últimos 12 meses');
  const revenueTotal = el('div', 'admin-web3-chart-total');
  revenueTotal.append(el('strong', '', billing.available ? currency(billing.revenue) : '—'), el('span', '', 'pagamentos confirmados'));
  chart.append(revenueTotal);
  const salesMonths = Array.isArray(billing.months) ? billing.months.map(item => ({ month: item.month, count: Number(item.revenue) || 0 })) : [];
  const salesChart = el('div', 'admin-web3-sales-chart');
  salesChart.append(financeLineChart(salesMonths, 'admin-web3-sales-svg', '#e8ff1f', 'Receita aprovada'));
  chart.append(salesChart);

  const stageTile = tile('Leads por etapa', 'admin-web3-stages', `${fmt(workspace.leads || 0)} Leads`);
  const rows = [...stages].sort((a, b) => b.count - a.count).slice(0, 5);
  rows.forEach((item, index) => {
    const row = el('div', 'admin-web3-stage-row');
    const caption = el('div', 'admin-web3-stage-caption'); caption.append(el('span', '', item.name || item.key || 'Sem etapa'), el('strong', '', fmt(item.count || 0)));
    const track = el('div', 'admin-web3-stage-track'); const fill = el('i', '');
    fill.style.width = `${Math.max(0, Math.min(100, (Number(item.count || 0) / maxStage) * 100))}%`;
    fill.style.setProperty('--stage-color', ['#e8ff1f', '#b7a1ff', '#86a9ff', '#f1f2f5', '#7a7e89'][index]);
    track.append(fill); row.append(caption, track); stageTile.append(row);
  });
  if (!rows.length) stageTile.append(el('p', 'admin-web3-footnote', 'Ainda não há dados de etapas do CRM.'));

  const accounts = tile('Atividade da base', 'admin-web3-active');
  const activePercent = users.total ? Math.round((users.active30 || 0) / users.total * 100) : 0;
  stat(accounts, 'Ativos nos últimos 30 dias', fmt(users.active30 || 0), `${activePercent}% da base`);
  progress(accounts, 'E-mails verificados', fmt(users.verified || 0), verifiedPercent, true);
  const accountFoot = el('div', 'admin-web3-footnote');
  accountFoot.append(el('span', '', 'Contas desativadas'), el('strong', '', fmt(users.disabled || 0)));
  accounts.append(accountFoot);

  const crm = tile('Atividade do CRM', 'admin-web3-crm', workspace.partial ? `Amostra · ${fmt(workspace.sampled || 0)} espaços` : `${fmt(workspace.workspaces || 0)} espaços`);
  const crmValue = el('div', 'admin-web3-crm-value'); crmValue.append(el('strong', '', fmt(workspace.leads || 0)), el('span', '', 'leads salvos'));
  crm.append(crmValue);
  progress(crm, 'Leads contatados', fmt(workspace.contacted || 0), contactPercent);
  const crmFooter = el('div', 'admin-web3-inline-stat'); crmFooter.append(el('span', '', 'Espaços conectados'), el('strong', '', fmt(workspace.workspaces || 0)));
  crm.append(crmFooter);

  const webhooks = tile('Eventos recebidos', 'admin-web3-events', 'Webhook Cakto');
  const eventCount = Number(billing.webhookEvents || 0);
  webhooks.append(el('strong', 'admin-web3-event-number', billing.available ? fmt(eventCount) : '—'));
  webhooks.append(el('p', 'admin-web3-footnote', eventCount ? 'Eventos processados pelo endpoint seguro.' : 'Nenhum evento de pagamento recebido ainda.'));
  const eventStatus = el('div', 'admin-web3-event-status');
  eventStatus.append(el('i', eventCount ? 'is-live' : ''), el('span', '', eventCount ? 'Endpoint recebendo eventos' : 'Aguardando a primeira venda'));
  webhooks.append(eventStatus);

  const recent = tile('Atividade recente', 'admin-web3-activity', 'Administração');
  const activity = Array.isArray(data.activity) ? data.activity : [];
  activity.slice(0, 4).forEach(item => {
    const row = el('div', 'admin-web3-activity-row');
    const mark = el('span', 'admin-web3-activity-mark', '');
    const copy = el('span', 'admin-web3-activity-copy');
    copy.append(el('strong', '', item.action || 'Ação administrativa'), el('small', '', `${item.actor || 'Sistema'} · ${date(item.createdAt)}`));
    const outcome = el('span', `admin-web3-outcome${item.outcome === 'success' ? ' is-ok' : ''}`, item.outcome || 'registrado');
    row.append(mark, copy, outcome); recent.append(row);
  });
  if (!activity.length) recent.append(el('p', 'admin-web3-footnote', 'As ações recentes aparecerão aqui quando forem registradas.'));

  grid.append(topbar, hero, sales, connections, chart, stageTile, accounts, crm, webhooks, recent);
  content.append(grid);
  const tiles = [...grid.querySelectorAll('.admin-web3-tile')];
  tiles.forEach((item, index) => { item.style.transitionDelay = `${index * 45}ms`; });
  requestAnimationFrame(() => requestAnimationFrame(() => grid.classList.add('is-visible')));
}
function fact(label, value) {
  const node = el('div', 'admin-fact');
  node.append(el('span', '', label), el('strong', '', value));
  return node;
}
function renderAnalytics(data) {
  const stages = data.workspace.stages;
  const leadsTotal = Math.max(stages.reduce((total, item) => total + item.count, 0), data.workspace.leads || 0);
  const contacted = Math.min(data.workspace.contacted || 0, leadsTotal);
  const contactedPercent = leadsTotal ? Math.round(contacted / leadsTotal * 100) : 0;
  const verifiedPercent = data.users.total ? Math.round(data.users.verified / data.users.total * 100) : 0;
  const pending = Math.max(0, data.users.total - data.users.verified - data.users.disabled);
  const stageNames = { new: 'Novo', qualified: 'Qualificado', contacted: 'Primeiro contato', responded: 'Em conversa', won: 'Fechado', lost: 'Perdido' };
  const stageOrder = ['new', 'qualified', 'contacted', 'responded', 'won', 'lost'];
  const stageMap = new Map(stages.map(item => [item.key, item.count]));
  const orderedStages = [...stageOrder.filter(key => stageMap.has(key)).map(key => ({ key, count: stageMap.get(key) })), ...stages.filter(item => !stageOrder.includes(item.key))];
  const palette = ['#FFFFFF', '#A9B2FF', '#FFB37A', '#FF6A9E', '#6ED6A1', '#D8E05A'];
  const locale = new Intl.NumberFormat('pt-BR');
  const scope = data.users.partial ? 'Amostra de até 5.000 contas' : 'Base total do SearchForLeads';
  const periodLabels = { '1M': 'último mês', '3M': 'últimos 3 meses', '1Y': 'últimos 12 meses', All: 'período disponível' };
  let period = '1Y';
  let primary = 'accounts';
  const base = el('div', 'fpb');
  base.innerHTML = `<div class="fpb-c canvas">
    <div class="top"><h1>Analytics<span>${scope}</span></h1>
      <div class="ctrls"><div class="seg" data-period role="group" aria-label="Período do gráfico"></div><div class="seg" data-primary role="group" aria-label="Indicador principal"></div></div>
    </div>
    <div class="grid" data-grid>
      <section class="card h1" id="nw" aria-label="Crescimento dos cadastros"></section><section class="card h1" id="alloc" aria-label="Composição das contas"></section>
      <section class="card h2 kpi" id="ret" aria-label="Novos cadastros"></section><section class="card glass h2 kpi" id="cash" aria-label="Contas ativas"></section>
      <section class="card glass h2 kpi" id="pay" aria-label="Leads no CRM"></section><section class="card glass h2 kpi" id="goals" aria-label="Verificação de contas"></section>
      <section class="card h3" id="flow" aria-label="Cadastros mensais"></section><section class="card h3" id="crypto" aria-label="Etapas do CRM"></section><section class="card h3" id="stocks" aria-label="Atividade do CRM"></section>
    </div></div><div class="vbrow"><a class="vb-badge" href="https://vasnev.art" target="_blank" rel="noopener" aria-label="Finance Bento por vasnev.art"><span class="vb-mark" aria-hidden="true"></span><span><span class="vb-by">by</span> vasnev.art</span><svg class="vb-arr" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 8.5l5-5M4.5 3.5h4v4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a></div>`;
  const $ = selector => base.querySelector(selector);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const grid = $('[data-grid]');
  const nw = $('#nw'), alloc = $('#alloc'), ret = $('#ret'), cash = $('#cash'), pay = $('#pay'), goals = $('#goals'), flow = $('#flow'), crypto = $('#crypto'), stocks = $('#stocks');
  const rangeMonths = () => {
    const count = period === '1M' ? 1 : period === '3M' ? 3 : period === 'All' ? data.users.months.length : 12;
    return data.users.months.slice(-count);
  };
  const historySummary = months => months.reduce((total, item) => total + item.count, 0);
  const makeBarRows = (items, total, colors = palette) => items.map((item, index) => {
    const percent = total ? Math.round(item.count / total * 100) : 0;
    return `<div class="fpb-row"><div class="fpb-row-label"><span>${escapeHtml(item.name)}</span><strong>${locale.format(item.count)}</strong></div><div class="fpb-track"><i style="--fpb-color:${colors[index % colors.length]};--fpb-size:${percent}%"></i></div></div>`;
  }).join('');
  function updatePrimary() {
    const months = rangeMonths();
    const total = historySummary(months);
    const title = primary === 'accounts' ? 'Crescimento de cadastros' : 'Distribuição do CRM';
    const value = primary === 'accounts' ? total : leadsTotal;
    const note = primary === 'accounts' ? `Novos cadastros · ${periodLabels[period]}` : 'Leads distribuídos nas etapas do CRM';
    nw.setAttribute('aria-label', primary === 'accounts' ? 'Crescimento dos cadastros' : 'Distribuição dos leads por etapa no CRM');
    nw.innerHTML = financeGradient('blue');
    financeInside(nw, `<div class="row hrow" style="justify-content:space-between"><div class="ttl">${title}</div><div class="legend"><span><i style="background:#fff"></i>${primary === 'accounts' ? 'Cadastros' : 'Leads'}</span></div></div>
      <div class="row nrow" style="margin-top:16px;align-items:flex-end;gap:16px"><strong class="big">${locale.format(value)}</strong><div style="padding-bottom:6px"><div class="delta">${primary === 'accounts' ? locale.format(months.at(-1)?.count || 0) + ' no último mês' : `${orderedStages.length} etapas`}</div><div class="muted" style="margin-top:3px">${note}</div></div></div>
      <div class="fpb-main-chart">${primary === 'accounts' ? '' : `<div class="fpb-stage-chart">${makeBarRows(orderedStages.map(item => ({ name: stageNames[item.key] || item.key, count: item.count })), leadsTotal)}</div>`}</div>`);
    if (primary === 'accounts') $('.fpb-main-chart').append(financeLineChart(months, 'fpb-main-svg'));
  }
  alloc.innerHTML = financeGradient('graph');
  financeInside(alloc, `<div class="row" style="justify-content:space-between"><div class="ttl">Contas verificadas</div><span class="chip">${locale.format(data.users.total)} contas</span></div>
    <div class="fpb-gauge" role="img" aria-label="${verifiedPercent}% das contas verificadas"><div class="fpb-gauge-number">${verifiedPercent}<small>%</small></div><div class="muted">e-mail confirmado</div></div>
    <div class="fpb-legend-list"><div><i style="background:#fff"></i><span>Verificadas</span><b>${locale.format(data.users.verified)}</b></div><div><i style="background:#A9B2FF"></i><span>Pendentes</span><b>${locale.format(pending)}</b></div><div><i style="background:#FFB37A"></i><span>Desativadas</span><b>${locale.format(data.users.disabled)}</b></div></div>`);
  alloc.querySelector('.fpb-gauge').style.setProperty('--fpb-angle', `${verifiedPercent * 1.8}deg`);
  const newUsers = historySummary(data.users.months);
  const activePercent = data.users.total ? Math.min(100, Math.round(data.users.active30 / data.users.total * 100)) : 0;
  ret.classList.add('solid');
  ret.insertAdjacentHTML('afterbegin', financeGradient('lime'));
  financeInside(ret, `<div class="row" style="justify-content:space-between"><div class="cap">Novos cadastros</div><span class="chip">12 meses</span></div><div class="fpb-kpi-bottom"><span class="big">${locale.format(newUsers)}</span><span class="fpb-kpi-note">${data.users.partial ? 'Contas na amostra disponível' : 'Novas contas no último ano'}</span></div>`);
  financeInside(cash, `<div class="row" style="justify-content:space-between"><div class="cap">Ativos · 30 dias</div><span class="muted">${activePercent}% da base</span></div><div class="big fpb-kpi-number">${locale.format(data.users.active30)}</div><div class="fpb-ticks" style="--fpb-progress:${activePercent}%" aria-hidden="true"></div>`);
  financeInside(pay, `<div class="row" style="justify-content:space-between"><div class="cap">Leads no CRM</div><span class="mono muted">${locale.format(data.workspace.workspaces)} espaços</span></div><div class="big fpb-kpi-number">${locale.format(data.workspace.leads)}</div><div class="muted fpb-kpi-note">${data.workspace.partial ? `${locale.format(data.workspace.sampled)} espaços na amostra` : 'Total dos espaços consultados'}</div>`);
  const goalsContent = `<div class="row" style="justify-content:space-between"><div class="cap">E-mails verificados</div><span class="muted">${verifiedPercent}%</span></div><div class="big fpb-kpi-number">${locale.format(data.users.verified)}</div><div class="fpb-ticks" style="--fpb-progress:${verifiedPercent}%" aria-hidden="true"></div>`;
  financeInside(goals, goalsContent);
  flow.insertAdjacentHTML('afterbegin', financeGradient('pink'));
  financeInside(flow, `<div class="row" style="justify-content:space-between"><div><div class="ttl">Novos cadastros</div><div class="muted" style="margin-top:4px">${locale.format(newUsers)} no período</div></div><div class="legend"><span><i style="background:#fff"></i>Contas</span></div></div><div class="fpb-flow-chart"></div>`);
  flow.querySelector('.fpb-flow-chart').append(financeLineChart(data.users.months, 'fpb-flow-svg'));
  const topStages = orderedStages.slice(0, 6).map(item => ({ name: stageNames[item.key] || item.key, count: item.count }));
  crypto.insertAdjacentHTML('afterbegin', financeGradient('copper'));
  financeInside(crypto, `<div class="row" style="justify-content:space-between"><div class="ttl">Etapas do CRM</div><span class="muted">${locale.format(leadsTotal)} leads</span></div><div class="fpb-stage-chart fpb-stage-chart--bottom">${topStages.length ? makeBarRows(topStages, leadsTotal) : '<p class="muted">Ainda não há leads nas etapas do CRM.</p>'}</div>`);
  const notContacted = Math.max(0, leadsTotal - contacted);
  const contactBars = [{ name: 'Contatados', count: contacted }, { name: 'Sem contato', count: notContacted }];
  const contactSvg = svgElement('svg', { class: 'fpb-contact-svg', viewBox: '0 0 300 150', role: 'img', 'aria-label': `${locale.format(contacted)} leads contatados e ${locale.format(notContacted)} ainda sem contato` });
  const maxContact = Math.max(1, contacted, notContacted);
  contactBars.forEach((item, index) => {
    const x = 58 + index * 112, height = item.count / maxContact * 92, y = 112 - height;
    contactSvg.append(svgElement('rect', { x, y, width: 38, height: Math.max(height, 3), rx: 19, fill: index === 0 ? '#fff' : 'rgba(255,255,255,.36)' }));
    const valueText = svgElement('text', { x: x + 19, y: y - 8, 'text-anchor': 'middle', fill: '#fff', 'font-size': 11, 'font-family': 'Geist Mono,monospace' }); valueText.textContent = locale.format(item.count); contactSvg.append(valueText);
    const label = svgElement('text', { x: x + 19, y: 139, 'text-anchor': 'middle', fill: 'rgba(255,255,255,.6)', 'font-size': 11 }); label.textContent = index === 0 ? 'Contatados' : 'Sem contato'; contactSvg.append(label);
  });
  stocks.insertAdjacentHTML('afterbegin', financeGradient('green'));
  financeInside(stocks, `<div class="ttl">Atividade do CRM</div><div class="big fpb-contact-value">${leadsTotal ? `${contactedPercent}%` : '—'}</div><div class="muted">dos leads já foram contatados</div><div class="fpb-contact-chart"></div><div class="muted fpb-workspaces">${locale.format(data.workspace.workspaces)} espaços de trabalho</div>`);
  stocks.querySelector('.fpb-contact-chart').append(contactSvg);
  updatePrimary();
  const periods = $('[data-period]'), primaryControls = $('[data-primary]');
  const addControls = (host, choices, selected, onSelect) => choices.forEach(choice => {
    const button = el('button', '', choice.label); button.type = 'button'; button.setAttribute('aria-pressed', String(choice.value === selected));
    button.disabled = primary === 'crm' && host === periods;
    button.addEventListener('click', () => onSelect(choice.value)); host.append(button);
  });
  const refreshControls = () => {
    periods.replaceChildren(); primaryControls.replaceChildren();
    addControls(periods, [{ label: '1M', value: '1M' }, { label: '3M', value: '3M' }, { label: '1Y', value: '1Y' }, { label: 'All', value: 'All' }], period, value => { period = value; refreshControls(); updatePrimary(); });
    addControls(primaryControls, [{ label: 'Contas', value: 'accounts' }, { label: 'CRM', value: 'crm' }], primary, value => { primary = value; refreshControls(); updatePrimary(); });
  };
  refreshControls();
  const mark = $('.vb-mark');
  const activeDots = new Set(['0,0', '4,0', '1,1', '3,1', '2,2']);
  for (let index = 0; index < 15; index++) {
    const x = index % 5, y = Math.floor(index / 5), dot = document.createElement('i');
    if (activeDots.has(`${x},${y}`)) dot.className = 'on';
    dot.style.setProperty('--x', x); mark.append(dot);
  }
  grid.querySelectorAll('.card').forEach((card, index) => { card.style.transitionDelay = `${index * 60}ms`; });
  requestAnimationFrame(() => requestAnimationFrame(() => grid.classList.add('in')));
  content.append(base);
}
function renderSales(data) {
  const currency = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
  const metrics = el('div', 'metrics');
  metrics.append(
    metric('Receita confirmada', currency(data.totals.revenue), 'Soma dos pagamentos aprovados'),
    metric('Pagamentos', fmt(data.totals.count), 'Vendas confirmadas pela Cakto'),
    metric('Vendas recentes', fmt(data.items.length), data.partial ? 'Últimas 100 vendas' : 'Todas as vendas sincronizadas'),
  );
  const monthly = panel('Resumo mensal', 'Pagamentos aprovados agrupados pelo mês de confirmação.');
  const table = el('table', 'admin-table');
  const head = document.createElement('thead'); const headerRow = document.createElement('tr');
  ['Mês', 'Pagamentos', 'Receita'].forEach(label => { const th = el('th', '', label); th.scope = 'col'; headerRow.append(th); });
  head.append(headerRow); const body = document.createElement('tbody');
  data.months.forEach(item => {
    const tr = document.createElement('tr');
    const month = item.month ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${item.month}-01T00:00:00Z`)) : '—';
    [month, fmt(item.count), currency(item.revenue)].forEach(value => tr.append(el('td', '', value)));
    body.append(tr);
  });
  const monthlyWrap = el('div', 'table-wrap admin-table-wrap'); table.append(head, body); monthlyWrap.append(table); monthly.append(monthlyWrap);
  const recent = panel('Pagamentos recentes', 'Dados recebidos no webhook da Cakto.');
  const orders = el('table', 'admin-table'); const orderHead = document.createElement('thead'); const orderHeader = document.createElement('tr');
  ['Plano', 'Cobrança', 'Valor', 'Data', 'Status'].forEach(label => { const th = el('th', '', label); th.scope = 'col'; orderHeader.append(th); });
  orderHead.append(orderHeader); const orderBody = document.createElement('tbody');
  data.items.forEach(item => {
    const tr = document.createElement('tr');
    [item.plan, item.period === 'annual' ? 'Anual' : 'Mensal', currency(item.amount), date(item.paidAt), item.status === 'paid' ? 'Confirmado' : item.status].forEach(value => tr.append(el('td', '', value)));
    orderBody.append(tr);
  });
  if (!data.items.length) { const tr = document.createElement('tr'); const td = el('td', '', 'Nenhum pagamento recebido ainda.'); td.colSpan = 5; tr.append(td); orderBody.append(tr); }
  const ordersWrap = el('div', 'table-wrap admin-table-wrap'); orders.append(orderHead, orderBody); ordersWrap.append(orders); recent.append(ordersWrap);
  content.append(metrics, monthly, recent);
}
function sortableTable(headers, rows, initialColumn = 0, initialDirection = -1) {
  const wrap = el('div', 'table-wrap admin-table-wrap'), t = el('table', 'admin-table'), head = el('thead'), tr = el('tr'), body = el('tbody');
  let sortColumn = initialColumn, direction = initialDirection;
  const sortButtons = [];
  headers.forEach((label, index) => {
    const th = el('th'); th.scope = 'col';
    const button = el('button', 'admin-sort', label); button.type = 'button'; button.setAttribute('aria-label', `Ordenar por ${label}`);
    const icon = el('span', 'admin-sort-icon', '↕'); icon.setAttribute('aria-hidden', 'true'); button.append(icon);
    button.onclick = () => {
      if (sortColumn === index) direction *= -1;
      else { sortColumn = index; direction = -1; }
      renderRows();
    };
    sortButtons.push({ th, button, icon }); th.append(button); tr.append(th);
  });
  head.append(tr); t.append(head, body); wrap.append(t);
  function renderRows() {
    sortButtons.forEach(({ th, icon }, index) => {
      th.setAttribute('aria-sort', index === sortColumn ? (direction === 1 ? 'ascending' : 'descending') : 'none');
      icon.textContent = index === sortColumn ? (direction === 1 ? '↑' : '↓') : '↕';
    });
    const sorted = [...rows].sort((left, right) => {
      const a = left.values[sortColumn] ?? '', b = right.values[sortColumn] ?? '';
      const compared = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
      return compared * direction;
    });
    body.replaceChildren(...sorted.map(item => {
      const rowNode = el('tr');
      item.cells.forEach(cell => { const td = el('td'); if (cell instanceof Node) td.append(cell); else td.textContent = cell; rowNode.append(td); });
      return rowNode;
    }));
  }
  renderRows();
  return wrap;
}
function renderUsers(data) {
  const form = el('form', 'toolbar admin-toolbar'), input = el('input'); input.type = 'email'; input.placeholder = 'E-mail exato do usuário'; input.setAttribute('aria-label', 'Buscar pelo e-mail exato do usuário'); input.autocomplete = 'email'; input.value = search; input.maxLength = 254;
  const statusFilter = el('select', 'admin-select'); statusFilter.setAttribute('aria-label', 'Filtrar situação nesta página');
  [['all', 'Todas as situações'], ['verified', 'Verificado'], ['pending', 'E-mail pendente'], ['disabled', 'Desativado']].forEach(([value, label]) => { const option = el('option', '', label); option.value = value; statusFilter.append(option); });
  statusFilter.value = userStatusFilter;
  const button = el('button', 'secondary', 'Buscar'); button.type = 'submit'; const reset = el('button', 'secondary', 'Limpar'); reset.type = 'button'; reset.onclick = () => { search = ''; userStatusFilter = 'all'; statusFilter.value = 'all'; currentCursor = ''; previousCursors = []; loadView(); };
  form.setAttribute('role', 'search'); form.setAttribute('aria-label', 'Buscar usuários');
  form.append(input, statusFilter, button, reset); form.onsubmit = event => { event.preventDefault(); search = input.value.trim(); currentCursor = ''; previousCursors = []; loadView(); };
  const results = el('section', 'admin-results');
  const updateRows = () => {
    const filtered = data.items.filter(user => userStatusFilter === 'all' || (userStatusFilter === 'disabled' ? user.disabled : userStatusFilter === 'verified' ? !user.disabled && user.verified : !user.disabled && !user.verified));
    results.replaceChildren();
    const count = el('p', 'table-context admin-result-count'); count.setAttribute('aria-live', 'polite');
    count.textContent = `${fmt(filtered.length)} de ${fmt(data.items.length)} nesta página${search ? ' · busca por e-mail exato' : ''}`;
    results.append(count);
    if (!filtered.length) results.append(empty(data.items.length ? 'Nenhum usuário nesta situação' : 'Nenhum usuário encontrado', data.items.length ? 'Troque o filtro de situação ou selecione todas.' : 'Confira o e-mail exato ou limpe a busca.'));
    else {
      const rows = filtered.map(user => {
        const name = el('span', 'admin-user-name');
        const avatar = el('span', 'admin-user-avatar');
        setAvatarGradient(avatar, user.email || user.name);
        const copy = el('span', 'admin-user-copy');
        copy.append(el('strong', '', user.name || 'Sem nome'), el('small', '', user.email));
        name.append(avatar, copy);
        const state = user.disabled ? 'disabled' : user.verified ? 'verified' : 'pending';
        const status = el('span', `badge ${state === 'verified' ? 'admin-badge--verified' : state === 'pending' ? 'admin-badge--pending' : 'muted'}`, user.disabled ? 'Desativado' : user.verified ? 'Verificado' : 'E-mail pendente');
        return { cells: [name, status, date(user.createdAt), date(user.lastSignInAt)], values: [user.name || user.email, state, user.createdAt ? Date.parse(user.createdAt) : 0, user.lastSignInAt ? Date.parse(user.lastSignInAt) : 0] };
      });
      results.append(sortableTable(['Usuário', 'Situação', 'Cadastro', 'Último acesso'], rows, 2, -1));
    }
  };
  statusFilter.onchange = () => { userStatusFilter = statusFilter.value; updateRows(); };
  content.append(form, results); updateRows();
  nextCursor = data.nextCursor;
  const pages = el('nav', 'pagination'); pages.setAttribute('aria-label', 'Paginação de usuários');
  const indicator = el('span', 'page-indicator', `Página ${previousCursors.length + 1}`); indicator.tabIndex = -1; pages.append(indicator);
  if (previousCursors.length) {
    const previous = el('button', 'secondary', 'Página anterior'); previous.type = 'button';
    previous.onclick = () => { currentCursor = previousCursors.pop() || ''; loadView(); };
    pages.append(previous);
  }
  if (nextCursor) {
    const next = el('button', 'secondary', 'Próxima página'); next.type = 'button';
    next.onclick = () => { previousCursors.push(currentCursor); currentCursor = nextCursor; loadView(); };
    pages.append(next);
  }
  content.append(pages);
}
function renderFeedback(data) {
  const filter = el('select', 'admin-select');
  filter.setAttribute('aria-label', 'Filtrar tipo de feedback');
  [['all', 'Todos os feedbacks'], ['like', 'Gostei do app'], ['suggestion', 'Sugestões'], ['bug', 'Bugs']].forEach(([value, label]) => {
    const option = el('option', '', label); option.value = value; filter.append(option);
  });
  const results = el('section', 'admin-results');
  const list = el('div', 'admin-feedback-list');
  const render = () => {
    const items = data.items.filter(item => filter.value === 'all' || item.kind === filter.value);
    list.replaceChildren();
    if (!items.length) {
      list.append(empty(data.items.length ? 'Nenhum feedback desse tipo' : 'Ainda não há feedback', data.items.length ? 'Escolha outro tipo para ver os relatos.' : 'As respostas enviadas nas Configurações aparecerão aqui.'));
    } else {
      for (const item of items) {
        const card = el('article', 'panel admin-feedback-item');
        const head = el('header', 'admin-feedback-head');
        const type = item.kind === 'bug' ? 'Relato de bug' : item.kind === 'suggestion' ? 'Sugestão' : 'Gostou do app';
        head.style.display = 'flex'; head.style.alignItems = 'center'; head.style.justifyContent = 'space-between'; head.style.gap = '12px';
        head.append(el('strong', '', type), el('time', '', date(item.createdAt)));
        const body = el('p', 'admin-feedback-message', item.message || 'O usuário marcou que gostou do app.');
        body.style.whiteSpace = 'pre-wrap';
        body.style.overflowWrap = 'anywhere';
        card.append(head, body, el('p', 'admin-feedback-user', item.userName || 'Usuário do app'));
        list.append(card);
      }
    }
    results.setAttribute('aria-label', `${fmt(items.length)} feedbacks exibidos`);
  };
  filter.onchange = render;
  results.append(list);
  content.append(filter, results);
  render();
}
function renderLogs(data) {
  const form = el('form', 'toolbar admin-toolbar admin-logs-toolbar');
  const input = el('input'); input.type = 'search'; input.placeholder = 'Buscar área ou identificador'; input.setAttribute('aria-label', 'Buscar área ou identificador do operador'); input.value = logsSearch;
  const outcome = el('select', 'admin-select'); outcome.setAttribute('aria-label', 'Filtrar resultado');
  [['all', 'Todos os resultados'], ['success', 'Autorizados'], ['failure', 'Falhas']].forEach(([value, label]) => { const option = el('option', '', label); option.value = value; outcome.append(option); }); outcome.value = logsOutcomeFilter;
  const area = el('select', 'admin-select'); area.setAttribute('aria-label', 'Filtrar área');
  [['all', 'Todas as áreas'], ['overview', 'Dashboard'], ['users', 'Usuários'], ['sales', 'Vendas'], ['analytics', 'Analytics'], ['logs', 'Logs'], ['feedback', 'Feedback']].forEach(([value, label]) => { const option = el('option', '', label); option.value = value; area.append(option); }); area.value = logsAreaFilter;
  const submit = el('button', 'secondary', 'Buscar'); submit.type = 'submit';
  const reset = el('button', 'secondary', 'Limpar'); reset.type = 'button'; reset.onclick = () => { logsSearch = ''; logsOutcomeFilter = 'all'; logsAreaFilter = 'all'; input.value = ''; outcome.value = 'all'; area.value = 'all'; updateRows(); };
  form.setAttribute('role', 'search'); form.setAttribute('aria-label', 'Filtrar logs de acesso'); form.append(input, outcome, area, submit, reset);
  const results = el('section', 'admin-results');
  const updateRows = () => {
    const matching = data.items.filter(item => {
      const areaKey = item.action?.split('.')[1] || '';
      const matchesText = !logsSearch || `${item.action || ''} ${item.actor || ''} ${item.outcome || ''}`.toLocaleLowerCase('pt-BR').includes(logsSearch.toLocaleLowerCase('pt-BR'));
      return matchesText && (logsOutcomeFilter === 'all' || item.outcome === logsOutcomeFilter) && (logsAreaFilter === 'all' || areaKey === logsAreaFilter);
    });
    results.replaceChildren();
    const count = el('p', 'table-context admin-result-count'); count.setAttribute('aria-live', 'polite');
    count.textContent = `${fmt(matching.length)} de ${fmt(data.items.length)} eventos · últimos ${fmt(data.limit || 100)} registros`;
    results.append(count);
    if (!matching.length) results.append(empty(data.items.length ? 'Nenhum evento corresponde aos filtros' : 'Nenhum registro ainda', data.items.length ? 'Altere os filtros para ver outros eventos.' : 'As consultas ao painel aparecerão aqui.'));
    else {
      const rows = matching.map(item => {
        const areaKey = item.action?.split('.')[1] || '';
        const action = labels[areaKey]?.[0] || 'Consulta administrativa';
        const outcomeLabel = item.outcome === 'success' ? 'Autorizado' : 'Falha';
        const outcomeBadge = el('span', `badge ${item.outcome === 'success' ? 'admin-badge--verified' : 'admin-badge--pending'}`, outcomeLabel);
        const actor = el('code', 'admin-actor', item.actor || '—');
        return { cells: [date(item.createdAt), action, actor, outcomeBadge], values: [item.createdAt ? Date.parse(item.createdAt) : 0, action, item.actor || '', item.outcome || ''] };
      });
      results.append(sortableTable(['Data e hora', 'Área', 'Identificador', 'Resultado'], rows, 0, -1));
    }
  };
  form.onsubmit = event => { event.preventDefault(); logsSearch = input.value.trim(); updateRows(); };
  outcome.onchange = () => { logsOutcomeFilter = outcome.value; updateRows(); };
  area.onchange = () => { logsAreaFilter = area.value; updateRows(); };
  content.append(form, results, el('p', 'admin-log-footnote', 'O painel registra leituras autorizadas. Tentativas negadas e falhas de execução ficam nos logs da Vercel.'));
  updateRows();
}
function skeleton(className = '') { const node = el('div', `skeleton ${className}`.trim()); node.setAttribute('aria-hidden', 'true'); return node; }
function showLoadingState() {
  if (view === 'overview') {
    const metrics = el('div', 'metrics');
    for (let index = 0; index < 3; index++) metrics.append(skeleton('skeleton--metric'));
    const details = el('section', 'panel'); details.setAttribute('aria-hidden', 'true'); details.append(skeleton('skeleton--table'));
    content.replaceChildren(metrics, skeleton('skeleton--billing'), details);
  } else if (view === 'analytics') {
    const bento = el('div', 'fpb fpb-loading'); bento.setAttribute('aria-hidden', 'true');
    const canvas = el('div', 'fpb-c canvas');
    const head = el('div', 'top'); head.append(skeleton('fpb-skeleton fpb-skeleton--heading'), skeleton('fpb-skeleton fpb-skeleton--controls'));
    const grid = el('div', 'grid');
    for (const classes of ['h1', 'h1', 'h2 kpi', 'glass h2 kpi', 'glass h2 kpi', 'glass h2 kpi', 'h3', 'h3', 'h3']) {
      const card = el('section', `card ${classes}`); card.append(skeleton('fpb-skeleton fpb-skeleton--card')); grid.append(card);
    }
    canvas.append(head, grid); bento.append(canvas); content.replaceChildren(bento);
  } else if (view === 'users') {
    content.replaceChildren(skeleton('skeleton--toolbar'), skeleton('skeleton--table'));
  } else {
    content.replaceChildren(skeleton('skeleton--table'));
  }
}
async function loadView({ focusHeading = false } = {}) {
  const activeElement = document.activeElement;
  const restoreSearchFocus = view === 'users' && !!content.querySelector('.toolbar')?.contains(activeElement);
  const restorePaginationFocus = view === 'users' && !!content.querySelector('.pagination')?.contains(activeElement);
  controller?.abort(); controller = new AbortController(); const id = ++generation;
  $('#page-title').textContent = labels[view][0]; $('#page-description').textContent = labels[view][1]; $('#page-status').textContent = 'Consultando dados…'; $('#refresh').disabled = true; content.setAttribute('aria-busy', 'true');
  if (restoreSearchFocus || restorePaginationFocus) $('#page-status').focus({ preventScroll: true });
  showLoadingState();
  $('#gate').hidden = true; $('#dashboard').hidden = false;
  document.querySelectorAll('[data-view]').forEach(button => { if (button.dataset.view === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
  try {
    const params = new URLSearchParams({ view }); if (view === 'users') { if (search) params.set('q', search); if (currentCursor) params.set('cursor', currentCursor); }
    const response = await fetch(`/api/admin?${params}`, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
    if (id !== generation) return;
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      const messages = { 401: 'Sua sessão de administração expirou. Volte às Configurações do app e abra o admin novamente.', 403: 'Esta conta não tem acesso à administração.', 503: 'A administração ainda precisa da configuração de servidor do Neon. O acesso permanece bloqueado.' };
      if (response.status === 503 && failure.error !== 'ADMIN_NOT_CONFIGURED') messages[503] = 'A administração está temporariamente indisponível. Tente novamente em instantes.';
      if ([401, 403, 503].includes(response.status)) return gate(messages[response.status]);
      throw new Error('Não foi possível consultar os dados. Tente atualizar.');
    }
    const result = await response.json(); if (id !== generation) return;
    $('#gate').hidden = true; $('#dashboard').hidden = false; $('#owner-email').textContent = result.actor.email; content.replaceChildren();
    if (view === 'overview') renderDashboard(result.data);
    else if (view === 'analytics') renderAnalytics(result.data);
    else if (view === 'users') renderUsers(result.data);
    else if (view === 'logs') renderLogs(result.data);
    else if (view === 'sales') renderSales(result.data);
    else if (view === 'feedback') renderFeedback(result.data);
    if (focusHeading) $('#page-title').focus();
    else if (restoreSearchFocus) content.querySelector('.toolbar input')?.focus({ preventScroll: true });
    else if (restorePaginationFocus) content.querySelector('.page-indicator')?.focus({ preventScroll: true });
    $('#page-status').textContent = ''; $('#updated-at').textContent = `Atualizado em ${date(result.generatedAt)}`;
    clearTimeout(expiryTimer); expiryTimer = setTimeout(() => gate('Sua sessão de administração expirou. Volte às Configurações do app e abra o admin novamente.'), 15 * 60 * 1000);
  } catch (error) {
    if (error.name === 'AbortError' || id !== generation) return;
    if ($('#dashboard').hidden) gate('Não foi possível verificar o acesso. Tente novamente.');
    else {
      const state = empty('Não foi possível carregar', 'Confira sua conexão e tente atualizar os dados.');
      const retry = el('button', 'secondary', 'Tentar novamente'); retry.type = 'button'; retry.onclick = () => loadView(); state.append(retry);
      content.replaceChildren(state); $('#page-status').textContent = 'Falha na consulta.';
    }
  } finally { if (id === generation) { content.setAttribute('aria-busy', 'false'); $('#refresh').disabled = false; } }
}
async function exit() {
  try { await fetch('/api/admin-session', { method: 'DELETE', credentials: 'same-origin' }); } catch { /* The browser still returns to the app if sign-out cannot reach the server. */ }
  window.location.replace('/app/#settings');
}
$('#sign-out').onclick = exit; $('#gate-sign-out').onclick = exit; $('#refresh').onclick = () => loadView();
document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => { view = button.dataset.view; search = ''; userStatusFilter = 'all'; logsSearch = ''; logsOutcomeFilter = 'all'; logsAreaFilter = 'all'; currentCursor = ''; previousCursors = []; loadView({ focusHeading: true }); });
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', event => { if (event.persisted) loadView(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); else loadView(); });
$('#gate-message').textContent = 'Verificando a sessão segura…';
loadView();


