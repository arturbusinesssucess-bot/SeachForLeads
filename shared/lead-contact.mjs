const MAP_HOSTS = new Set(["google.com", "www.google.com", "maps.google.com", "maps.app.goo.gl"]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com", "instagr.am", "www.instagr.am"]);
const INSTAGRAM_NON_PROFILES = new Set(["about", "accounts", "direct", "explore", "p", "reel", "reels", "stories", "tv"]);

function plainText(value, limit) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= limit && !/[\u0000-\u001f\u007f]/u.test(text) ? text : null;
}

function webURL(value) {
  const raw = plainText(value, 300);
  if (!raw) return null;
  const link = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/#?]|$)/iu.test(raw) ? `https://${raw}` : raw;
  try {
    const url = new URL(link);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password && url.href.length <= 300 ? url : null;
  } catch { return null; }
}

// O telefone como o Google publicou, com traços e espaços especiais trocados pelos comuns.
function phoneText(value) {
  if (typeof value !== "string") return null;
  const phone = plainText(value.replace(/[‐-―−]/gu, "-").replace(/[​-‏⁠]/gu, "").replace(/\s+/gu, " "), 30);
  if (!phone || !/^\+?[\d(). -]+$/u.test(phone)) return null;
  const digits = phone.replace(/\D/gu, "");
  return digits.length < 8 || digits.length > 15 ? null : phone;
}

// Para o link de ligar: inclui 4004, 0800 e números sem DDD, que não têm formato internacional.
export function callLeadPhone(value) {
  const phone = phoneText(value);
  return phone ? dialLeadPhone(phone) ?? phone.replace(/\D/gu, "") : null;
}

export function dialLeadPhone(value) {
  const phone = phoneText(value);
  if (!phone) return null;
  const digits = phone.replace(/\D/gu, "");
  if (/^(?:55)?0?[3589]00/u.test(digits)) return null;
  if (phone.startsWith("+") || /^55\d{10,11}$/u.test(digits)) return `+${digits}`;
  return digits.length === 10 || digits.length === 11 ? `+55${digits}` : null;
}

function whatsappNumber(value) {
  const direct = dialLeadPhone(value);
  if (direct) return /^\+[1-9]\d{7,14}$/u.test(direct) ? direct : null;
  const url = webURL(value);
  if (!url || url.protocol !== "https:" || url.port) return null;
  const digits = url.hostname === "wa.me" ? url.pathname.slice(1).replace(/\/$/u, "")
    : url.hostname === "api.whatsapp.com" && url.pathname === "/send" ? url.searchParams.get("phone")
    : null;
  return digits && /^[1-9]\d{7,14}$/u.test(digits) ? `+${digits}` : null;
}

// O Google não diz quem tem WhatsApp. No Brasil, celular tem 9 dígitos começando com 9;
// um número diferente do telefone só pode ter vindo de um link de WhatsApp da empresa.
export function hasLikelyWhatsapp(lead) {
  const phone = dialLeadPhone(lead.phone);
  const number = lead.whatsapp || phone;
  if (!number || !dialLeadPhone(number)) return false;
  if (/^\+55[1-9]{2}9\d{8}$/u.test(number)) return true;
  return Boolean(lead.whatsapp) && number !== phone;
}

function instagramProfile(value) {
  const raw = plainText(value, 300);
  if (!raw) return null;
  let handle = raw.replace(/^@/u, "");
  if (raw.includes("/")) {
    const url = webURL(raw);
    if (!url || !INSTAGRAM_HOSTS.has(url.hostname) || url.port) return null;
    // "/loja/", "/loja/reels/", "/loja/profilecard/" e "/_u/loja" são todos o perfil "loja".
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "_u") parts.shift();
    handle = parts[0] ?? "";
  }
  return /^[a-z0-9_.]{1,30}$/iu.test(handle) && /[a-z0-9_]/iu.test(handle)
    && !INSTAGRAM_NON_PROFILES.has(handle.toLowerCase())
    ? `https://www.instagram.com/${handle}/` : null;
}

