import { AdminError } from './admin-auth.mjs';

export async function readBytesLimited(request, maxBytes, { json = false } = {}) {
  if (json) {
    const contentType = (request.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/json' && !(contentType.startsWith('application/') && contentType.endsWith('+json'))) {
      throw new AdminError(415, 'INVALID_CONTENT_TYPE');
    }
  }

  const lengthHeader = request.headers.get('content-length');
  if (lengthHeader !== null) {
    const declaredLength = Number(lengthHeader);
    if (!lengthHeader || !Number.isSafeInteger(declaredLength) || declaredLength < 0) {
      throw new AdminError(400, 'INVALID_CONTENT_LENGTH');
    }
    if (declaredLength > maxBytes) throw new AdminError(413, 'PAYLOAD_TOO_LARGE');
  }

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new AdminError(413, 'PAYLOAD_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readJsonLimited(request, maxBytes) {
  const bytes = await readBytesLimited(request, maxBytes, { json: true });
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new AdminError(400, 'INVALID_JSON');
  }
}
