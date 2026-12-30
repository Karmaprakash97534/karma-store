const test = require("node:test");
const assert = require("node:assert/strict");
const businessWriteFreeze = require("../middleware/businessWriteFreeze");

function invoke(method, enabled) {
  const previous = process.env.BUSINESS_WRITE_FREEZE;
  process.env.BUSINESS_WRITE_FREEZE = enabled ? "true" : "false";
  const response = {
    headers: {},
    statusCode: 200,
    body: null,
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let nextCalled = false;
  businessWriteFreeze({ method }, response, () => { nextCalled = true; });
  if (previous === undefined) delete process.env.BUSINESS_WRITE_FREEZE;
  else process.env.BUSINESS_WRITE_FREEZE = previous;
  return { response, nextCalled };
}

test("allows reads during a write freeze", () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    const { response, nextCalled } = invoke(method, true);
    assert.equal(nextCalled, true, method);
    assert.equal(response.statusCode, 200, method);
  }
});

test("blocks every business mutation method during a write freeze", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const { response, nextCalled } = invoke(method, true);
    assert.equal(nextCalled, false, method);
    assert.equal(response.statusCode, 503, method);
    assert.equal(response.body.code, "BUSINESS_WRITE_FREEZE", method);
    assert.equal(response.headers["Retry-After"], "300", method);
  }
});

test("does not block mutations when the freeze is disabled", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const { response, nextCalled } = invoke(method, false);
    assert.equal(nextCalled, true, method);
    assert.equal(response.statusCode, 200, method);
  }
});
