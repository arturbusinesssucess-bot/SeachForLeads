// Busca nas empresas do Overture Maps (dados abertos) guardadas em server/data/overture:
// as capitais têm um arquivo por tipo de empresa e as cidades grandes do interior, um arquivo por cidade.
// Sem cidade escolhida, a busca é feita na capital. Para as outras cidades devolve null e a busca segue pelo servidor de sempre.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const folder = new URL('./data/overture/', import.meta.url);
const read = (path) => JSON.parse(gunzipSync(readFileSync(new URL(path, folder))).toString('utf8'));
let index;

function load(criteria) {
  index ??= JSON.parse(readFileSync(new URL('index.json', folder), 'utf8'));
  // Só caminhos montados com o que está no índice: nada do que a pessoa digitou entra no nome do arquivo.
  if (!Object.hasOwn(index.cities, criteria.state)) return null;
  const niche = index.niches.indexOf(criteria.niche);
  if (niche === -1) return null;
  const capital = index.cities[criteria.state];
  const cityName = criteria.cityName ?? capital;
  try {
    if (cityName === capital) return { cityName, rows: read(`${criteria.state}/${niche}.json.gz`) };
    const cities = index.interior?.[criteria.state];
    if (!cities || !Object.hasOwn(cities, cityName)) return null;
    return { cityName, rows: read(`cidades/${cities[cityName]}.json.gz`)[niche] };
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
  let found;
  try { found = load(criteria); } catch (error) {
    console.error('overture-data-unavailable', error?.code || error?.name);
    return null;
  }
  if (!found?.rows?.length) return null;
  const { rows, cityName } = found;
  const city = `${cityName} - ${criteria.state}`;
  return rows.map(([id, name, phone, website, instagram, facebook, whatsappLink, rawStreet]) => {
    // Nomes em "letras de enfeite" do Instagram viram letras comuns.
    const company = name.normalize('NFKC');
    const street = rawStreet?.normalize('NFKC');
    const address = street ? `${street}, ${city}` : city;
    const query = new URLSearchParams({ api: '1', query: `${company}, ${address}`.slice(0, 180) });
    return {
      id: `ov-${id}`, company, address,
      location: address.length <= 100 ? address : `${cityName}, ${criteria.state}`,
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
