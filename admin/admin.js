import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, setPersistence, browserSessionPersistence, signInWithPopup, reauthenticateWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { firebaseConfig } from '../firebase-config.js';

const auth = getAuth(initializeApp(firebaseConfig, 'sfl-admin'));
const $ = selector => document.querySelector(selector);
const content = $('#content');
const labels = { overview: ['Dashboard', 'Uma visão do seu produto, com dados reais da plataforma.'], users: ['Usuários', 'Contas cadastradas e últimos acessos ao SearchForLeads.'], sales: ['Vendas mensais', 'Acompanhe os pagamentos confirmados e a receita do produto.'], analytics: ['Analytics', 'Cadastros, acessos e uso do CRM.'], logs: ['Logs de acesso', 'Histórico das consultas realizadas nesta administração.'] };
let view = 'overview', controller, generation = 0, expiryTimer, nextCursor = null, currentCursor = '', search = '';
const fmt = value => new Intl.NumberFormat('pt-BR').format(value);
const date = value => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value)) : '—';
function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
function clear() { controller?.abort(); generation++; clearTimeout(expiryTimer); content.replaceChildren(); $('#owner-email').textContent = ''; $('#updated-at').textContent = ''; $('#dashboard').hidden = true; }
function gate(message, reauth = false) { clear(); $('#gate').hidden = false; $('#gate-message').textContent = message; $('#gate-sign-out').hidden = !auth.currentUser; $('#sign-in .app-button-label').textContent = reauth ? 'Confirmar acesso com Google' : 'Entrar com Google'; }
function metric(label, value, note) { const node = el('article', 'metric'); node.append(el('p', 'metric-label', label), el('strong', 'metric-value', value), el('p', 'metric-note', note)); return node; }
function panel(title, description) { const node = el('section', 'panel'); node.append(el('h2', '', title)); if (description) node.append(el('p', '', description)); return node; }
function row(parent, label, value) { const node = el('div', 'detail-row'); node.append(el('span', '', label), el('strong', '', value)); parent.append(node); }
function empty(title, message) { const node = panel(title, message); node.classList.add('empty'); return node; }
function chart(months) { const node = el('div', 'chart'); node.setAttribute('aria-label', 'Cadastros por mês'); const max = Math.max(1, ...months.map(item => item.count)); for (const item of months) { const col = el('div', 'chart-column'); const bar = el('div', 'chart-bar'); bar.style.height = `${Math.max(1, item.count / max * 155)}px`; col.append(el('span', 'chart-count', fmt(item.count)), bar, el('span', 'chart-label', item.month.slice(5) + '/' + item.month.slice(2, 4))); node.append(col); } return node; }
function renderSummary(data) {
  if (data.users.partial || data.workspace.partial) content.append(el('div', 'notice', `Amostra de ${fmt(data.users.total)} usuários e ${fmt(data.workspace.sampled)} espaços de trabalho. Os indicadores abaixo representam essa amostra.`));
  const metrics = el('div', 'metrics'); metrics.append(metric('Contas cadastradas', fmt(data.users.total), data.users.partial ? 'Amostra de até 5.000 contas' : 'Total no Firebase Authentication'), metric('Login nos últimos 30 dias', fmt(data.users.active30), 'Baseado no último login registrado'), metric('Leads salvos no CRM', fmt(data.workspace.leads), `Em ${fmt(data.workspace.sampled)} espaços consultados`), metric('Receita mensal', '—', 'Aguardando sincronização de pagamentos')); content.append(metrics);
  const grid = el('div', 'grid-two'); const registrations = panel('Novos cadastros', 'Contas criadas nos últimos 12 meses · horário de Brasília'); registrations.append(chart(data.users.months)); const health = panel('Sua base de usuários', 'Estado atual das contas cadastradas.'); row(health, 'E-mail verificado', fmt(data.users.verified)); row(health, 'Contas desativadas', fmt(data.users.disabled)); row(health, 'Espaços de trabalho', fmt(data.workspace.workspaces)); row(health, 'Leads marcados como contatados', fmt(data.workspace.contacted)); grid.append(registrations, health); content.append(grid);
  if (view === 'analytics') {
    const pipeline = panel('Distribuição no CRM', 'Etapas registradas pelos usuários. Negócios ganhos no CRM não representam vendas de assinaturas.');
    const stageNames = { new: 'Novo', qualified: 'Qualificado', contacted: 'Primeiro contato', responded: 'Em conversa', won: 'Fechado', lost: 'Perdido' };
    if (!data.workspace.stages.length) pipeline.append(el('p', '', 'Nenhum lead salvo nos espaços consultados.'));
    for (const item of data.workspace.stages) row(pipeline, stageNames[item.key] || 'Etapa personalizada', fmt(item.count)); content.append(pipeline);
  } else content.append(el('div', 'notice', data.billing.reason));
}
function table(headers, rows) { const wrap = el('div', 'table-wrap'), t = el('table'), head = el('thead'), tr = el('tr'), body = el('tbody'); headers.forEach(h => { const th = el('th', '', h); th.scope = 'col'; tr.append(th); }); head.append(tr); for (const cells of rows) { const r = el('tr'); for (const cell of cells) { const td = el('td'); if (cell instanceof Node) td.append(cell); else td.textContent = cell; r.append(td); } body.append(r); } t.append(head, body); wrap.append(t); return wrap; }
function renderUsers(data) {
  const form = el('form', 'toolbar'), input = el('input'); input.type = 'email'; input.placeholder = 'Buscar pelo e-mail completo'; input.setAttribute('aria-label', 'E-mail completo do usuário'); input.value = search; input.maxLength = 254;
  const button = el('button', 'secondary', 'Buscar'); button.type = 'submit'; const reset = el('button', 'secondary', 'Limpar'); reset.type = 'button'; reset.onclick = () => { search = ''; currentCursor = ''; loadView(); };
  form.append(input, button, reset); form.onsubmit = event => { event.preventDefault(); search = input.value.trim(); currentCursor = ''; loadView(); }; content.append(form);
  if (!data.items.length) content.append(empty('Nenhum usuário encontrado', 'Confira o endereço completo ou limpe a busca.'));
  else content.append(table(['Usuário', 'Situação', 'Cadastro', 'Último login'], data.items.map(user => { const name = el('span', '', user.name || 'Sem nome'); name.append(el('small', '', user.email)); const status = el('span', `badge${user.disabled ? ' muted' : ''}`, user.disabled ? 'Desativado' : user.verified ? 'Verificado' : 'E-mail pendente'); return [name, status, date(user.createdAt), date(user.lastSignInAt)]; })));
  nextCursor = data.nextCursor; const pages = el('div', 'pagination'); if (currentCursor) { const first = el('button', 'secondary', 'Primeira página'); first.onclick = () => { currentCursor = ''; loadView(); }; pages.append(first); } if (nextCursor) { const next = el('button', 'secondary', 'Próximos 50'); next.onclick = () => { currentCursor = nextCursor; loadView(); }; pages.append(next); } content.append(pages);
}
function renderLogs(data) {
  content.append(el('div', 'notice', 'Últimas 100 consultas autorizadas. Tentativas negadas e falhas são registradas nos logs de execução da Vercel.'));
  if (!data.items.length) return content.append(empty('Nenhum registro ainda', 'As consultas ao painel passarão a aparecer aqui.'));
  content.append(table(['Data e hora', 'Consulta', 'Resultado'], data.items.map(item => [date(item.createdAt), labels[item.action?.split('.')[1]]?.[0] || 'Consulta administrativa', item.outcome === 'success' ? 'Autorizada' : 'Falha'])));
}
async function loadView() {
  if (!auth.currentUser) return gate('Entre com a conta Google autorizada.');
  controller?.abort(); controller = new AbortController(); const id = ++generation;
  $('#page-title').textContent = labels[view][0]; $('#page-description').textContent = labels[view][1]; $('#page-status').textContent = 'Consultando dados…'; $('#refresh').disabled = true; content.setAttribute('aria-busy', 'true');
  content.replaceChildren(el('div', 'skeleton'), el('div', 'skeleton skeleton-tall'));
  document.querySelectorAll('[data-view]').forEach(button => { if (button.dataset.view === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); });
  try {
    const user = auth.currentUser; const token = await user.getIdTokenResult();
    const params = new URLSearchParams({ view }); if (view === 'users') { if (search) params.set('q', search); if (currentCursor) params.set('cursor', currentCursor); }
    const response = await fetch(`/api/admin?${params}`, { headers: { Authorization: `Bearer ${token.token}` }, cache: 'no-store', signal: controller.signal });
    if (id !== generation) return;
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      const messages = { 401: 'Sua sessão expirou. Entre novamente.', 403: 'Esta conta não tem acesso à administração.', 428: 'Confirme novamente sua identidade para continuar.', 503: 'A administração ainda precisa da configuração de servidor do Firebase. O acesso permanece bloqueado.' };
      if (response.status === 503 && failure.error !== 'ADMIN_NOT_CONFIGURED') messages[503] = 'A administração está temporariamente indisponível. Tente novamente em instantes.';
      if ([401, 403, 428, 503].includes(response.status)) return gate(messages[response.status], response.status === 428);
      throw new Error('Não foi possível consultar os dados. Tente atualizar.');
    }
    const result = await response.json(); if (id !== generation) return;
    $('#gate').hidden = true; $('#dashboard').hidden = false; $('#owner-email').textContent = result.actor.email; content.replaceChildren();
    if (view === 'overview' || view === 'analytics') renderSummary(result.data);
    else if (view === 'users') renderUsers(result.data);
    else if (view === 'logs') renderLogs(result.data);
    else content.append(empty('Pagamentos ainda não conectados', result.data.reason));
    $('#page-status').textContent = ''; $('#updated-at').textContent = `Atualizado em ${date(result.generatedAt)}`;
    clearTimeout(expiryTimer); const remaining = Date.parse(token.authTime) + 15 * 60000 - Date.now();
    expiryTimer = setTimeout(() => gate('Confirme novamente sua identidade para continuar.', true), Math.max(0, remaining));
  } catch (error) {
    if (error.name === 'AbortError' || id !== generation) return;
    if ($('#dashboard').hidden) gate('Não foi possível verificar o acesso. Tente novamente.');
    else { content.replaceChildren(empty('Não foi possível carregar', 'Atualize os dados para tentar novamente.')); $('#page-status').textContent = 'Falha na consulta.'; }
  } finally { if (id === generation) { content.setAttribute('aria-busy', 'false'); $('#refresh').disabled = false; } }
}
$('#sign-in').onclick = async () => {
  $('#sign-in').disabled = true;
  try {
    const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' });
    if (auth.currentUser) { await reauthenticateWithPopup(auth.currentUser, provider); await loadView(); }
    else await signInWithPopup(auth, provider);
  } catch { $('#gate-message').textContent = 'O login não foi concluído. Permita a janela do Google e tente novamente.'; }
  finally { $('#sign-in').disabled = false; }
};
async function exit() { gate('Entre com a conta Google autorizada para acessar a administração.'); await signOut(auth); }
$('#sign-out').onclick = exit; $('#gate-sign-out').onclick = exit; $('#refresh').onclick = loadView;
document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => { view = button.dataset.view; search = ''; currentCursor = ''; loadView(); });
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', event => { if (event.persisted) loadView(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); else if (auth.currentUser) loadView(); });
try { await setPersistence(auth, browserSessionPersistence); onAuthStateChanged(auth, user => { clear(); if (user) { $('#gate-message').textContent = 'Verificando sua permissão…'; loadView(); } else gate('Entre com a conta Google autorizada para acessar a administração.'); }); }
catch { gate('Não foi possível iniciar o login. Verifique a conexão e atualize a página.'); }
