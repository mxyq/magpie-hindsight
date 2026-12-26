import test from "node:test";
import assert from "node:assert/strict";
import { configuration } from "../lib/config.mjs";
import { Hindsight } from "../lib/hindsight.mjs";
import { testConnection } from "../page/probe.mjs";

function capture(calls) {
  return async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/memories/recall")) return Response.json({ results: [{ text: "remembered" }] });
    if (url.endsWith("/health")) return Response.json({ status: "healthy", database: "connected" });
    if (url.includes("/v1/default/banks?")) return Response.json({ banks: [{ bank_id: "magpie-3421" }], total: 1 });
    if (url.endsWith("/stats")) return Response.json({ bank_id: "magpie-3421", total_documents: 3, total_nodes: 9 });
    if (url.includes("/operations/")) return Response.json({ operation_id: "operation-test", status: "completed" });
    throw new Error("unexpected " + url);
  };
}

test("API key is sent as a bearer token on every Hindsight request", async () => {
  const calls = [];
  const config = configuration({ hindsight_api: "https://api.hindsight.ai", allowRemote: true, api_key: "unit-test-token", bank: "magpie-3421" });
  const client = new Hindsight(config, capture(calls));
  assert.deepEqual(await client.recall("hello"), ["remembered"]);
  await client.operation("operation-test");
  assert.equal(calls.length, 2);
  for (const call of calls) assert.equal(call.init.headers.Authorization, "Bearer unit-test-token");
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
  assert.equal(calls[1].init.headers.Accept, "application/json");
  assert.equal("Authorization" in calls[1].init.headers, true);
});

test("no Authorization header is sent when api_key is empty", async () => {
  const calls = [];
  const client = new Hindsight(configuration(), capture(calls));
  await client.recall("hello");
  assert.equal("Authorization" in calls[0].init.headers, false);
});

test("connection check authenticates against the official cloud API", async () => {
  const calls = [];
  const result = await testConnection({
    hindsight_api: "https://api.hindsight.ai", allowRemote: true, api_key: "unit-test-token", bank: "magpie-3421"
  }, capture(calls));
  assert.equal(result.api, "connected");
  assert.equal(result.bankStatus, "accessible");
  assert.equal(result.stats.memories, 9);
  assert.equal(calls.length, 3);
  for (const call of calls) assert.equal(call.init.headers.Authorization, "Bearer unit-test-token");
});
