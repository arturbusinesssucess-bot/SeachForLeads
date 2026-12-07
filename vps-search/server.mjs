import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";

const PORT = Number.parseInt(process.env.PORT ?? "3000", 10);
const TOKEN = process.env.LEAD_SEARCH_TOKEN?.trim() ?? "";
const OVERPASS_URL = process.env.OVERPASS_URL?.trim() ?? "http://sfl-overpass/api/interpreter";
const MAX_PER_MINUTE = Math.min(120, Math.max(1, Number.parseInt(process.env.MAX_SEARCHES_PER_MINUTE ?? "20", 10) || 20));
const MAX_BODY_BYTES = 16 * 1024;
const MAX_UPSTREAM_BYTES = 5 * 1024 * 1024;
const MAX_RESULTS = 10;
const VALID_STATES = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));

const categoryRules = [
  { pattern: /restaurante|lanchonete|pizzaria|bar\b|cafeteria|cafe\b/iu, selectors: ['[amenity~"^(restaurant|cafe|fast_food|bar|food_court)$"]'] },
  { pattern: /dentista|odontolog|clinica|cl[ií]nica|medic|consult[oó]rio|sa[uú]de/iu, selectors: ['[healthcare~"^(dentist|clinic|doctor)$"]', '[amenity~"^(clinic|dentist|doctors)$"]'] },
  { pattern: /advoc|advogad|jur[ií]dic/iu, selectors: ['[office="lawyer"]'] },
  { pattern: /beleza|sal[aã]o|cabeleireir|barbearia|est[eé]tica/iu, selectors: ['[shop~"^(beauty|hairdresser|barber)$"]'] },
  { pattern: /academia|fitness|gin[aá]sio|muscula/iu, selectors: ['[leisure="fitness_centre"]'] },
  { pattern: /supermerc|mercado\b|mercearia/iu, selectors: ['[shop~"^(supermarket|convenience|grocery)$"]'] },
  { pattern: /hotel|pousada|hostel|hosped/iu, selectors: ['[tourism~"^(hotel|guest_house|hostel|motel)$"]'] },
  { pattern: /imobili|im[oó]vel|corretor/iu, selectors: ['[office="estate_agent"]'] },
  { pattern: /auto.?pe[cç]as|oficina|mec[aâ]nica|borracharia|pneu/iu, selectors: ['[shop~"^(car|car_repair|tyres)$"]'] },
  { pattern: /pet\b|veterin|animal/iu, selectors: ['[healthcare="veterinary"]', '[shop="pet"]'] },
  { pattern: /farm[aá]cia|drogaria/iu, selectors: ['[amenity="pharmacy"]'] },
];

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error("PORT must be a valid TCP port.");
  process.exit(1);
}
if (TOKEN && TOKEN.length < 32) {
  console.error("LEAD_SEARCH_TOKEN must contain at least 32 characters.");
  process.exit(1);
}
try {
  const parsed = new URL(OVERPASS_URL);
  if (parsed.protocol !== "http:" || parsed.hostname !== "sfl-overpass" || parsed.pathname !== "/api/interpreter") {
    throw new Error("OVERPASS_URL must point to the private sfl-overpass container.");
  }
} catch (error) {
  console.error(error.message || "OVERPASS_URL is invalid.");
  process.exit(1);
}

let windowStartedAt = Date.now();
let searchesInWindow = 0;

function json(response, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  response.end(body);
}

function authorized(request) {
  const header = request.headers.authorization;
  if (!TOKEN || typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const expected = Buffer.from(TOKEN);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function consumeSearchQuota() {
  const now = Date.now();
  if (now - windowStartedAt >= 60_000) {
    windowStartedAt = now;
    searchesInWindow = 0;
  }
  if (searchesInWindow >= MAX_PER_MINUTE) return false;
  searchesInWindow += 1;
  return true;
}

function safeString(value, maxLength) {
  return typeof value === "string"
    && value.trim().length > 0
    && value.length <= maxLength
    && !/[\u0000-\u001f\u007f]/u.test(value);
}

function parseCriteria(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { niche, state, stateName, cityId, cityName, quantity } = value;
  if (!safeString(niche, 100) || !safeString(stateName, 45) || !VALID_STATES.has(state)) return null;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_RESULTS) return null;
  if (cityId === null) {
    if (cityName !== null) return null;
  } else if (!Number.isInteger(cityId) || !/^\d{7}$/u.test(String(cityId)) || !safeString(cityName, 75)) {
    return null;
  }
  return { niche: niche.trim(), state, stateName: stateName.trim(), cityName: cityName?.trim() ?? null, quantity };
}

async function readJson(request) {
  const declaredLength = Number(request.headers["content-length"] ?? 0);
  if (declaredLength > MAX_BODY_BYTES) return { error: "too-large" };
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) return { error: "too-large" };
    chunks.push(chunk);
  }
  try {
    return { value: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { error: "invalid-json" };
  }
}

