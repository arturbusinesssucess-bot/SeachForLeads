// Busca nas empresas do Overture Maps (dados abertos) guardadas em server/data.
// Por enquanto só Salvador: para as outras cidades devolve null e a busca segue pelo servidor de sempre.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

let data;
function load() {
  data ??= JSON.parse(gunzipSync(readFileSync(new URL('./data/overture-salvador.json.gz', import.meta.url))).toString('utf8'));
  return data;
}

const isMobile = (phone) => /^\+55[1-9]{2}9\d{8}$/.test(phone);

function displayPhone(phone) {
  const match = /^\+55([1-9]{2})(\d{4,5})(\d{4})$/.exec(phone);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : phone;
}

export function searchOverture(criteria) {
  if (criteria.state !== 'BA' || criteria.cityName !== 'Salvador') return null;
  let source;
  try { source = load(); } catch (error) {
    console.error('overture-data-unavailable', error?.code || error?.name);
    return null;
  }
  const niche = source.niches.indexOf(criteria.niche);
  if (niche === -1) return null;
  const score = ([, , , phone, , , , , , confidence]) => confidence + (phone ? 100 : 0) + (isMobile(phone) ? 20 : 0);
  const rows = source.rows.filter((row) => row[2].includes(niche)).sort((a, b) => score(b) - score(a));
  if (!rows.length) return null;
  return rows.map(([id, company, , phone, website, instagram, facebook, whatsappLink, street]) => {
    const address = street ? `${street}, Salvador - BA` : 'Salvador - BA';
    const query = new URLSearchParams({ api: '1', query: `${company}, ${address}` });
    return {
      id: `ov-${id}`, company, address,
      location: address.length <= 100 ? address : 'Salvador, BA',
      category: criteria.niche, source: 'Overture Maps',
      mapsUrl: `https://www.google.com/maps/search/?${query}`,
      ...(phone ? { phone: displayPhone(phone) } : {}),
      ...(whatsappLink ? { whatsapp: whatsappLink } : isMobile(phone) ? { whatsapp: phone } : {}),
      ...(website ? { website } : {}),
      ...(instagram ? { instagram } : {}),
      ...(facebook ? { facebook } : {}),
    };
  });
}
