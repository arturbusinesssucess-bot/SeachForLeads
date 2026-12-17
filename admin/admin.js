import { setAvatarGradient } from "/public/user-avatar.v1.js?v=avatar-gradients-20261207";
const $ = selector => document.querySelector(selector);
const content = $('#content');
const labels = { overview: ['Dashboard', 'Como o SearchForLeads está indo.'], users: ['Usuários', 'Contas cadastradas e últimos acessos ao SearchForLeads.'], sales: ['Vendas mensais', 'Pagamentos confirmados pela Cakto.'], analytics: ['Analytics', 'Cadastros dos últimos 12 meses e distribuição dos leads por etapa no CRM.'], logs: ['Logs de acesso', 'Histórico das consultas realizadas nesta administração.'] , feedback: ['Feedback dos usuários', 'Opiniões e relatos enviados pelo app.']};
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
const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(Number(value) || 0);
const stageNames = { new: 'Novos', qualified: 'Qualificados', contacted: 'Primeiro contato', responded: 'Em conversa', won: 'Fechado', lost: 'Perdido' };
const stageOrder = Object.keys(stageNames);
function icon(name) {
  const svg = svgElement('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(svgElement('use', { href: `/public/app-icons/sprite.svg?v=heroicons-1#${name}` }));
  return svg;
}
function card(title, iconName, description = '', wide = false) {
  const node = el('section', `ad-card${wide ? ' ad-card--wide' : ''}`);
  const head = el('header', 'ad-head'), badge = el('span', 'ad-icon'), copy = el('div');
  badge.append(icon(iconName));
  copy.append(el('h2', '', title));
  if (description) copy.append(el('p', '', description));
  head.append(badge, copy); node.append(head);
  return node;
}
function stat(label, value, note, iconName) {
  const node = card(label, iconName);
  node.classList.add('ad-stat');
  node.append(el('strong', 'ad-number', value), el('p', 'ad-note', note));
  return node;
}
function monthName(value) {
  const [year, month] = String(value).split('-').map(Number);
  const text = new Date(year, month - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1);
}
function columns(months, key, format, emptyText) {
  if (!months.some(item => Number(item[key]) > 0)) return el('p', 'ad-empty', emptyText);
  const max = Math.max(...months.map(item => Number(item[key]) || 0));
  const node = el('div', 'ad-columns'); node.setAttribute('role', 'list');
  months.forEach(item => {
    const value = Number(item[key]) || 0;
    const column = el('div', 'ad-column'); column.setAttribute('role', 'listitem');
    column.setAttribute('aria-label', `${monthName(item.month)}: ${format(value)}`);
    column.title = `${monthName(item.month)}: ${format(value)}`;
    const track = el('div', 'ad-column-track'), fill = el('i');
    fill.style.height = `${value ? Math.max(8, value / max * 100) : 0}%`;
    track.append(fill); column.append(track, el('span', '', monthName(item.month))); node.append(column);
  });
  return node;
}
function donut(part, total, caption, labels) {
  const percent = total ? Math.round(part / total * 100) : 0;
  const wrap = el('div', 'ad-donut');
  const ring = el('div', 'ad-ring'); ring.setAttribute('role', 'img'); ring.setAttribute('aria-label', `${percent}% ${caption}`);
  const svg = svgElement('svg', { viewBox: '0 0 110 110', 'aria-hidden': 'true' });
  const defs = svgElement('defs');
  const hatch = svgElement('pattern', { id: 'ad-hatch', width: 3.6, height: 3.6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
  hatch.append(svgElement('rect', { width: 1.7, height: 3.6, fill: '#f6f6f7' })); defs.append(hatch); svg.append(defs);
  const radius = 44, pad = 11.5 / radius, turn = 2 * Math.PI;
  const point = at => `${(55 + radius * Math.cos(at)).toFixed(3)} ${(55 + radius * Math.sin(at)).toFixed(3)}`;
  const arc = (from, to, stroke) => {
    const a = from + pad, b = to - pad;
    const d = b - a < .001 ? `M ${point((from + to) / 2)} L ${point((from + to) / 2)}` : `M ${point(a)} A ${radius} ${radius} 0 ${b - a > Math.PI ? 1 : 0} 1 ${point(b)}`;
    svg.append(svgElement('path', { d, fill: 'none', stroke, 'stroke-width': 18, 'stroke-linecap': 'round' }));
  };
  const full = stroke => svg.append(svgElement('circle', { cx: 55, cy: 55, r: radius, fill: 'none', stroke, 'stroke-width': 18 }));
  if (percent <= 0) full('url(#ad-hatch)');
  else if (percent >= 100) full('#22c05a');
  else {
    const split = Math.min(turn - 2 * pad, Math.max(2 * pad, part / total * turn));
    arc(split, turn, 'url(#ad-hatch)'); arc(0, split, '#22c05a');
  }
  ring.append(svg, el('strong', '', `${percent}%`), el('small', '', caption));
  const legend = el('ul', 'ad-legend');
  [[labels[0], part, ''], [labels[1], Math.max(0, total - part), ' ad-dot--rest']].forEach(([label, value, extra]) => {
    const item = el('li'); item.append(el('i', `ad-dot${extra}`), el('span', '', label), el('strong', '', fmt(value))); legend.append(item);
  });
  wrap.append(ring, legend);
  return wrap;
}
function orderedStages(stages) {
  const rank = key => stageOrder.includes(key) ? stageOrder.indexOf(key) : stageOrder.length;
  return [...stages].sort((a, b) => rank(a.key) - rank(b.key));
}
function stageBars(stages) {
  if (!stages.length) return el('p', 'ad-empty', 'Ainda não há leads nas etapas do CRM.');
  const max = Math.max(1, ...stages.map(item => Number(item.count) || 0));
  const node = el('div', 'ad-bars');
  orderedStages(stages).forEach(item => {
    const bar = el('div', 'ad-bar'), caption = el('div'), track = el('span'), fill = el('i');
    caption.append(el('span', '', stageNames[item.key] || item.key || 'Sem etapa'), el('strong', '', fmt(item.count || 0)));
    fill.style.width = `${(Number(item.count) || 0) / max * 100}%`;
    track.append(fill); bar.append(caption, track); node.append(bar);
  });
  return node;
}
function renderDashboard(data) {
  const users = data.users || {}, workspace = data.workspace || {}, billing = data.billing || {};
  const grid = el('div', 'ad-grid');
  grid.append(
    stat('Receita', billing.available ? money(billing.revenue) : '—', billing.available ? `${fmt(billing.paidOrders || 0)} pagamentos aprovados` : 'Cakto ainda não sincronizou', 'payment-card'),
    stat('Assinaturas ativas', billing.available ? fmt(billing.activeSubscriptions || 0) : '—', billing.available ? `${fmt(billing.webhookEvents || 0)} eventos recebidos da Cakto` : 'Cakto ainda não sincronizou', 'star'),
    stat('Contas', fmt(users.total || 0), `${fmt(users.active30 || 0)} ativas nos últimos 30 dias`, 'account'),
    stat('Leads salvos', fmt(workspace.leads || 0), `em ${fmt(workspace.workspaces || 0)} espaços de trabalho`, 'crm'),
  );
  const signups = card('Novos cadastros', 'analytics', users.partial ? 'Últimos 12 meses, amostra das contas' : 'Últimos 12 meses', true);
  signups.append(columns(users.months || [], 'count', value => `${fmt(value)} cadastros`, 'Sem cadastros neste período.'));
  const contact = card('Leads contatados', 'phone', workspace.partial ? 'Amostra dos espaços' : 'De todos os leads salvos', true);
  contact.classList.remove('ad-card--wide');
  contact.classList.add('ad-card--side');
  contact.append(donut(workspace.contacted || 0, workspace.leads || 0, 'dos leads', ['Contatados', 'Sem contato']));
  const revenue = card('Receita mensal', 'payment-card', 'Pagamentos aprovados, últimos 12 meses', true);
  revenue.append(columns(billing.months || [], 'revenue', money, 'Nenhuma venda aprovada ainda.'));
  const stages = card('Leads por etapa', 'pipeline', 'Onde os leads estão agora', true);
  stages.classList.remove('ad-card--wide');
  stages.classList.add('ad-card--side');
  stages.append(stageBars(Array.isArray(workspace.stages) ? workspace.stages : []));
  const recent = card('Atividade recente', 'clock', 'Últimas consultas nesta administração');
  recent.classList.add('ad-card--full');
  const activity = Array.isArray(data.activity) ? data.activity : [];
  if (!activity.length) recent.append(el('p', 'ad-empty', 'As ações recentes aparecerão aqui.'));
  activity.slice(0, 4).forEach(item => {
    const line = el('div', 'ad-row');
    const ok = item.outcome === 'success';
    line.append(el('strong', '', labels[item.action?.split('.')[1]]?.[0] || 'Consulta administrativa'), el('time', '', date(item.createdAt)), el('span', `badge ${ok ? 'admin-badge--verified' : 'admin-badge--pending'}`, ok ? 'Autorizado' : 'Falha'));
    recent.append(line);
  });
  grid.append(signups, contact, revenue, stages, recent);
  content.append(grid);
}
function renderAnalytics(data) {
  const users = data.users, workspace = data.workspace;
  const grid = el('div', 'ad-grid');
  grid.append(
    stat('Novos cadastros', fmt(users.months.reduce((total, item) => total + item.count, 0)), 'nos últimos 12 meses', 'add'),
    stat('Ativos em 30 dias', fmt(users.active30), `${users.total ? Math.round(users.active30 / users.total * 100) : 0}% das contas`, 'clock'),
    stat('E-mails verificados', fmt(users.verified), `de ${fmt(users.total)} contas`, 'check'),
    stat('Contas desativadas', fmt(users.disabled), users.partial ? 'na amostra de até 5.000 contas' : 'na base inteira', 'security'),
  );
  const growth = card('Crescimento', 'analytics', 'Novas contas por mês', true);
  const periods = el('div', 'ad-seg'); periods.setAttribute('role', 'group'); periods.setAttribute('aria-label', 'Período do gráfico');
  const chart = el('div', 'ad-chart');
  const draw = count => chart.replaceChildren(columns(users.months.slice(-count), 'count', value => `${fmt(value)} cadastros`, 'Sem cadastros neste período.'));
  [[3, '3 meses'], [6, '6 meses'], [12, '12 meses']].forEach(([count, label]) => {
    const button = el('button', '', label); button.type = 'button'; button.setAttribute('aria-pressed', String(count === 12));
    button.onclick = () => { periods.querySelectorAll('button').forEach(other => other.setAttribute('aria-pressed', String(other === button))); draw(count); };
    periods.append(button);
  });
  draw(12);
  growth.append(periods, chart);
  const verified = card('Contas verificadas', 'check', 'E-mail confirmado');
  verified.classList.add('ad-card--side');
  verified.append(donut(users.verified, users.total, 'das contas', ['Verificadas', 'Não verificadas']));
  const stages = card('Etapas do CRM', 'pipeline', workspace.partial ? `Amostra de ${fmt(workspace.sampled)} espaços` : 'Todos os espaços de trabalho', true);
  stages.append(stageBars(workspace.stages));
  const contact = card('Leads contatados', 'phone', `${fmt(workspace.leads)} leads salvos`);
  contact.classList.add('ad-card--side');
  contact.append(donut(workspace.contacted || 0, workspace.leads || 0, 'dos leads', ['Contatados', 'Sem contato']));
  grid.append(growth, verified, stages, contact);
  content.append(grid);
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
  if (view === 'overview' || view === 'analytics') {
    const grid = el('div', 'ad-grid');
    for (let index = 0; index < 4; index++) grid.append(skeleton('ad-skeleton'));
    grid.append(skeleton('ad-skeleton ad-card--full ad-skeleton--tall'));
    content.replaceChildren(grid);
  } else if (view === 'users') {
    content.replaceChildren(skeleton('skeleton--toolbar'), skeleton('skeleton--table'));
  } else {
    content.replaceChildren(skeleton('skeleton--table'));
  }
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
      if (response.status === 401 && renewViaApp()) return;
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
    clearTimeout(expiryTimer); expiryTimer = setTimeout(() => { if (!renewViaApp()) gate('Sua sessão de administração expirou. Volte às Configurações do app e abra o admin novamente.'); }, 14 * 60 * 1000);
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


