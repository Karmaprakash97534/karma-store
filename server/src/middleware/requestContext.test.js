const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createRequestContext } = require("../middleware/requestContext");

test("adds a request ID response header and request property", () => {
  const response = new EventEmitter();
  response.setHeader = (name, value) => { response.header = [name, value]; };
  response.statusCode = 200;
  const request = { method: "GET", baseUrl: "/api/v1/products", route: { path: "/" } };
  let nextCalled = false;

  createRequestContext({ idFactory: () => "req-test-123", logger: () => {} })(
    request,
    response,
    () => { nextCalled = true; }
  );

  assert.equal(request.requestId, "req-test-123");
  assert.deepEqual(response.header, ["X-Request-Id", "req-test-123"]);
  assert.equal(nextCalled, true);
});

test("logs a bounded structured completion record without query strings", () => {
  const response = new EventEmitter();
  response.setHeader = () => {};
  response.statusCode = 200;
  const request = { method: "GET", path: "/api/v1/products?email=private@example.com" };
  const records = [];
  let time = 100;

  createRequestContext({
    idFactory: () => "req-test-456",
    now: () => time,
    logger: (record) => records.push(record),
  })(request, response, () => {});

  time = 137;
  response.statusCode = 304;
  response.emit("finish");

  assert.deepEqual(records, [{
    event: "http_request_completed",
    requestId: "req-test-456",
    method: "GET",
    route: "unmatched",
    statusCode: 304,
    durationMs: 37,
  }]);
  assert.equal(JSON.stringify(records).includes("private@example.com"), false);
});

test("uses an Express route template instead of a concrete request URL", () => {
  const response = new EventEmitter();
  response.setHeader = () => {};
  response.statusCode = 201;
  const request = {
    method: "POST",
    baseUrl: "/api/v1/orders",
    route: { path: "/:orderId" },
  };
  const records = [];

  createRequestContext({
    idFactory: () => "req-test-789",
    logger: (record) => records.push(record),
  })(request, response, () => {});

  response.emit("finish");
  assert.equal(records[0].route, "/api/v1/orders/:orderId");
});
