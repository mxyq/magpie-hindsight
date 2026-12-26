import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { nextVersion, today } from "../scripts/version.mjs";

test("time-based version bumps the daily counter and resets on a new day", () => {
  assert.equal(nextVersion("2026.12.26.1", "2026.12.26"), "2026.12.26.2");
  assert.equal(nextVersion("2026.12.26.9", "2026.12.26"), "2026.12.26.10");
  assert.equal(nextVersion("2026.12.25.7", "2026.12.26"), "2026.12.26.1");
  assert.equal(nextVersion("0.2.0", "2026.12.26"), "2026.12.26.1");
  assert.equal(nextVersion(undefined, "2026.12.26"), "2026.12.26.1");
});

test("today formats as YYYY.MM.DD", () => {
  assert.equal(today(new Date(2026, 0, 5)), "2026.01.05");
  assert.match(today(), /^\d{4}\.\d{2}\.\d{2}$/);
});

test("package.json version follows the time-based format", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(manifest.version, /^\d{4}\.\d{2}\.\d{2}\.\d+$/);
});
