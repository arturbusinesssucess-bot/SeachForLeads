// Busca nas empresas do Overture Maps (dados abertos) guardadas em server/data/overture,
// um arquivo por capital e tipo de empresa. Para as outras cidades devolve null e a busca segue pelo servidor de sempre.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const folder = new URL('./data/overture/', import.meta.url);
let index;

function load(criteria) {
  index ??= JSON.parse(readFileSync(new URL('index.json', folder), 'utf8'));
  // Só caminhos montados com o que está no índice: nada do que a pessoa digitou entra no nome do arquivo.
  if (!Object.hasOwn(index.cities, criteria.state) || index.cities[criteria.state] !== criteria.cityName) return null;
  const niche = index.niches.indexOf(criteria.niche);
  if (niche === -1) return null;
  try {
    return JSON.parse(gunzipSync(readFileSync(new URL(`${criteria.state}/${niche}.json.gz`, folder))).toString('utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

const isMobile = (phone) => /^\+55[1-9]{2}9\d{8}$/.test(phone);

function displayPhone(phone) {
  const match = /^\+55([1-9]{2})(\d{4,5})(\d{4})$/.exec(phone);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : phone;
}

export function searchOverture(criteria) {
  if (!criteria.cityName) return null;
  let rows;
  try { rows = load(criteria); } catch (error) {
    console.error('overture-data-unavailable', error?.code || error?.name);
    return null;
  }
  if (!rows?.length) return null;
  const city = `${criteria.cityName} - ${criteria.state}`;
  return rows.map(([id, company, phone, website, instagram, facebook, whatsappLink, street]) => {
    const address = street ? `${street}, ${city}` : city;
    const query = new URLSearchParams({ api: '1', query: `${company}, ${address}` });
    return {
      id: `ov-${id}`, company, address,
      location: address.length <= 100 ? address : `${criteria.cityName}, ${criteria.state}`,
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
