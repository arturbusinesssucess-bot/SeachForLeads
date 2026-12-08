import { getNeonAuth } from '../public/neon-auth-client.v1.js';

const WORKSPACE_URL = '/api/workspace';
const DEFAULT_WORKSPACE = Object.freeze({ leads: [] });

async function token() {
  const auth = await getNeonAuth();
  const session = await auth.getSession();
  const value = session?.data?.session?.token;
  if (typeof value !== 'string' || !value) throw new Error('workspace-auth-required');
  return value;
}

async function request(method = 'GET', body) {
  const accessToken = await token();
  const response = await fetch(WORKSPACE_URL, {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(12000),
    headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok && response.status !== 409) throw new Error(result.error || 'workspace-sync-failed');
  return { response, result };
}

export function watchWorkspace(_uid, receive, failed) {
  let stopped = false;
  let timer;
  let inFlight = false;
  let lastValue = '';
  const poll = async () => {
    if (stopped || document.hidden || inFlight) return schedule();
    inFlight = true;
    try {
      const { result } = await request();
      if (stopped) return;
      const data = result.data && typeof result.data === 'object' ? result.data : DEFAULT_WORKSPACE;
      const signature = JSON.stringify(data);
      if (signature !== lastValue) {
        lastValue = signature;
        receive(data);
      }
    } catch (error) {
      if (!stopped) failed?.(error);
    } finally {
      inFlight = false;
      schedule();
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    if (!stopped && !document.hidden) timer = window.setTimeout(poll, 4000);
  };
  const resume = () => { if (!document.hidden) { clearTimeout(timer); poll(); } };
  const restore = (event) => { if (event.persisted) resume(); };
  poll();
  window.addEventListener('online', resume);
  window.addEventListener('pageshow', restore);
  document.addEventListener('visibilitychange', resume);
  return () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener('online', resume);
    window.removeEventListener('pageshow', restore);
    document.removeEventListener('visibilitychange', resume);
  };
}

export async function updateWorkspace(_uid, change) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { result: current } = await request();
    const data = current.data && typeof current.data === 'object' ? current.data : DEFAULT_WORKSPACE;
    const patch = change(data);
    if (!patch) return data;
    const { response, result } = await request('PATCH', { version: current.version || 0, patch });
    if (response.status === 409) continue;
    return result.data;
  }
  throw new Error('workspace-conflict-retry');
}
