"use strict";

const crypto = require("crypto");

const INCREMENT_SCRIPT = [
  "local count = redis.call('INCR', KEYS[1])",
  "if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end",
  "local ttl = redis.call('PTTL', KEYS[1])",
  "return { count, ttl }",
].join("\n");

function createUpstashRateLimitKey(bucket, identifier) {
  const digest = crypto.createHash("sha256").update(String(identifier || "unknown")).digest("hex");
  return "karvio:ratelimit:" + String(bucket) + ":" + digest;
}

async function consumeUpstashRateLimit({
  url,
  token,
  key,
  limit,
  windowMs,
  fetchImpl = global.fetch,
}) {
  if (
    typeof url !== "string" || !url.trim() ||
    typeof token !== "string" || !token.trim() ||
    typeof key !== "string" || !key.trim() ||
    !Number.isInteger(limit) || limit < 1 ||
    !Number.isFinite(windowMs) || windowMs < 1 ||
    typeof fetchImpl !== "function"
  ) {
    throw new TypeError("Upstash URL, token, key, positive limit, windowMs, and fetch implementation are required.");
  }

  const response = await fetchImpl(url.trim().replace(/\/+$/, ""), {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: JSON.stringify(["EVAL", INCREMENT_SCRIPT, "1", key, String(Math.ceil(windowMs))]),
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) throw new Error("Upstash rate-limit request failed with HTTP " + response.status);
  const payload = await response.json();
  if (payload?.error) throw new Error("Upstash rate-limit command failed.");

  const result = payload?.result;
  if (!Array.isArray(result) || !Number.isFinite(Number(result[0]))) {
    throw new Error("Upstash returned an invalid rate-limit response.");
  }

  const count = Number(result[0]);
  const ttlMs = Math.max(0, Number(result[1]) || 0);
  return {
    allowed: count <= limit,
    count,
    retryAfterMs: ttlMs,
  };
}

module.exports = { createUpstashRateLimitKey, consumeUpstashRateLimit };
