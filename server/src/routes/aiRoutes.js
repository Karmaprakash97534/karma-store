const express = require("express");
const { randomUUID } = require("node:crypto");

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 30;

const REDIS_RATE_LIMIT_SCRIPT = [
  "local count = redis.call('INCR', KEYS[1])",
  "if count == 1 then redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[1])) end",
  "local ttl = redis.call('PTTL', KEYS[1])",
  "return {count, ttl}",
].join("\n");


function createAiRouter({
  env = process.env,
  fetchImpl = global.fetch,
  redisFetchImpl = fetchImpl,
  now = Date.now,
} = {}) {
  const router = express.Router();
  const requestBuckets = new Map();

  async function forwardShoppingRequest(runtimePath, req, res) {
    if (env.AI_SHOPPING_ENABLED !== "true") {
      return res.status(404).json({ success: false, message: "AI shopping is not enabled." });
    }

    const runtimeUrl = String(env.AGENT_RUNTIME_URL || "").trim().replace(/\/+$/, "");
    const serviceToken = String(env.AGENT_SERVICE_TOKEN || "").trim();
    if (!runtimeUrl || serviceToken.length < 32) {
      return res.status(503).json({ success: false, message: "AI shopping is temporarily unavailable." });
    }

    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    const requestedLimit = req.body?.limit === undefined ? 8 : req.body.limit;
    if (query.length < 2 || query.length > 80 ||
        typeof requestedLimit !== "number" || !Number.isInteger(requestedLimit) ||
        requestedLimit < 1 || requestedLimit > 20) {
      return res.status(400).json({ success: false, message: "Enter a valid search query and result limit." });
    }

    const suppliedRequestId = String(req.get("x-request-id") || "").trim();
    const requestId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(suppliedRequestId)
      ? suppliedRequestId
      : randomUUID();
    res.set("X-Request-ID", requestId);

    const key = req.ip || req.socket.remoteAddress || "unknown";
    const timestamp = now();
    const redisUrl = String(env.UPSTASH_REDIS_REST_URL || "").trim().replace(/\/+$/, "");
    const redisToken = String(env.UPSTASH_REDIS_REST_TOKEN || "").trim();
    let retryAfterSeconds = 0;

    if (redisUrl && redisToken) {
      try {
        const digest = require("node:crypto").createHash("sha256").update(key).digest("hex");
        const rateKey = `karvio:ai:rate:${digest}`;
        const rateResponse = await redisFetchImpl(`${redisUrl}/pipeline`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${redisToken}`,
          },
          body: JSON.stringify([[
            "EVAL", REDIS_RATE_LIMIT_SCRIPT, "1", rateKey,
            String(WINDOW_MS), String(MAX_REQUESTS_PER_WINDOW),
          ]]),
          signal: AbortSignal.timeout(2500),
        });
        if (!rateResponse.ok) throw new Error("Redis rate-limit request failed");
        const payload = await rateResponse.json();
        const result = Array.isArray(payload) ? payload[0]?.result : null;
        if (!Array.isArray(result) || !Number.isFinite(Number(result[0])) ||
            !Number.isFinite(Number(result[1]))) {
          throw new Error("Redis rate-limit response was invalid");
        }
        if (Number(result[0]) > MAX_REQUESTS_PER_WINDOW) {
          retryAfterSeconds = Math.max(1, Math.ceil(Number(result[1]) / 1000));
        }
      } catch {
        return res.status(503).json({ success: false, message: "AI shopping rate limiter is temporarily unavailable." });
      }
    } else {
      // Local development fallback only. Production must configure shared Upstash Redis.
      if (env.NODE_ENV === "production") {
        return res.status(503).json({ success: false, message: "AI shopping rate limiter is not configured." });
      }
      let bucket = requestBuckets.get(key);
      if (!bucket || timestamp >= bucket.resetAt) {
        bucket = { count: 0, resetAt: timestamp + WINDOW_MS };
      }
      bucket.count += 1;
      requestBuckets.set(key, bucket);
      if (requestBuckets.size > 5000) {
        for (const [bucketKey, value] of requestBuckets) {
          if (timestamp >= value.resetAt) requestBuckets.delete(bucketKey);
        }
      }
      if (bucket.count > MAX_REQUESTS_PER_WINDOW) {
        retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - timestamp) / 1000));
      }
    }

    if (retryAfterSeconds > 0) {
      res.set("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({ success: false, message: "Too many AI search requests. Try again shortly." });
    }

    try {
      const response = await fetchImpl(`${runtimeUrl}${runtimePath}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${serviceToken}`,
          "x-request-id": requestId,
        },
        body: JSON.stringify({ query, limit: requestedLimit }),
        signal: AbortSignal.timeout(6500),
      });

      if (!response.ok) {
        return res.status(503).json({ success: false, message: "AI shopping is temporarily unavailable." });
      }

      const result = await response.json();
      if (!result || !Array.isArray(result.products) ||
          !Number.isInteger(result.count) || result.count !== result.products.length ||
          result.products.length > requestedLimit || typeof result.query !== "string" ||
          result.query.length > 80 || typeof result.request_id !== "string") {
        return res.status(502).json({ success: false, message: "AI shopping returned an invalid response." });
      }
      if (runtimePath.endsWith("/recommend") &&
          (typeof result.answer !== "string" || result.answer.length > 3000)) {
        return res.status(502).json({ success: false, message: "AI shopping returned an invalid recommendation." });
      }

      return res.json({ ...result, success: true });
    } catch {
      return res.status(503).json({ success: false, message: "AI shopping is temporarily unavailable." });
    }
  }


  router.post("/support/answer", async (req, res) => {
    if (env.AI_SUPPORT_ENABLED !== "true") {
      return res.status(404).json({ success: false, message: "AI support is not enabled." });
    }
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length < 3 || message.length > 1000) {
      return res.status(400).json({ success: false, message: "Enter a message between 3 and 1000 characters." });
    }

    const runtimeUrl = String(env.AGENT_RUNTIME_URL || "").trim().replace(/\\/+$/, "");
    const serviceToken = String(env.AGENT_SERVICE_TOKEN || "").trim();
    if (!runtimeUrl || serviceToken.length < 32) {
      return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
    }

    const clientKey = req.ip || req.socket.remoteAddress || "unknown";
    const redisUrl = String(env.UPSTASH_REDIS_REST_URL || "").trim().replace(/\\/+$/, "");
    const redisToken = String(env.UPSTASH_REDIS_REST_TOKEN || "").trim();
    const supportWindow = 60_000;
    const supportLimit = 10;
    if (redisUrl && redisToken) {
      try {
        const digest = require("node:crypto").createHash("sha256").update(clientKey).digest("hex");
        const response = await redisFetchImpl(`${redisUrl}/pipeline`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${redisToken}` },
          body: JSON.stringify([[
            "EVAL", REDIS_RATE_LIMIT_SCRIPT, "1", `karvio:ai:support:${digest}`,
            String(supportWindow), String(supportLimit),
          ]]),
          signal: AbortSignal.timeout(2500),
        });
        if (!response.ok) throw new Error("Support rate limiter unavailable");
        const data = await response.json();
        const result = Array.isArray(data) ? data[0]?.result : null;
        if (!Array.isArray(result) || !Number.isFinite(Number(result[0])) || !Number.isFinite(Number(result[1]))) {
          throw new Error("Invalid support rate-limit response");
        }
        if (Number(result[0]) > supportLimit) {
          res.set("Retry-After", String(Math.max(1, Math.ceil(Number(result[1]) / 1000))));
          return res.status(429).json({ success: false, message: "Too many support messages. Please try again shortly." });
        }
      } catch {
        return res.status(503).json({ success: false, message: "AI support rate limiter is temporarily unavailable." });
      }
    } else {
      if (env.NODE_ENV === "production") {
        return res.status(503).json({ success: false, message: "AI support rate limiter is not configured." });
      }
      const timestamp = now();
      let bucket = requestBuckets.get(`support:${clientKey}`);
      if (!bucket || timestamp >= bucket.resetAt) bucket = { count: 0, resetAt: timestamp + supportWindow };
      bucket.count += 1;
      requestBuckets.set(`support:${clientKey}`, bucket);
      if (bucket.count > supportLimit) {
        res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - timestamp) / 1000))));
        return res.status(429).json({ success: false, message: "Too many support messages. Please try again shortly." });
      }
    }

    const requestId = randomUUID();
    res.set("X-Request-ID", requestId);
    try {
      const response = await fetchImpl(`${runtimeUrl}/internal/v1/support/answer`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${serviceToken}`,
          "x-request-id": requestId,
        },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(6500),
      });
      if (!response.ok) {
        return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
      }
      const result = await response.json();
      if (!result || typeof result.answer !== "string" || result.answer.length > 3000 ||
          typeof result.intent !== "string" || typeof result.escalation_required !== "boolean" ||
          typeof result.request_id !== "string") {
        return res.status(502).json({ success: false, message: "AI support returned an invalid response." });
      }
      return res.json({
        success: true,
        request_id: requestId,
        answer: result.answer,
        intent: result.intent,
        escalation_required: result.escalation_required,
      });
    } catch {
      return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
    }
  });

  router.post("/shopping/search", (req, res) =>
    forwardShoppingRequest("/internal/v1/shopping/search", req, res));
  router.post("/shopping/recommend", (req, res) =>
    forwardShoppingRequest("/internal/v1/shopping/recommend", req, res));

  return router;
}

const router = createAiRouter();
router.createAiRouter = createAiRouter;

module.exports = router;
