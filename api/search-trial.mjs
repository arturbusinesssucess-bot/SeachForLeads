import { readLeadContact } from '../shared/lead-contact.mjs';
import { verifyNeonToken } from '../server/neon-auth.mjs';
import { AdminError } from '../server/admin-auth.mjs';
import { readJsonLimited } from '../server/request-body.mjs';
import { ensureCaktoSchema, getAccountPlan, reserveSearchUsage, adjustSearchUsage } from '../server/cakto-billing.mjs';
import { ensureNeonSchema, neonSql } from '../server/neon-db.mjs';
import { fetchQuantity, rememberSeen, withoutSeen } from '../server/search-seen.mjs';

const maxSearchQuantity = 900;
const states = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));

function validText(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function readCriteria(input, planLimit) {
  if (!input || !validText(input.niche, 100) || !states.has(input.state) || !validText(input.stateName, 45)
    || !Number.isInteger(planLimit) || planLimit < 1 || !Number.isInteger(input.quantity)
    || input.quantity < 1 || input.quantity > Math.min(maxSearchQuantity, planLimit)) return null;
  if (input.cityId === null ? input.cityName !== null
    : !Number.isInteger(input.cityId) || !/^\d{7}$/.test(String(input.cityId)) || !validText(input.cityName, 75)) return null;
  return { niche: input.niche.trim(), state: input.state, stateName: input.stateName.trim(),
    cityId: input.cityId, cityName: input.cityName?.trim() ?? null, quantity: input.quantity,
    onlyNew: input.onlyNew === true };
}

function makeResults({ niche, state, stateName, cityId, cityName, quantity }) {
  const normalized = niche.toLocaleLowerCase("pt-BR").replace(/\s+/gu, " ");
  const location = cityName ? `${cityName}, ${state}` : stateName;
  return Array.from({ length: Math.min(maxSearchQuantity, quantity) }, (_, index) => ({
    id: JSON.stringify([normalized, state, cityId, index]),
    company: `Empresa de teste ${String(index + 1).padStart(2, "0")} · ${niche}`,
    location, category: niche, stage: "new", contacted: false,
  }));
}

async function fetchVPSResults(criteria, env, fetchSearch) {
  const url = new URL(env.LEAD_SEARCH_URL);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('invalid-search-url');
  const headers = { 'Content-Type': 'application/json' };
  if (env.LEAD_SEARCH_TOKEN) headers.Authorization = `Bearer ${env.LEAD_SEARCH_TOKEN}`;
  const response = await fetchSearch(url, {
    method: 'POST', headers, body: JSON.stringify(criteria), redirect: 'error',
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error('search-upstream');
  const { leads } = await response.json();
  if (!Array.isArray(leads)) throw new Error('invalid-search-results');
  const results = new Map();
  for (const lead of leads.slice(0, criteria.quantity)) {
    if (!validText(lead?.id, 300) || !validText(lead.company, 160) || !validText(lead.location, 100)) throw new Error('invalid-search-result');
    const id = `vps:${lead.id.trim()}`;
    results.set(id, { id, company: lead.company.trim(), location: lead.location.trim(),
      category: validText(lead.category, 100) ? lead.category.trim() : criteria.niche,
      ...readLeadContact(lead), stage: 'new', contacted: false });
  }
  return [...results.values()];
}

async function authenticate(request) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || (!origin && request.headers.get('sec-fetch-site') === 'cross-site')) throw new AdminError(403, 'ACCESS_DENIED');
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (!token || token.length > 8192) throw new AdminError(401, 'AUTH_REQUIRED');
  const claims = await verifyNeonToken(token);
  if (claims.role !== 'authenticated' || claims.emailVerified !== true) throw new AdminError(403, 'ACCESS_DENIED');
  return claims;
}

export function createSearchTrialHandler({ env = process.env, fetchSearch = fetch, getSql = neonSql, authenticateUser = authenticate } = {}) {
  return async function searchTrial(request) {
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    try {
      const claims = await authenticateUser(request);
      const sql = await ensureCaktoSchema(await ensureNeonSchema(getSql()));
      const account = await getAccountPlan(sql, claims, env);
      if (request.method === 'GET') return Response.json({
        available: account.access, mode: account.mode, plan: account.plan,
        planStatus: account.status, billingPeriod: account.billingPeriod || null,
        accessUntil: account.accessUntil, limits: account.limits, usage: account.usage,
      }, { headers });
      if (request.method !== 'POST') return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405, headers });
      if (!account.access) return Response.json({ error: 'PLAN_REQUIRED', available: false }, { status: 403, headers });
      const criteria = readCriteria(await readJsonLimited(request, 4_000), account.limits.companies);
      if (!criteria) return Response.json({ error: 'invalid-search' }, { status: 400, headers });
      const usedAfterReserve = await reserveSearchUsage(sql, claims.sub, account.usage.period, criteria.quantity, account.limits.companies);
      if (usedAfterReserve === null) return Response.json({
        error: 'MONTHLY_SEARCH_LIMIT', limit: account.limits.companies, used: account.usage.companies,
      }, { status: 429, headers });
      if (account.mode !== 'live') {
        const leads = makeResults(criteria);
        await adjustSearchUsage(sql, claims.sub, account.usage.period, leads.length - criteria.quantity);
        return Response.json({ mode: account.mode, leads, plan: account.plan,
          usage: { companies: usedAfterReserve + leads.length - criteria.quantity, period: account.usage.period } }, { headers });
      }
      try {
        // O histórico é um extra: se ele falhar, a busca sai como sempre saiu.
        let fetchCount = criteria.quantity;
        if (criteria.onlyNew) fetchCount = await fetchQuantity(sql, claims.sub, criteria).catch(() => criteria.quantity);
        const found = await fetchVPSResults({ ...criteria, quantity: fetchCount }, env, fetchSearch);
        const fresh = criteria.onlyNew ? await withoutSeen(sql, claims.sub, found).catch(() => found) : found;
        const leads = fresh.slice(0, criteria.quantity);
        await adjustSearchUsage(sql, claims.sub, account.usage.period, leads.length - criteria.quantity);
        await rememberSeen(sql, claims.sub, criteria, leads).catch(() => {});
        return Response.json({ mode: account.mode, leads, skipped: found.length - fresh.length, plan: account.plan,
          usage: { companies: usedAfterReserve + leads.length - criteria.quantity, period: account.usage.period } }, { headers });
      } catch {
        await adjustSearchUsage(sql, claims.sub, account.usage.period, -criteria.quantity).catch(() => {});
        return Response.json({ error: 'search-unavailable' }, { status: 502, headers });
      }
    } catch (error) {
      const status = error instanceof AdminError ? error.status : [401, 403, 503].includes(error?.status) ? error.status : 503;
      return Response.json({ available: false, error: error instanceof AdminError ? error.code : status === 503 ? 'SEARCH_UNAVAILABLE' : 'REQUEST_FAILED' }, { status, headers });
    }
  };
}

export const GET = createSearchTrialHandler();
export const POST = GET;
