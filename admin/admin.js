const $ = selector => document.querySelector(selector);
const content = $('#content');
const labels = { overview: ['Dashboard', 'Uma visão do produto, com dados reais e status das integrações.'], users: ['Usuários', 'Contas cadastradas e últimos acessos ao SearchForLeads.'], sales: ['Vendas mensais', 'Acompanhe pagamentos confirmados quando a integração estiver conectada.'], analytics: ['Analytics', 'Cadastros dos últimos 12 meses e distribuição dos leads por etapa no CRM.'], logs: ['Logs de acesso', 'Histórico das consultas realizadas nesta administração.'] };
let view = 'overview', controller, generation = 0, expiryTimer, nextCursor = null, currentCursor = '', previousCursors = [], search = '';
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
function chart(months) {
  if (!months.some(item => item.count > 0)) return el('p', 'chart-empty', 'Nenhum cadastro nos últimos 12 meses.');
  const scroll = el('div', 'analytics-chart-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Gráfico de cadastros mensais. Deslize horizontalmente para percorrer os meses.');
  const svg = svgElement('svg', { class: 'analytics-line-chart', viewBox: '0 0 720 260', role: 'img', 'aria-label': 'Cadastros por mês' });
  const title = svgElement('title'); title.textContent = 'Cadastros nos últimos 12 meses'; svg.append(title);
  const description = svgElement('desc');
  description.textContent = months.map(item => `${item.month.slice(5)}/${item.month.slice(2, 4)}: ${fmt(item.count)} ${item.count === 1 ? 'cadastro' : 'cadastros'}`).join('. ');
  svg.append(description);
  const left = 48, right = 704, top = 22, bottom = 210;
  const max = Math.max(1, ...months.map(item => item.count));
  for (const fraction of [0, .5, 1]) {
    const y = bottom - (bottom - top) * fraction;
    svg.append(svgElement('line', { x1: left, x2: right, y1: y, y2: y, class: 'analytics-chart-gridline' }));
    const tick = svgElement('text', { x: left - 9, y: y + 4, 'text-anchor': 'end', class: 'analytics-chart-tick' });
    tick.textContent = fmt(Math.round(max * fraction)); svg.append(tick);
  }
  const defs = svgElement('defs');
  const gradient = svgElement('linearGradient', { id: 'analytics-area-fill', x1: '0', x2: '0', y1: '0', y2: '1' });
  gradient.append(svgElement('stop', { offset: '0%', 'stop-color': '#8293ff', 'stop-opacity': '.34' }));
  gradient.append(svgElement('stop', { offset: '100%', 'stop-color': '#8293ff', 'stop-opacity': '.015' }));
  defs.append(gradient); svg.append(defs);
  const points = months.map((item, index) => ({
    x: left + (months.length <= 1 ? 0 : index / (months.length - 1) * (right - left)),
    y: bottom - item.count / max * (bottom - top),
    item,
  }));
  const linePath = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
  const area = svgElement('path', { d: `${linePath} L${right},${bottom} L${left},${bottom} Z`, class: 'analytics-chart-area' });
  svg.append(area, svgElement('path', { d: linePath, class: 'analytics-chart-line' }));
  for (const point of points) {
    svg.append(svgElement('circle', { cx: point.x, cy: point.y, r: 3.5, class: 'analytics-chart-point' }));
    const label = svgElement('text', { x: point.x, y: 238, 'text-anchor': 'middle', class: 'analytics-chart-month' });
    label.textContent = `${point.item.month.slice(5)}/${point.item.month.slice(2, 4)}`; svg.append(label);
  }
  scroll.append(svg);
  return scroll;
}
function analyticsStat(label, value, note, tone = 'blue') {
  const card = el('article', `analytics-stat analytics-stat--${tone}`);
  card.append(el('span', 'analytics-stat-label', label), el('strong', 'analytics-stat-value', value), el('span', 'analytics-stat-note', note));
  return card;
}
function renderDashboard(data) {
  const metrics = el('div', 'metrics');
  metrics.append(
    metric('Contas cadastradas', fmt(data.users.total), data.users.partial ? 'Amostra de até 5.000 contas' : 'Total de usuários no Neon Auth'),
    metric('Atividade nos últimos 30 dias', fmt(data.users.active30), 'Contas com sessão recente registrada'),
    metric('Leads salvos no CRM', fmt(data.workspace.leads), data.workspace.partial ? `Amostra dos últimos ${fmt(data.workspace.sampled)} espaços` : `Em ${fmt(data.workspace.sampled)} espaços consultados`),
  );
  content.append(metrics);

  const billing = el('section', 'billing-status');
  const billingCopy = el('div', 'billing-status-copy');
  billingCopy.append(el('h2', '', 'Pagamentos'), el('p', '', data.billing.reason));
  billing.append(billingCopy, el('span', 'billing-status-badge', 'Ainda não sincronizados'));
  content.append(billing);

  const health = panel('Estado da base', `Contas e espaços de trabalho disponíveis no Neon${data.users.partial ? ' · valores de usuários calculados sobre uma amostra de até 5.000 contas' : ''}.`);
  row(health, 'E-mails verificados', fmt(data.users.verified));
  row(health, 'Contas desativadas', fmt(data.users.disabled));
  row(health, 'Espaços de trabalho', `${fmt(data.workspace.workspaces)}${data.workspace.partial ? ` · ${fmt(data.workspace.sampled)} consultados` : ''}`);
  row(health, 'Leads marcados como contatados', fmt(data.workspace.contacted));
  content.append(health);
}
function renderAnalytics(data) {
  const monthsTotal = data.users.months.reduce((total, item) => total + item.count, 0);
  const usersScope = data.users.partial ? 'na amostra de até 5.000 contas' : 'na base cadastrada';
  const workspaceScope = data.workspace.partial ? `nos ${fmt(data.workspace.sampled)} espaços atualizados mais recentemente` : `em ${fmt(data.workspace.sampled)} espaços`;
  const stages = data.workspace.stages;
  const leadsTotal = stages.reduce((total, item) => total + item.count, 0);
  const contactedPercent = leadsTotal ? Math.round(data.workspace.contacted / leadsTotal * 100) : 0;
  const verifiedPercent = data.users.total ? Math.round(data.users.verified / data.users.total * 100) : 0;
  const stageNames = { new: 'Novo', qualified: 'Qualificado', contacted: 'Primeiro contato', responded: 'Em conversa', won: 'Fechado', lost: 'Perdido' };
  const stageOrder = ['new', 'qualified', 'contacted', 'responded', 'won', 'lost'];
  const stageMap = new Map(stages.map(item => [item.key, item.count]));
  const orderedStages = [
    ...stageOrder.filter(key => stageMap.has(key)).map(key => ({ key, count: stageMap.get(key) })),
    ...stages.filter(item => !stageOrder.includes(item.key)),
  ];
  const palette = ['#8293ff', '#a78bfa', '#59b5e8', '#f0a76b', '#71c9a3', '#ef8298'];

  const bento = el('div', 'analytics-bento');
  const registrations = el('section', 'analytics-card analytics-card--trend');
  registrations.setAttribute('aria-labelledby', 'analytics-trend-title');
  const trendHead = el('div', 'analytics-card-head');
  const trendTitle = el('div');
  trendTitle.append(el('h2', '', 'Crescimento da base'), el('p', '', `Cadastros mensais · últimos 12 meses · horário de Brasília${data.users.partial ? ' · amostra de até 5.000 contas' : ''}`));
  trendHead.append(trendTitle, el('span', 'analytics-period-chip', '12 meses'));
  const heading = trendTitle.querySelector('h2'); heading.id = 'analytics-trend-title';
  registrations.append(trendHead, chart(data.users.months));
  const scope = el('p', 'analytics-card-footnote', `${fmt(monthsTotal)} novos cadastros ${usersScope} no período.`);
  registrations.append(scope);

  const verification = el('section', 'analytics-card analytics-card--verification');
  verification.setAttribute('aria-labelledby', 'analytics-verification-title');
  verification.append(el('h2', '', 'Verificação de contas'));
  verification.lastElementChild.id = 'analytics-verification-title';
  verification.append(el('p', 'analytics-card-caption', data.users.partial ? 'Indicadores da amostra de até 5.000 contas.' : 'Situação dos e-mails na base cadastrada.'));
  const verifiedRing = el('div', 'analytics-verification-ring');
  verifiedRing.style.setProperty('--verified-share', `${verifiedPercent}%`);
  verifiedRing.setAttribute('role', 'img');
  verifiedRing.setAttribute('aria-label', `${verifiedPercent}% dos e-mails verificados; ${fmt(data.users.verified)} verificados e ${fmt(Math.max(0, data.users.total - data.users.verified))} pendentes.`);
  verifiedRing.append(el('strong', '', `${verifiedPercent}%`), el('span', '', 'verificados'));
  const verificationRows = el('div', 'analytics-verification-rows');
  row(verificationRows, 'Verificados', fmt(data.users.verified));
  row(verificationRows, 'Pendentes', fmt(Math.max(0, data.users.total - data.users.verified)));
  verification.append(verifiedRing, verificationRows);

  const stats = el('div', 'analytics-stats');
  stats.append(
    analyticsStat('Novos cadastros · 12m', fmt(monthsTotal), usersScope, 'violet'),
    analyticsStat('Ativos · últimos 30 dias', fmt(data.users.active30), 'Contas com sessão recente', 'blue'),
    analyticsStat('Leads salvos no CRM', fmt(data.workspace.leads), workspaceScope, 'cyan'),
  );

  const pipeline = el('section', 'analytics-card analytics-card--pipeline');
  pipeline.setAttribute('aria-labelledby', 'analytics-pipeline-title');
  const pipelineHeader = el('div', 'analytics-card-head');
  const pipelineTitle = el('div');
  pipelineTitle.append(el('h2', '', 'Etapas do CRM'), el('p', '', `Distribuição dos leads ${workspaceScope}.`));
  pipelineTitle.querySelector('h2').id = 'analytics-pipeline-title';
  pipelineHeader.append(pipelineTitle, el('span', 'analytics-period-chip', `${fmt(leadsTotal)} leads`));
  pipeline.append(pipelineHeader);
  if (!orderedStages.length || !leadsTotal) {
    pipeline.append(el('p', 'chart-empty', 'Nenhum lead salvo nos espaços consultados.'));
  } else {
    const stageList = el('div', 'analytics-stage-list');
    orderedStages.forEach((item, index) => {
      const stage = el('div', 'analytics-stage');
      const label = el('div', 'analytics-stage-label');
      label.append(el('span', '', stageNames[item.key] || item.key), el('strong', '', fmt(item.count)));
      const track = el('div', 'analytics-stage-track');
      const fill = el('span', 'analytics-stage-fill');
      const percent = Math.round(item.count / leadsTotal * 100);
      fill.style.width = `${percent}%`;
      fill.style.setProperty('--stage-color', palette[index % palette.length]);
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', `${stageNames[item.key] || item.key}: ${fmt(item.count)} leads`);
      track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100'); track.setAttribute('aria-valuenow', String(percent));
      track.append(fill);
      stage.append(label, track);
      stageList.append(stage);
    });
    pipeline.append(stageList);
  }

  const activity = el('section', 'analytics-card analytics-card--activity');
  activity.setAttribute('aria-labelledby', 'analytics-activity-title');
  const activityTitle = el('h2', '', 'Atividade no CRM'); activityTitle.id = 'analytics-activity-title';
  activity.append(activityTitle, el('p', 'analytics-card-caption', `Acompanhamento dos leads ${workspaceScope}.`));
  const contactRate = el('div', 'analytics-contact-rate');
  contactRate.append(el('strong', '', leadsTotal ? `${contactedPercent}%` : '—'), el('span', '', 'dos leads marcados como contatados'));
  const contactTrack = el('div', 'analytics-contact-track');
  const contactFill = el('span', 'analytics-contact-fill'); contactFill.style.width = `${contactedPercent}%`;
  contactTrack.setAttribute('role', 'progressbar'); contactTrack.setAttribute('aria-label', 'Leads marcados como contatados');
  contactTrack.setAttribute('aria-valuemin', '0'); contactTrack.setAttribute('aria-valuemax', '100'); contactTrack.setAttribute('aria-valuenow', String(leadsTotal ? contactedPercent : 0));
  contactTrack.append(contactFill);
  const activityDetails = el('div', 'analytics-activity-details');
  row(activityDetails, 'Espaços de trabalho', `${fmt(data.workspace.workspaces)}${data.workspace.partial ? ` · ${fmt(data.workspace.sampled)} na amostra` : ''}`);
  row(activityDetails, 'Leads contatados', `${fmt(data.workspace.contacted)} de ${fmt(leadsTotal)}`);
  activity.append(contactRate, contactTrack, activityDetails);

  bento.append(registrations, verification, stats, pipeline, activity);
  content.append(bento);
}
function table(headers, rows) { const wrap = el('div', 'table-wrap'), t = el('table'), head = el('thead'), tr = el('tr'), body = el('tbody'); headers.forEach(h => { const th = el('th', '', h); th.scope = 'col'; tr.append(th); }); head.append(tr); for (const cells of rows) { const r = el('tr'); for (const cell of cells) { const td = el('td'); if (cell instanceof Node) td.append(cell); else td.textContent = cell; r.append(td); } body.append(r); } t.append(head, body); wrap.append(t); return wrap; }
function renderUsers(data) {
  const form = el('form', 'toolbar'), input = el('input'); input.type = 'email'; input.placeholder = 'Buscar pelo e-mail completo'; input.setAttribute('aria-label', 'E-mail completo do usuário'); input.autocomplete = 'email'; input.value = search; input.maxLength = 254;
  const button = el('button', 'secondary', 'Buscar'); button.type = 'submit'; const reset = el('button', 'secondary', 'Limpar'); reset.type = 'button'; reset.onclick = () => { search = ''; currentCursor = ''; previousCursors = []; loadView(); };
  form.setAttribute('role', 'search'); form.setAttribute('aria-label', 'Buscar usuários');
  form.append(input, button, reset); form.onsubmit = event => { event.preventDefault(); search = input.value.trim(); currentCursor = ''; previousCursors = []; loadView(); }; content.append(form);
  content.append(el('p', 'table-context', 'Busca pelo e-mail completo · cadastros mais recentes primeiro · 50 por página.'));
  if (!data.items.length) content.append(empty('Nenhum usuário encontrado', 'Confira o endereço completo ou limpe a busca.'));
  else content.append(table(['Usuário', 'Situação', 'Cadastro', 'Último login'], data.items.map(user => { const name = el('span', '', user.name || 'Sem nome'); name.append(el('small', '', user.email)); const status = el('span', `badge${user.disabled ? ' muted' : ''}`, user.disabled ? 'Desativado' : user.verified ? 'Verificado' : 'E-mail pendente'); return [name, status, date(user.createdAt), date(user.lastSignInAt)]; })));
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
function renderLogs(data) {
  content.append(el('div', 'notice', 'Últimas 100 consultas autorizadas. Tentativas negadas e falhas são registradas nos logs de execução da Vercel.'));
  if (!data.items.length) return content.append(empty('Nenhum registro ainda', 'As consultas ao painel passarão a aparecer aqui.'));
  content.append(table(['Data e hora', 'Consulta', 'Resultado'], data.items.map(item => [date(item.createdAt), labels[item.action?.split('.')[1]]?.[0] || 'Consulta administrativa', item.outcome === 'success' ? 'Autorizada' : 'Falha'])));
}
function skeleton(className = '') { const node = el('div', `skeleton ${className}`.trim()); node.setAttribute('aria-hidden', 'true'); return node; }
function showLoadingState() {
  if (view === 'overview') {
    const metrics = el('div', 'metrics');
    for (let index = 0; index < 3; index++) metrics.append(skeleton('skeleton--metric'));
    const details = el('section', 'panel'); details.setAttribute('aria-hidden', 'true'); details.append(skeleton('skeleton--table'));
    content.replaceChildren(metrics, skeleton('skeleton--billing'), details);
  } else if (view === 'analytics') {
    const bento = el('div', 'analytics-bento analytics-bento--loading'); bento.setAttribute('aria-hidden', 'true');
    const registrations = el('section', 'analytics-card analytics-card--trend'); registrations.append(skeleton('skeleton--chart'));
    const verification = el('section', 'analytics-card analytics-card--verification'); verification.append(skeleton('skeleton--metric'));
    const stats = el('div', 'analytics-stats');
    for (let index = 0; index < 3; index++) stats.append(skeleton('skeleton--metric'));
    const pipeline = el('section', 'analytics-card analytics-card--pipeline'); pipeline.append(skeleton('skeleton--chart'));
    const activity = el('section', 'analytics-card analytics-card--activity'); activity.append(skeleton('skeleton--metric'));
    bento.append(registrations, verification, stats, pipeline, activity);
    content.replaceChildren(bento);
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
    else content.append(empty('Pagamentos ainda não conectados', result.data.reason));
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
document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => { view = button.dataset.view; search = ''; currentCursor = ''; previousCursors = []; loadView({ focusHeading: true }); });
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', event => { if (event.persisted) loadView(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); else loadView(); });
$('#gate-message').textContent = 'Verificando a sessão segura…';
loadView();

