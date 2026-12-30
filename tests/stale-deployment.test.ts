import test from "node:test";
import assert from "node:assert/strict";
import {
  claimAutomaticReload,
  isStaleDeploymentError,
} from "../lib/monitoring/stale-deployment";

test("recognizes a missing script from Turbopack and webpack", () => {
  for (const error of [
    { name: "ChunkLoadError", message: "" },
    { name: "Error", message: "Failed to load chunk /_next/static/chunks/a.js from module 1" },
    { name: "Error", message: "Loading chunk 12 failed." },
    { name: "TypeError", message: "Failed to fetch dynamically imported module: /a.js" },
  ]) {
    assert.equal(isStaleDeploymentError(error), true, error.message || error.name);
  }
});

test("leaves server and network errors alone", () => {
  for (const message of [
    "An error occurred in the Server Components render.",
    "MongoDB connection failed.",
    "Failed to fetch",
  ]) {
    assert.equal(isStaleDeploymentError({ name: "Error", message }), false, message);
  }
  assert.equal(isStaleDeploymentError(undefined), false);
});

test("reloads once per page, and again for a later deployment", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const start = 1_000_000;
  assert.equal(claimAutomaticReload(storage, "/admin/dashboard", start), true);
  assert.equal(claimAutomaticReload(storage, "/admin/dashboard", start + 5_000), false);
  assert.equal(claimAutomaticReload(storage, "/admin/orders", start + 5_000), true);
  assert.equal(claimAutomaticReload(storage, "/admin/dashboard", start + 120_000), true);
});

test("does not reload when storage is blocked", () => {
  const blocked = {
    getItem: (): string | null => { throw new Error("denied"); },
    setItem: () => { throw new Error("denied"); },
  };
  assert.equal(claimAutomaticReload(blocked, "/admin/dashboard"), false);
});
