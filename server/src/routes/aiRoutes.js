const express = require("express");
const { createRateLimitKey, consumeRateLimit } = require("../utils/sellerRateLimit");
const {
  createUpstashRateLimitKey,
  consumeUpstashRateLimit,
} = require("../utils/upstashRateLimit");

function createAiRouter(options = {}) {
  const router = express.Router();
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || global.fetch;
  const rateLimitCollection = options.rateLimitCollection || null;
  const upstashLimiter = options.upstashLimiter || consumeUpstashRateLimit;

  router.post("/support/answer", async (req, res) => {
    if (String(env.AI_SUPPORT_ENABLED || "").toLowerCase() !== "true") {
      return res.status(503).json({ success: false, message: "AI support is currently unavailable." });
    }

    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length < 4 || message.length > 2000) {
      return res.status(400).json({ success: false, message: "Enter a message between 4 and 2,000 characters." });
    }

    const isProduction = String(env.NODE_ENV || process.env.NODE_ENV || "") === "production";
    try {
      let result;
      if (isProduction) {
        const redisUrl = String(env.UPSTASH_REDIS_REST_URL || "");
        const redisToken = String(env.UPSTASH_REDIS_REST_TOKEN || "");
        if (!redisUrl || !redisToken) {
          return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
        }
        result = await upstashLimiter({
          url: redisUrl,
          token: redisToken,
          key: createUpstashRateLimitKey("ai-support", req.ip || req.socket.remoteAddress || "unknown"),
          limit: 20,
          windowMs: 15 * 60 * 1000,
          fetchImpl,
        });
      } else if (rateLimitCollection) {
        result = await consumeRateLimit({
          collection: rateLimitCollection,
          key: createRateLimitKey("ai-support", req.ip || req.socket.remoteAddress || "unknown"),
          limit: 20,
          windowMs: 15 * 60 * 1000,
        });
      }

      if (result && !result.allowed) {
        res.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
        return res.status(429).json({ success: false, message: "Too many AI support requests. Please try again later." });
      }
    } catch (error) {
      console.error("AI support rate limit error:", error.message);
      return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
    }

    const runtimeUrl = String(env.AGENT_RUNTIME_URL || "").replace(/\\/+$/, "");
    const serviceToken = String(env.AGENT_SERVICE_TOKEN || "");
    if (!runtimeUrl || serviceToken.length < 32 || typeof fetchImpl !== "function") {
      return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
    }

    try {
      const response = await fetchImpl(runtimeUrl + "/internal/v1/support/answer", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + serviceToken,
        },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
      }
      const data = await response.json();
      if (!data || typeof data.answer !== "string" || typeof data.intent !== "string") {
        return res.status(502).json({ success: false, message: "AI support returned an invalid response." });
      }
      return res.json({
        success: true,
        request_id: typeof data.request_id === "string" ? data.request_id : null,
        intent: data.intent,
        answer: data.answer,
        escalation_required: Boolean(data.escalation_required),
      });
    } catch (error) {
      console.error("AI support runtime error:", error.message);
      return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
    }
  });

  return router;
}

module.exports = { createAiRouter };
