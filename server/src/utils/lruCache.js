"use strict";

/**
 * Small bounded LRU cache for non-personalized data.
 * ttlMs=0 disables expiry. Cache keys should include every query dimension
 * that affects the result, and callers must invalidate after catalogue writes.
 */
class LruCache {
  constructor({ maxEntries = 100, ttlMs = 0, now = Date.now } = {}) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) {
      throw new TypeError("maxEntries must be a positive integer.");
    }
    if (!Number.isFinite(ttlMs) || ttlMs < 0) {
      throw new TypeError("ttlMs must be a non-negative number.");
    }
    if (typeof now !== "function") {
      throw new TypeError("now must be a function.");
    }
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.now = now;
    this.entries = new Map();
  }

  get size() {
    this.pruneExpired();
    return this.entries.size;
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== null && entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key, value) {
    if (this.entries.has(key)) this.entries.delete(key);
    const expiresAt = this.ttlMs > 0 ? this.now() + this.ttlMs : null;
    this.entries.set(key, { value, expiresAt });
    this.pruneExpired();
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      this.entries.delete(oldestKey);
    }
    return this;
  }

  delete(key) {
    return this.entries.delete(key);
  }

  clear() {
    this.entries.clear();
  }

  pruneExpired() {
    if (this.ttlMs === 0) return;
    const now = this.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt !== null && entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    }
  }
}

module.exports = { LruCache };
