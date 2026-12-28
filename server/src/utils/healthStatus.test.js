const test = require("node:test");
const assert = require("node:assert/strict");
const { getHealthStatus } = require("./healthStatus");

test("reports healthy only when MongoDB is connected", () => {
  const result = getHealthStatus(1);
  assert.equal(result.httpStatus, 200);
  assert.deepEqual(result.body, {
    success: true,
    status: "healthy",
    message: "KARVIO API is running",
    database: "connected",
  });
});

test("returns service unavailable when MongoDB is disconnected", () => {
  for (const readyState of [0, 2, 3]) {
    const result = getHealthStatus(readyState);
    assert.equal(result.httpStatus, 503);
    assert.equal(result.body.success, false);
    assert.equal(result.body.status, "degraded");
    assert.equal(result.body.database, "disconnected");
  }
});