function escapeOverpass(value) {
  return value.replace(/[\\".*+?^${}()|[\]\\]/gu, "\\$&");
}

function searchSelector(niche) {
  return categoryRules.find(({ pattern }) => pattern.test(niche))?.selectors ?? null;
}

function buildQuery(criteria) {
  const stateName = escapeOverpass(criteria.stateName);
  const cityName = criteria.cityName ? escapeOverpass(criteria.cityName) : null;
  const region = cityName
    ? `area["name"~"^${stateName}$",i]["boundary"="administrative"]["admin_level"="4"]->.state;\narea["name"~"^${cityName}$",i]["boundary"="administrative"]["admin_level"="8"]->.city;`
    : `area["name"~"^${stateName}$",i]["boundary"="administrative"]["admin_level"="4"]->.searchArea;`;
  const selector = searchSelector(criteria.niche);
  const areaFilter = cityName ? "(area.city)(area.state)" : "(area.searchArea)";
  const match = selector
    ? selector.map((filter) => `nwr${areaFilter}${filter};`).join("\n")
    : `nwr${areaFilter}["name"~"^${escapeOverpass(criteria.niche)}$",i];`;
  return `[out:json][timeout:30];\n${region}\n(${match}\n);\nout center tags ${criteria.quantity};`;
}

function firstTag(tags, ...keys) {
  for (const key of keys) {
    const value = tags?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function normalizeElement(item, criteria) {
  const type = ["node", "way", "relation"].includes(item?.type) ? item.type : null;
  if (!type || !Number.isInteger(item.id) || !item.tags || typeof item.tags.name !== "string") return null;
  const tags = item.tags;
  const company = tags.name.trim();
  if (!company || company.length > 160) return null;
  const street = firstTag(tags, "addr:street");
  const number = firstTag(tags, "addr:housenumber");
  const district = firstTag(tags, "addr:suburb", "addr:neighbourhood", "addr:quarter");
  const postcode = firstTag(tags, "addr:postcode");
  const address = [street && [street, number].filter(Boolean).join(", "), district, postcode].filter(Boolean).join(" · ");
  const city = firstTag(tags, "addr:city") ?? criteria.cityName;
  const location = [city, criteria.state].filter(Boolean).join(", ");
  const lat = Number.isFinite(item.lat) ? item.lat : item.center?.lat;
  const lon = Number.isFinite(item.lon) ? item.lon : item.center?.lon;
  const lead = {
    id: `${type}/${item.id}`,
    company,
    location: location.slice(0, 100),
    category: criteria.niche,
    source: "OpenStreetMap",
    mapsUrl: `https://www.openstreetmap.org/${type}/${item.id}`,
  };
  if (address) lead.address = address.slice(0, 300);
  if (Number.isFinite(lat) && Number.isFinite(lon)) lead.coordinates = { lat, lon };
  const phone = firstTag(tags, "contact:phone", "phone");
  const whatsapp = firstTag(tags, "contact:whatsapp", "contact:whatsapp:phone", "whatsapp");
  const website = firstTag(tags, "contact:website", "website");
  const instagram = firstTag(tags, "contact:instagram", "instagram");
  if (phone) lead.phone = phone;
  if (whatsapp) lead.whatsapp = whatsapp;
  if (website) lead.website = website;
  if (instagram) lead.instagram = instagram;
  return lead;
}

async function boundedText(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new Error("upstream-response-too-large");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function searchOpenStreetMap(criteria) {
  let upstream;
  try {
    upstream = await fetch(OVERPASS_URL, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(35_000),
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" },
      body: new URLSearchParams({ data: buildQuery(criteria) }),
    });
  } catch {
    return { error: "upstream-unavailable" };
  }
  if (!upstream.ok) {
    console.error("Overpass returned HTTP " + upstream.status + ".");
    return { error: "upstream-unavailable" };
  }
  let data;
  try {
    data = JSON.parse(await boundedText(upstream, MAX_UPSTREAM_BYTES));
  } catch {
    return { error: "upstream-unavailable" };
  }
  const unique = new Map();
  for (const item of Array.isArray(data?.elements) ? data.elements : []) {
    const lead = normalizeElement(item, criteria);
    if (lead) unique.set(lead.id, lead);
    if (unique.size >= criteria.quantity) break;
  }
  return { leads: [...unique.values()] };
}

async function handleRequest(request, response) {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/health" && request.method === "GET") return json(response, 200, { ok: true });
  if (url.pathname !== "/search") return json(response, 404, { error: "not-found" });
  if (request.method !== "POST") return json(response, 405, { error: "method-not-allowed" }, { Allow: "POST" });
  if (!authorized(request)) return json(response, TOKEN ? 401 : 503, { error: TOKEN ? "unauthorized" : "not-configured" });
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
    return json(response, 415, { error: "content-type-required" });
  }
  const body = await readJson(request);
  if (body.error === "too-large") return json(response, 413, { error: "request-too-large" });
  if (body.error) return json(response, 400, { error: "invalid-json" });
  const criteria = parseCriteria(body.value);
  if (!criteria) return json(response, 400, { error: "invalid-search" });
  if (!consumeSearchQuota()) return json(response, 429, { error: "rate-limited" }, { "Retry-After": "60" });
  const result = await searchOpenStreetMap(criteria);
  if (result.error) return json(response, 502, { error: "search-unavailable" });
  return json(response, 200, { leads: result.leads, attribution: "© OpenStreetMap contributors" });
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch(() => {
    console.error("Unhandled request error.");
    if (!response.headersSent) json(response, 500, { error: "internal-error" });
    else response.destroy();
  });
});

server.requestTimeout = 40_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;
server.listen(PORT, "0.0.0.0", () => console.log("Lead search service listening on port " + PORT + "."));

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => process.exit(0)));
