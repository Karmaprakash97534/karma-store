const { randomUUID } = require("node:crypto");

function createRequestContext({
  idFactory = randomUUID,
  now = () => Date.now(),
  logger = (entry) => console.log(JSON.stringify(entry)),
} = {}) {
  return function requestContext(req, res, next) {
    const requestId = idFactory();
    const startedAt = now();

    req.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);

    res.on("finish", () => {
      const routePath = req.route && req.route.path
        ? String(req.route.path)
        : "unmatched";
      const route = req.baseUrl
        ? `${req.baseUrl}${routePath}`
        : routePath;

      logger({
        event: "http_request_completed",
        requestId,
        method: req.method,
        route,
        statusCode: res.statusCode,
        durationMs: Math.max(0, now() - startedAt),
      });
    });

    next();
  };
}

module.exports = { createRequestContext };
