import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const script = path.join(import.meta.dirname, "check-production-api-host.mjs");

test("accepts bundles without retired API hostnames", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "karvio-api-audit-"));
  try {
    await mkdir(path.join(root, "assets"));
    await writeFile(path.join(root, "assets", "app.js"), 'const api = "https://karma-store-api-9z8m.onrender.com";');
    const result = spawnSync(process.execPath, [script, root], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /check passed/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects bundles containing the retired API hostname", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "karvio-api-audit-"));
  try {
    await mkdir(path.join(root, "assets"));
    await writeFile(path.join(root, "assets", "app.js"), 'const api = "https://karma-store-mansi.onrender.com/api/v1";');
    const result = spawnSync(process.execPath, [script, root], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /karma-store-mansi\.onrender\.com/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
