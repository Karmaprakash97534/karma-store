const test = require("node:test");
const assert = require("node:assert/strict");
const checkoutMaintenance = require("../middleware/checkoutMaintenance");

function responseRecorder() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("checkout proceeds when maintenance mode is disabled", () => {
  const previous = process.env.CHECKOUT_MAINTENANCE_MODE;
  delete process.env.CHECKOUT_MAINTENANCE_MODE;
  const res = responseRecorder();
  let continued = false;

  checkoutMaintenance({}, res, () => { continued = true; });

  assert.equal(continued, true);
  assert.equal(res.statusCode, 200);
  if (previous === undefined) delete process.env.CHECKOUT_MAINTENANCE_MODE;
  else process.env.CHECKOUT_MAINTENANCE_MODE = previous;
});

test("checkout writes are rejected while maintenance mode is enabled", () => {
  const previous = process.env.CHECKOUT_MAINTENANCE_MODE;
  process.env.CHECKOUT_MAINTENANCE_MODE = "true";
  const res = responseRecorder();
  let continued = false;

  checkoutMaintenance({}, res, () => { continued = true; });

  assert.equal(continued, false);
  assert.equal(res.statusCode, 503);
  assert.equal(res.headers["Retry-After"], "300");
  assert.equal(res.body.code, "CHECKOUT_MAINTENANCE");
  if (previous === undefined) delete process.env.CHECKOUT_MAINTENANCE_MODE;
  else process.env.CHECKOUT_MAINTENANCE_MODE = previous;
});
