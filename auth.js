import { getNeonAuth } from './public/neon-auth-client.v1.js';

const form = document.querySelector('#auth-form');
const title = document.querySelector('#auth-title');
const copy = document.querySelector('#auth-copy');
const submit = document.querySelector('#auth-submit');
const submitLabel = submit.querySelector('[data-auth-submit-label]');
const message = document.querySelector('#auth-message');
const passwordInput = document.querySelector('#auth-password');
const passwordToggle = document.querySelector('#auth-password-toggle');
const googleButton = document.querySelector('#auth-google');
const modeToggle = document.querySelector('#auth-mode-toggle');
const modeCaption = document.querySelector('#auth-mode-caption');
const tabs = [...document.querySelectorAll('.auth-tab[data-auth-mode]')];
const signupFields = [...document.querySelectorAll('[data-signup-only]')];
const loginFields = [...document.querySelectorAll('[data-login-only]')];
const planNames = ['Start', 'Reach', 'Expansion'];
const authParams = new URLSearchParams(window.location.search);
const requestedPlan = planNames.includes(authParams.get('plan')) ? authParams.get('plan') : null;
let mode = authParams.get('mode') === 'signup' || requestedPlan ? 'signup' : 'login';
let auth = null;
const trialRequested = requestedPlan === 'Reach' && authParams.get('trial') === 'Reach';
const appDestination = requestedPlan
  ? `/app/?selectedPlan=${encodeURIComponent(requestedPlan)}${trialRequested ? '&startTrial=Reach' : ''}`
  : '/app/';
if (requestedPlan) {
  try { sessionStorage.setItem('sfl:pending-plan', requestedPlan); } catch { /* URL intent still works for this visit. */ }
}
if (trialRequested) {
  try { sessionStorage.setItem('sfl:pending-reach-trial', String(Date.now())); } catch { /* URL intent still works for this visit. */ }
}
function setMessage(text = '', type = '') {
  message.textContent = text;
  message.dataset.type = type;
}

function setMode(nextMode) {
  mode = nextMode;
  const signup = mode === 'signup';
  tabs.forEach((tab) => {
    const active = tab.dataset.authMode === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  signupFields.forEach((field) => {
    field.hidden = !signup;
    field.querySelector('input')?.toggleAttribute('required', signup);
  });
  loginFields.forEach((field) => { field.hidden = signup; });
  passwordInput.autocomplete = signup ? 'new-password' : 'current-password';
  title.textContent = signup ? 'Crie seu acesso ao radar.' : 'Volte para o radar.';
  copy.textContent = signup
    ? requestedPlan === 'Reach' ? 'Crie sua conta para ativar os 14 dias grátis do Reach.'
      : requestedPlan ? `Crie sua conta para continuar com o plano ${requestedPlan}.`
        : 'Comece seus 14 dias grátis e desbloqueie a análise completa.'
    : requestedPlan ? `Entre para continuar com o plano ${requestedPlan}.` : 'Entre para continuar sua busca de leads.';
  submitLabel.textContent = signup ? 'Criar conta' : 'Entrar';
  modeCaption.textContent = signup ? 'Já tem uma conta?' : 'Ainda não tem conta?';
  modeToggle.textContent = signup ? 'Entrar' : 'Comece grátis';
  setMessage('');
}

function authErrorMessage(error) {
  const code = error?.code || error?.message || '';
  const messages = {
    USER_ALREADY_EXISTS: 'Este e-mail já possui uma conta. Tente entrar.',
    INVALID_EMAIL_OR_PASSWORD: 'E-mail ou senha incorretos.',
    INVALID_EMAIL: 'Confira o formato do e-mail.',
    PASSWORD_TOO_SHORT: 'Use uma senha com pelo menos 8 caracteres.',
    TOO_MANY_REQUESTS: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
    SOCIAL_ACCOUNT_ALREADY_LINKED: 'Esta conta já está conectada por outro método.',
    NEON_AUTH_NOT_CONFIGURED: 'O Neon Auth ainda não está configurado no servidor.',
  };
  if (code === 'NEON_AUTH_NOT_CONFIGURED') return messages[code];
  if (String(error?.message || '').includes('fetch')) return 'Não foi possível conectar ao Neon Auth. Verifique sua conexão e tente novamente.';
  return messages[code] || 'Não foi possível concluir o acesso agora. Tente novamente.';
}

tabs.forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.authMode)));
modeToggle.addEventListener('click', () => setMode(mode === 'login' ? 'signup' : 'login'));
setMode(mode);

try {
  auth = await getNeonAuth();
  const current = await auth.getSession();
  if (current?.data?.session && current?.data?.user) window.location.replace(appDestination);
} catch (error) {
  setMessage(authErrorMessage(error), 'error');
}

passwordToggle.addEventListener('click', () => {
  const isVisible = passwordInput.type === 'text';
  passwordInput.type = isVisible ? 'password' : 'text';
  passwordToggle.setAttribute('aria-pressed', String(!isVisible));
  passwordToggle.setAttribute('aria-label', isVisible ? 'Mostrar senha' : 'Ocultar senha');
});

googleButton.addEventListener('click', async () => {
  if (!auth) { setMessage('O Neon Auth não está conectado. Tente novamente mais tarde.', 'error'); return; }
  googleButton.disabled = true;
  setMessage('Conectando com o Google…');
  try {
    await auth.signIn.social({ provider: 'google', callbackURL: `${window.location.origin}${appDestination}` });
  } catch (error) {
    setMessage(authErrorMessage(error), 'error');
    googleButton.disabled = false;
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!auth) { setMessage('O Neon Auth não está conectado. Tente novamente mais tarde.', 'error'); return; }
  const email = document.querySelector('#auth-email').value.trim();
  const password = passwordInput.value;
  const name = document.querySelector('#auth-name').value.trim();
  const confirmation = document.querySelector('#auth-confirm').value;
  if (mode === 'signup' && password !== confirmation) { setMessage('As senhas não conferem.', 'error'); return; }
  submit.disabled = true;
  setMessage('Verificando seu acesso…');
  try {
    if (mode === 'signup') await auth.signUp.email({ email, password, name: name || email.split('@')[0] });
    else await auth.signIn.email({ email, password, rememberMe: true });
    setMessage('Acesso liberado. Abrindo seu radar…', 'success');
    window.setTimeout(() => { window.location.href = appDestination; }, 350);
  } catch (error) {
    setMessage(authErrorMessage(error), 'error');
  } finally {
    submit.disabled = false;
  }
});

