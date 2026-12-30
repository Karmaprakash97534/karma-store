const express = require("express");

function createAiRouter(options = {}) {
  const router = express.Router();
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const rateLimiter = options.rateLimiter;

  if (typeof rateLimiter === "function") {
    router.use("/support/answer", rateLimiter);
  }

  router.post("/support/answer", async (req, res) => {
    if (String(env.AI_SUPPORT_ENABLED).toLowerCase() !== "true") {
      return res.status(503).json({ success: false, message: "AI support is unavailable." });
    }

    if (env.NODE_ENV === "production" && typeof rateLimiter !== "function") {
      return res.status(503).json({ success: false, message: "AI support is temporarily unavailable." });
    }

    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length < 5 || message.length > 2000) {
      return res.status(400).json({ success: false, message: "Message must be between 5 and 2000 characters." });
    }

    const runtimeUrl = String(env.AGENT_RUNTIME_URL || "").trim().replace(/\/+$/, "");
    const serviceToken = String(env.AGENT_SERVICE_TOKEN || "");
    let parsedUrl;
    try {
      parsedUrl = new URL(runtimeUrl);
    } catch {
      return res.status(503).json({ success: false, message: "AI support is not configured." });
    }

    if (!["https:", "http:"].includes(parsedUrl.protocol) ||
        (parsedUrl.protocol === "http:" && !["localhost", "127.0.0.1"].includes(parsedUrl.hostname)) ||
        serviceToken.length < 40) {
      return res.status(503).json({ success: false, message: "AI support is not configured." });
    }

    try {
      const upstream = await fetchImpl(`${runtimeUrl}/internal/v1/support/answer`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${serviceToken}`,
        },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) {
        return res.status(502).json({ success: false, message: "AI support could not process the request." });
      }

      const payload = await upstream.json();
      return res.status(200).json({
        success: true,
        request_id: payload.request_id,
        intent: payload.intent,
        answer: payload.answer,
        escalation_required: Boolean(payload.escalation_required),
      });
    } catch {
      return res.status(502).json({ success: false, message: "AI support is temporarily unavailable." });
    }
  });

  return router;
}

module.exports = { createAiRouter };
