import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";

const PORT = Number.parseInt(process.env.PORT ?? "3000", 10);
const TOKEN = process.env.LEAD_SEARCH_TOKEN?.trim() ?? "";
const GOOGLE_API_KEY = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? "";
const MAX_PER_MINUTE = Math.min(120, Math.max(1, Number.parseInt(process.env.MAX_SEARCHES_PER_MINUTE ?? "20", 10) || 20));
const MAX_BODY_BYTES = 16 * 1024;
const MAX_RESULTS = 10;
const VALID_STATES = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.googleMapsUri",
  "places.nationalPhoneNumber",
  "places.websiteUri",
].join(",");

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error("PORT must be a valid TCP port.");
  process.exit(1);
}
if (TOKEN && TOKEN.length < 32) {
  console.error("LEAD_SEARCH_TOKEN must contain at least 32 characters.");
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
  return {
    niche: niche.trim(),
    state,
    stateName: stateName.trim(),
    cityName: cityName?.trim() ?? null,
    quantity,
  };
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

function normalizePlace(place, criteria) {
  const id = typeof place?.id === "string" ? place.id.trim() : "";
  const company = typeof place?.displayName?.text === "string" ? place.displayName.text.trim() : "";
  const address = typeof place?.formattedAddress === "string" ? place.formattedAddress.trim() : "";
  if (!id || id.length > 300 || !company || company.length > 160) return null;

  const location = address || (criteria.cityName ? criteria.cityName + ", " + criteria.stateName : criteria.stateName);
  const lead = {
    id,
    company,
    location: location.slice(0, 100),
    category: criteria.niche,
    source: "Google Maps",
  };
  if (address) lead.address = address.slice(0, 300);
  if (typeof place.nationalPhoneNumber === "string") {
    lead.phone = place.nationalPhoneNumber;
    lead.whatsapp = place.nationalPhoneNumber;
  }
  if (typeof place.websiteUri === "string") lead.website = place.websiteUri;
  if (typeof place.googleMapsUri === "string") lead.mapsUrl = place.googleMapsUri;
  return lead;
}

async function searchPlaces(criteria) {
  if (!GOOGLE_API_KEY) return { error: "not-configured" };
  const location = criteria.cityName
    ? criteria.cityName + ", " + criteria.stateName + ", Brasil"
    : criteria.stateName + ", Brasil";
  let upstream;
  try {
    upstream = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_API_KEY,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: criteria.niche + " em " + location,
        pageSize: criteria.quantity,
        regionCode: "BR",
        languageCode: "pt-BR",
      }),
    });
  } catch {
    return { error: "upstream-unavailable" };
  }
  if (!upstream.ok) {
    console.error("Google Places returned HTTP " + upstream.status + ".");
    return { error: "upstream-unavailable" };
  }
  let data;
  try {
    data = await upstream.json();
  } catch {
    return { error: "upstream-unavailable" };
  }
  const places = Array.isArray(data?.places) ? data.places : [];

  const unique = new Map();
  for (const place of places.slice(0, criteria.quantity)) {
    const lead = normalizePlace(place, criteria);
    if (lead) unique.set(lead.id, lead);
  }
  return { leads: [...unique.values()] };
}

async function handleRequest(request, response) {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/health" && request.method === "GET") {
    return json(response, 200, { ok: true });
  }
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

  const result = await searchPlaces(criteria);
  if (result.error === "not-configured") return json(response, 503, { error: "search-not-configured" });
  if (result.error) return json(response, 502, { error: "search-unavailable" });
  return json(response, 200, { leads: result.leads });
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch(() => {
    console.error("Unhandled request error.");
    if (!response.headersSent) json(response, 500, { error: "internal-error" });
    else response.destroy();
  });
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;
server.listen(PORT, "0.0.0.0", () => {
  console.log("Lead search service listening on port " + PORT + ".");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
