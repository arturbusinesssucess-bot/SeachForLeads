import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { doc, getDoc, getFirestore } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { firebaseConfig } from '../firebase-config.js';

let legacyApp;
function currentLegacyUser(auth) {
  return new Promise((resolve) => {
    let done = false;
    let stop = () => {};
    const finish = (user) => {
      if (done) return;
      done = true;
      stop();
      resolve(user || null);
    };
    const timeout = window.setTimeout(() => finish(null), 2200);
    stop = onAuthStateChanged(auth, (user) => { window.clearTimeout(timeout); finish(user); }, () => { window.clearTimeout(timeout); finish(null); });
  });
}

function withTimeout(promise, milliseconds, label) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = window.setTimeout(() => reject(new Error(label + ' demorou demais.')), milliseconds);
    }),
  ]).finally(() => window.clearTimeout(timer));
}

export async function migrateLegacyWorkspace(authClient, neonUser) {
  if (!neonUser?.email || !neonUser.emailVerified) return false;
  const marker = `sfl:neon-migrated:${neonUser.uid}`;
  if (localStorage.getItem(marker) === '1') return false;
  const checked = `sfl:neon-migration-check:${neonUser.uid}`;
  const lastCheck = Number(localStorage.getItem(checked));
  if (Number.isFinite(lastCheck) && Date.now() - lastCheck < 86_400_000) return false;
  try {
    // Reuse the default Firebase auth storage to detect an existing legacy session.
    legacyApp ||= initializeApp(firebaseConfig);
    const legacyAuth = getAuth(legacyApp);
    const legacyUser = await currentLegacyUser(legacyAuth);
    if (!legacyUser?.email || legacyUser.email.toLowerCase() !== neonUser.email.toLowerCase()) {
      localStorage.setItem(checked, String(Date.now()));
      return false;
    }
    const snapshot = await withTimeout(
      getDoc(doc(getFirestore(legacyApp), 'sflWorkspaces', legacyUser.uid)),
      4500,
      'A leitura do espaço antigo',
    );
    if (!snapshot.exists()) {
      localStorage.setItem(checked, String(Date.now()));
      return false;
    }
    const session = await withTimeout(authClient.getSession(), 2500, 'A leitura da sessão');
    const token = session?.data?.session?.token;
    if (!token) return false;
    const controller = new AbortController();
    const importTimeout = window.setTimeout(() => controller.abort(), 5000);
    let response;
    try {
      response = await fetch('/api/workspace-import', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: neonUser.email, workspace: snapshot.data() }),
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(importTimeout);
    }
    if (!response.ok) return false;
    const result = await response.json().catch(() => ({}));
    if (result.imported || result.alreadyPresent) {
      localStorage.setItem(marker, '1');
      localStorage.removeItem(checked);
    }
    return result.imported === true;
  } catch { return false; }
}
