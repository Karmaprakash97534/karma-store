"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const requireAdmin = require("./requireAdmin");

function responseRecorder() {
  const response = { statusCode: 200, body: null };
  response.status = (code) => {
    response.statusCode = code;
    return response;
  };
  response.json = (body) => {
    response.body = body;
    return response;
  };
  return response;
}

test("rejects requests without an admin bearer token", () => {
  const response = responseRecorder();
  let nextCalled = false;
  requireAdmin({ get: () => undefined }, response, () => { nextCalled = true; });

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.success, false);
  assert.equal(nextCalled, false);
});

test("rejects malformed authorization schemes", () => {
  const response = responseRecorder();
  let nextCalled = false;
  requireAdmin({ get: () => "Basic abc123" }, response, () => { nextCalled = true; });

  assert.equal(response.statusCode, 401);
  assert.match(response.body.message, /Admin login required/i);
  assert.equal(nextCalled, false);
});
