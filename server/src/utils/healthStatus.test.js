const test = require("node:test");
const assert = require("node:assert/strict");
const { getHealthStatus, getTransactionSupport } = require("./healthStatus");

test("reports database health and replica-set transaction capability", () => {
  const result = getHealthStatus(1, "supported");
  assert.equal(result.httpStatus, 200);
  assert.deepEqual(result.body, {
    success: true,
    status: "healthy",
    message: "KARVIO API is running",
    database: "connected",
    transactions: "supported",
  });
});

test("reports standalone MongoDB as connected but transaction unsupported", () => {
  assert.equal(getTransactionSupport({ isWritablePrimary: true }), "unsupported");
  const result = getHealthStatus(1, "unsupported");
  assert.equal(result.httpStatus, 200);
  assert.equal(result.body.database, "connected");
  assert.equal(result.body.transactions, "unsupported");
});

test("recognizes replica sets and sharded clusters", () => {
  assert.equal(getTransactionSupport({ setName: "rs0" }), "supported");
  assert.equal(getTransactionSupport({ msg: "isdbgrid" }), "supported");
});

test("returns unknown when topology metadata is unavailable", () => {
  assert.equal(getTransactionSupport(null), "unknown");
  assert.equal(getTransactionSupport({}), "unsupported");
  const result = getHealthStatus(1);
  assert.equal(result.body.transactions, "unknown");
});

test("returns service unavailable when MongoDB is disconnected", () => {
  for (const readyState of [0, 2, 3]) {
    const result = getHealthStatus(readyState);
    assert.equal(result.httpStatus, 503);
    assert.equal(result.body.success, false);
    assert.equal(result.body.status, "degraded");
    assert.equal(result.body.database, "disconnected");
    assert.equal(result.body.transactions, "unknown");
  }
});
