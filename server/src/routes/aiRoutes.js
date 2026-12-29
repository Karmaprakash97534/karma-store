const express = require("express");

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 30;

function createAiRouter({
  env = process.env,
  fetchImpl = global.fetch,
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
    const requestedLimit = req.body?.limit === undefined ? 8 : Number(req.body.limit);
    if (query.length < 2 || query.length > 80 ||
        !Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 20) {
      return res.status(400).json({ success: false, message: "Enter a valid search query and result limit." });
    }

    const key = req.ip || req.socket.remoteAddress || "unknown";
    const timestamp = now();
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
      res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - timestamp) / 1000))));
      return res.status(429).json({ success: false, message: "Too many AI search requests. Try again shortly." });
    }

    try {
      const response = await fetchImpl(`${runtimeUrl}${runtimePath}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${serviceToken}`,
        },
        body: JSON.stringify({ query, limit: requestedLimit }),
        signal: AbortSignal.timeout(6500),
      });

      if (!response.ok) {
        return res.status(503).json({ success: false, message: "AI shopping is temporarily unavailable." });
      }

      const result = await response.json();
      if (!result || !Array.isArray(result.products) || typeof result.count !== "number") {
        return res.status(502).json({ success: false, message: "AI shopping returned an invalid response." });
      }
      if (runtimePath.endsWith("/recommend") && typeof result.answer !== "string") {
        return res.status(502).json({ success: false, message: "AI shopping returned an invalid recommendation." });
      }

      return res.json({ success: true, ...result });
    } catch {
      return res.status(503).json({ success: false, message: "AI shopping is temporarily unavailable." });
    }
  }

  router.post("/shopping/search", (req, res) =>
    forwardShoppingRequest("/internal/v1/shopping/search", req, res));
  router.post("/shopping/recommend", (req, res) =>
    forwardShoppingRequest("/internal/v1/shopping/recommend", req, res));

  return router;
}

const router = createAiRouter();
router.createAiRouter = createAiRouter;

module.exports = router;
