// Leads salvos por versões antigas ficaram sem telefone, site e Maps. Aqui buscamos esses
// dados de novo, uma única vez por lead, e só para leads que estão no CRM da própria conta.
import { leadLocation } from '../shared/lead-contact.mjs';

const DAILY_LIMIT = 100;
const UF = /(?:^|[\s,-])(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)(?=$|[\s,])/g;

const words = (name) => ` ${String(name).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

// O Google às vezes troca o id ou o nome ("Casarão de Pedra" vira "Pousada Casarão de Pedra").
// Pelo nome, só aceitamos quando existe um único candidato.
function findSame(saved, leads) {
  const byId = leads.find((lead) => lead.id === saved.id);
  if (byId) return byId;
  const name = words(saved.company);
  if (name.trim().length < 6) return undefined;
  const exact = leads.filter((lead) => words(lead.company) === name);
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  if (name.trim().split(' ').length < 2) return undefined;
  const close = leads.filter((lead) => {
    const other = words(lead.company);
    return other.includes(name) || (other.trim().split(' ').length > 1 && name.includes(other));
  });
  return close.length === 1 ? close[0] : undefined;
}

export async function refreshLead(sql, userId, id, search) {
  const none = { lead: null };
  if (typeof id !== 'string' || !id.startsWith('vps:') || id.length > 310) return none;
  const rows = await sql`SELECT data FROM sfl_workspaces WHERE user_id = ${userId} LIMIT 1`;
  const saved = (Array.isArray(rows[0]?.data?.leads) ? rows[0].data.leads : []).find((lead) => lead?.id === id);
  if (!saved || typeof saved.company !== 'string' || !saved.company.trim()) return none;
  const location = leadLocation(saved);
  const state = [...location.matchAll(UF)].at(-1)?.[1];
  if (!state) return none;

  await sql`CREATE TABLE IF NOT EXISTS sfl_lead_refresh_v2 (
    user_id text NOT NULL, lead_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, lead_id))`;
  const recent = await sql`SELECT count(*)::int AS total FROM sfl_lead_refresh_v2
    WHERE user_id = ${userId} AND created_at > now() - interval '1 day'`;
  if (Number(recent[0]?.total || 0) >= DAILY_LIMIT) return none;
  const claimed = await sql`INSERT INTO sfl_lead_refresh_v2 (user_id, lead_id) VALUES (${userId}, ${id})
    ON CONFLICT DO NOTHING RETURNING lead_id`;
  if (!claimed.length) return none;

  const city = location.length <= 60 ? location : '';
  let found;
  try {
    const leads = await search({
      niche: `${saved.company.trim()} ${city}`.trim().slice(0, 100), state, stateName: state,
      cityId: null, cityName: null, quantity: 20,
    });
    found = findSame(saved, leads);
    console.log(JSON.stringify({ event: 'lead-refresh', candidates: leads.length, match: !found ? 'none' : found.id === id ? 'id' : 'name' }));
  } catch (error) {
    await sql`DELETE FROM sfl_lead_refresh_v2 WHERE user_id = ${userId} AND lead_id = ${id}`.catch(() => {});
    throw error;
  }
  if (!found) return none;
  const { id: _id, company: _company, category: _category, stage: _stage, contacted: _contacted, ...contact } = found;
  return { lead: contact };
}
