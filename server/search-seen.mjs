// Empresas já entregues a cada conta, para a busca não repetir (e não descontar de novo).
const MAX_RESULTS = 900;
const MAX_EXTRA = 300;

export function searchScope({ niche, state, cityId }) {
  const text = niche.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase().replace(/\s+/gu, ' ').trim();
  return `${text}|${state}|${cityId ?? ''}`;
}

/** Quantas empresas pedir à fonte para ainda sobrarem `quantity` novas. */
export async function fetchQuantity(sql, userId, criteria) {
  const rows = await sql`SELECT count(*)::int AS total FROM sfl_search_seen
    WHERE user_id = ${userId} AND scope = ${searchScope(criteria)}`;
  const seen = Number(rows[0]?.total || 0);
  return Math.min(MAX_RESULTS, criteria.quantity + Math.min(seen, MAX_EXTRA));
}

export async function withoutSeen(sql, userId, leads) {
  if (!leads.length) return leads;
  const ids = leads.map(({ id }) => id);
  const rows = await sql`SELECT DISTINCT lead_id FROM sfl_search_seen
    WHERE user_id = ${userId} AND lead_id = ANY(${ids}::text[])`;
  const seen = new Set(rows.map((row) => row.lead_id));
  return leads.filter(({ id }) => !seen.has(id));
}

export async function rememberSeen(sql, userId, criteria, leads) {
  if (!leads.length) return;
  const ids = leads.map(({ id }) => id);
  await sql`INSERT INTO sfl_search_seen (user_id, scope, lead_id)
    SELECT ${userId}, ${searchScope(criteria)}, unnest(${ids}::text[])
    ON CONFLICT DO NOTHING`;
}
