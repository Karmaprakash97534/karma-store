const express = require("express");

const MIN_TOKEN_LENGTH = 40;
const MAX_MESSAGE_LENGTH = 2000;

function createAiRouter(options = {}) {
  const router = express.Router();
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || global.fetch;
  const rateLimiter = options.rateLimiter;

  router.post("/support/answer", async (req, res) => {
    if (env.AI_SUPPORT_ENABLED !== "true") {
      return res.status(503).json({ success: false, message: "AI support is currently unavailable" });
    }

    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length < 2 || message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({ success: false, message: "Message must contain 2 to 2000 characters" });
    }

    const runtimeValue = env.AGENT_RUNTIME_URL;
    const token = env.AGENT_SERVICE_TOKEN;
    let runtimeUrl;
    try {
      runtimeUrl = new URL(runtimeValue);
    } catch {
      return res.status(503).json({ success: false, message: "AI support is not configured" });
    }

    const isLocalRuntime = ["localhost", "127.0.0.1", "agent-runtime"].includes(runtimeUrl.hostname);
    if ((runtimeUrl.protocol !== "https:" && !(runtimeUrl.protocol === "http:" && isLocalRuntime)) ||
        !token || token.length < MIN_TOKEN_LENGTH || typeof fetchImpl !== "function") {
      return res.status(503).json({ success: false, message: "AI support is not configured" });
    }

    // Production must use a shared limiter (e.g. Redis-backed) so limits work
    // across all API replicas. Never silently fall back to per-process limits.
    if (env.NODE_ENV === "production" && typeof rateLimiter !== "function") {
      return res.status(503).json({ success: false, message: "AI support rate limiting is unavailable" });
    }
    if (typeof rateLimiter === "function") {
      try {
        const allowed = await rateLimiter(req);
        if (!allowed) return res.status(429).json({ success: false, message: "Too many AI support requests" });
      } catch {
        return res.status(503).json({ success: false, message: "AI support is temporarily unavailable" });
      }
    }

    try {
      const response = await fetchImpl(new URL("/internal/v1/support/answer", runtimeUrl).toString(), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        return res.status(response.status >= 500 ? 502 : 400).json({
          success: false,
          message: "AI support could not process this request",
        });
      }

      const payload = await response.json();
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return res.status(502).json({ success: false, message: "Invalid AI support response" });
      }
      return res.status(200).json({
        success: true,
        request_id: typeof payload.request_id === "string" ? payload.request_id : null,
        intent: typeof payload.intent === "string" ? payload.intent : "unknown",
        answer: typeof payload.answer === "string" ? payload.answer.slice(0, 4000) : "",
        escalation_required: payload.escalation_required === true,
      });
    } catch {
      return res.status(502).json({ success: false, message: "AI support is temporarily unavailable" });
    }
  });

  return router;
}

module.exports = { createAiRouter };
