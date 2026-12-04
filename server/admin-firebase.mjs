import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { AdminError } from './admin-auth.mjs';

export function adminServices(env = process.env) {
  if (!env.FIREBASE_ADMIN_SERVICE_ACCOUNT || env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST) throw new AdminError(503, 'ADMIN_NOT_CONFIGURED');
  let credentials;
  try {
    credentials = JSON.parse(env.FIREBASE_ADMIN_SERVICE_ACCOUNT);
    if (credentials.project_id !== 'seachforleads' || !credentials.private_key || !credentials.client_email) throw new Error();
  } catch { throw new AdminError(503, 'ADMIN_NOT_CONFIGURED'); }
  const app = getApps().find(app => app.name === 'sfl-admin-server') || initializeApp({
    credential: cert(credentials), projectId: 'seachforleads',
  }, 'sfl-admin-server');
  return { auth: getAuth(app), db: getFirestore(app) };
}
