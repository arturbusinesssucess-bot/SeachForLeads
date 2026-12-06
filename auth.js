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
const progress = document.querySelector('#auth-progress');
const progressLabel = document.querySelector('#auth-progress-label');
const tabs = [...document.querySelectorAll('.auth-tab[data-auth-mode]')];
const signupFields = [...document.querySelectorAll('[data-signup-only]')];
const loginFields = [...document.querySelectorAll('[data-login-only]')];
let mode = new URLSearchParams(window.location.search).get('mode') === 'signup' ? 'signup' : 'login';
let auth = null;
let progressTimer = 0;

function showProgress(text) {
  window.clearTimeout(progressTimer);
  progressTimer = window.setTimeout(() => {
    progressLabel.textContent = text;
    progress.hidden = false;
  }, 220);
}
function hideProgress() {
  window.clearTimeout(progressTimer);
  progress.hidden = true;
  progressLabel.textContent = '';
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
  copy.textContent = signup ? 'Comece seus 14 dias grátis e desbloqueie a análise completa.' : 'Entre para continuar sua busca de leads.';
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
  showProgress('Verificando sua sessão…');
  auth = await getNeonAuth();
  const current = await auth.getSession();
  hideProgress();
  if (current?.data?.session && current?.data?.user) window.location.replace('/app/');
} catch (error) {
  hideProgress();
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
  showProgress('Conectando com o Google…');
  setMessage('Conectando com o Google…');
  try {
    await auth.signIn.social({ provider: 'google', callbackURL: `${window.location.origin}/app/` });
  } catch (error) {
    hideProgress();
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
  showProgress('Verificando seu acesso…');
  setMessage('Verificando seu acesso…');
  try {
    if (mode === 'signup') await auth.signUp.email({ email, password, name: name || email.split('@')[0] });
    else await auth.signIn.email({ email, password, rememberMe: true });
    setMessage('Acesso liberado. Abrindo seu radar…', 'success');
    window.clearTimeout(progressTimer);
    progressLabel.textContent = 'Acesso liberado. Abrindo seu radar…';
    progress.hidden = false;
    window.setTimeout(() => { window.location.href = '/app/'; }, 350);
  } catch (error) {
    hideProgress();
    setMessage(authErrorMessage(error), 'error');
  } finally {
    submit.disabled = false;
  }
});