const FACEBOOK_HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "pt-br.facebook.com", "fb.com", "www.fb.com"]);

function facebookPage(value) {
  const url = webURL(value);
  if (!url || !FACEBOOK_HOSTS.has(url.hostname) || url.port || url.pathname === "/") return null;
  url.protocol = "https:";
  return url.href;
}

export function readLeadContact(lead) {
  const details = {};
  const address = plainText(lead.address, 300);
  const source = plainText(lead.source, 60);
  const phone = phoneText(lead.phone);
  const website = webURL(lead.website);
  // Many businesses list their Instagram or a WhatsApp link as the "site" on Google Maps.
  const siteInstagram = website && INSTAGRAM_HOSTS.has(website.hostname) ? instagramProfile(website.href) : null;
  const siteWhatsapp = website ? whatsappNumber(website.href) : null;
  const siteFacebook = website ? facebookPage(website.href) : null;
  const map = webURL(lead.mapsUrl);
  const whatsapp = whatsappNumber(lead.whatsapp === true ? lead.phone : lead.whatsapp)
    ?? whatsappNumber(lead.whatsappPhone) ?? whatsappNumber(lead.whatsappUrl) ?? siteWhatsapp;
  const instagram = instagramProfile(lead.instagram) ?? instagramProfile(lead.instagramUrl) ?? siteInstagram;
  if (address) details.address = address;
  if (source) details.source = source;
  if (phone) details.phone = phone;
  const facebook = facebookPage(lead.facebook) ?? siteFacebook;
  if (website && !siteInstagram && !siteWhatsapp && !siteFacebook) details.website = website.href;
  if (map && MAP_HOSTS.has(map.hostname) && (map.hostname.startsWith("maps.") || map.pathname.startsWith("/maps"))) details.mapsUrl = map.href;
  if (whatsapp) details.whatsapp = whatsapp;
  if (instagram) details.instagram = instagram;
  if (facebook) details.facebook = facebook;
  if (typeof lead.websiteChecked === "boolean") details.websiteChecked = lead.websiteChecked;
  if (typeof lead.rating === "number" && lead.rating >= 0 && lead.rating <= 5) details.rating = lead.rating;
  if (Number.isInteger(lead.reviewCount) && lead.reviewCount >= 0 && lead.reviewCount <= 100000000) details.reviewCount = lead.reviewCount;
  return details;
}

export function leadMapURL(lead, contact) {
  if (contact.mapsUrl) return contact.mapsUrl;
  if (!lead.id.startsWith("vps:") && !contact.address) return null;
  const query = new URLSearchParams({ api: "1", query: `${lead.company}, ${contact.address || lead.location}` });
  return `https://www.google.com/maps/search/?${query}`;
}

const STATES = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO";
const CITY_STATE = new RegExp(`([^,–-]+(?:-[^,–\\s][^,–-]*)*)\\s+[-–]\\s+(${STATES.replaceAll(" ", "|")})(?=\\s*(?:,|$))`, "gu");

// O endereço do Google termina em "Cidade - UF". Devolve "Cidade, UF".
function cityFromAddress(value) {
  const address = plainText(value, 300);
  const match = address && [...address.matchAll(CITY_STATE)].at(-1);
  return match ? `${match[1].trim()}, ${match[2]}` : null;
}

// A localização a mostrar: nunca só o estado quando dá para saber a cidade.
export function leadLocation(lead, { cityName, state } = {}) {
  const location = typeof lead.location === "string" ? lead.location.trim() : "";
  const city = cityFromAddress(lead.address) ?? cityFromAddress(location);
  if (city) return location.includes(city.slice(0, -4)) ? location : city;
  const onlyState = !location || !/[,\d]/u.test(location) && (/^[A-Z]{2}$/u.test(location) || /^bras[ií]l$/iu.test(location));
  return onlyState && cityName ? `${cityName}, ${state}` : location;
}
