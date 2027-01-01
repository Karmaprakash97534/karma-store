"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { LruCache } = require("./lruCache");

test("evicts the least recently used entry at capacity", () => {
  const cache = new LruCache({ maxEntries: 2 });
  cache.set("a", 1).set("b", 2);
  assert.equal(cache.get("a"), 1);
  cache.set("c", 3);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("c"), 3);
});

test("refreshes recency when an existing key is overwritten", () => {
  const cache = new LruCache({ maxEntries: 2 });
  cache.set("a", 1).set("b", 2).set("a", 3).set("c", 4);
  assert.equal(cache.get("a"), 3);
  assert.equal(cache.get("b"), undefined);
});

test("expires entries using the configured TTL", () => {
  let now = 100;
  const cache = new LruCache({ maxEntries: 2, ttlMs: 50, now: () => now });
  cache.set("product:1", { price: 10 });
  now = 149;
  assert.deepEqual(cache.get("product:1"), { price: 10 });
  now = 150;
  assert.equal(cache.get("product:1"), undefined);
});

test("supports has, delete, clear and size", () => {
  const cache = new LruCache({ maxEntries: 3 });
  cache.set("a", false).set("b", 2);
  assert.equal(cache.has("a"), true);
  assert.equal(cache.delete("a"), true);
  assert.equal(cache.has("a"), false);
  assert.equal(cache.size, 1);
  cache.clear();
  assert.equal(cache.size, 0);
});

test("validates capacity and TTL configuration", () => {
  assert.throws(() => new LruCache({ maxEntries: 0 }), /maxEntries/);
  assert.throws(() => new LruCache({ ttlMs: -1 }), /ttlMs/);
  assert.throws(() => new LruCache({ now: 1 }), /now/);
});
