import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const mockFetch = path.join(directory, "test", "google-mock.mjs");
const token = "local-test-token-for-search-service";
let child;
let baseUrl;
let childOutput = "";

async function unusedPort() {
  const listener = net.createServer();
  await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

before(async () => {
  const port = await unusedPort();
  baseUrl = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ["--import", pathToFileURL(mockFetch).href, "server.mjs"], {
    cwd: directory,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: String(port), LEAD_SEARCH_TOKEN: token, GOOGLE_MAPS_API_KEY: "test-only-key" },
  });
  child.stdout.setEncoding("utf8").on("data", (chunk) => { childOutput += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { childOutput += chunk; });

  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Search service exited with code ${child.exitCode}: ${childOutput}`);
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch { /* Wait for the local service to start. */ }
    await delay(50);
  }
  throw new Error("Search service did not start in time");
});

after(async () => {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    delay(2000),
  ]);
});

async function search(niche) {
  return fetch(`${baseUrl}/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      niche, state: "SP", stateName: "São Paulo",
      cityId: null, cityName: null, quantity: 10,
    }),
  });
}

test("finds leads with an alternate query when the first Places query returns none", async () => {
  const response = await search("eletricistas");
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.leads.length, 1);
  assert.equal(payload.leads[0].company, "Eletricista de Teste");
});

test("keeps a successful empty result when the first three query variants find nothing", async () => {
  const response = await search("marceneiros");
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(payload.leads, []);
});

test("reports upstream failure when the initial and fallback queries all fail", async () => {
  const response = await search("encanadores");
  const payload = await response.json();

  assert.equal(response.status, 502);
  assert.equal(payload.error, "search-unavailable");
});
