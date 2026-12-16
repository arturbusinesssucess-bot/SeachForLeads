// Abre a página inicial do site de uma empresa e procura o Instagram e o WhatsApp dela.
// A URL vem de fora, então só buscamos em endereços públicos, nas portas padrão.
import http from 'node:http';
import https from 'node:https';
import { lookup as dnsLookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { readLeadContact } from '../shared/lead-contact.mjs';

const maxBytes = 1_500_000;
const maxRedirects = 3;
const timeoutMs = 8_000;

const privateRanges = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) privateRanges.addSubnet(address, prefix, 'ipv4');
const publicV6 = new BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address) {
  const family = isIP(address);
  if (family === 4) return !privateRanges.check(address, 'ipv4');
  return family === 6 && publicV6.check(address, 'ipv6');
}

function safeLookup(hostname, options, callback) {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) return callback(new Error('private-address'));
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

export function allowedSiteURL(value) {
  if (typeof value !== 'string' || value.length > 300) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) || !host.includes('.') || /\.(local|internal|localhost)$/i.test(host)) return null;
  return url;
}

function requestPage(url, signal) {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).get(url, {
      lookup: safeLookup, signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ContactLookup/1.0)', Accept: 'text/html', 'Accept-Encoding': 'identity' },
    }, (response) => {
      const status = response.statusCode;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.destroy();
        return resolve({ location: response.headers.location });
      }
      if (status !== 200 || !/html/i.test(response.headers['content-type'] || '')) {
        response.destroy();
        return reject(new Error('site-unavailable'));
      }
      const chunks = [];
      let size = 0;
      const done = () => resolve({ html: Buffer.concat(chunks).toString('utf8') });
      response.on('data', (chunk) => {
        chunks.push(chunk);
        size += chunk.length;
        if (size >= maxBytes) { done(); response.destroy(); }
      });
      response.on('end', done);
      response.on('error', reject);
    });
    request.on('error', reject);
  });
}

async function fetchSiteHTML(start) {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = start;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const result = await requestPage(url, signal);
    if (result.html !== undefined) return result.html;
    url = allowedSiteURL(new URL(result.location, url).href);
    if (!url) break;
  }
  throw new Error('site-unavailable');
}

function mostCommon(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function readSiteContacts(html) {
  const text = html.replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/%2B/gi, '');
  const profiles = [];
  for (const [, handle] of text.matchAll(/instagram\.com\/([a-z0-9_.]{1,30})(?=[/?"'\s<\\#]|$)/gi)) {
    if (/^(wix|wordpress|share|sharer|embed\.js|legal|developer|_u)$/i.test(handle)) continue;
    const { instagram } = readLeadContact({ instagram: handle.toLowerCase() });
    if (instagram) profiles.push(instagram);
  }
  const numbers = [];
  for (const [, raw] of text.matchAll(/(?:wa\.me\/|whatsapp\.com\/send\/?\?(?:[^"'\s<>]*&)?phone=|whatsapp:\/\/send\/?\?(?:[^"'\s<>]*&)?phone=)\+?(\d{10,15})/gi)) {
    const digits = raw.length <= 11 ? `55${raw}` : raw;
    if (/^55\d{10,11}$/.test(digits)) numbers.push(`+${digits}`);
  }
  return { instagram: mostCommon(profiles), whatsapp: mostCommon(numbers) };
}

export async function findSiteContacts(value, fetchHTML = fetchSiteHTML) {
  const url = allowedSiteURL(value);
  if (!url) return { instagram: null, whatsapp: null };
  try {
    return readSiteContacts(await fetchHTML(url));
  } catch {
    return { instagram: null, whatsapp: null };
  }
}
