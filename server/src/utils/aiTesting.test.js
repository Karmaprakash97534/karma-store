"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { generateTestPlan, VALID_MODULES } = require("./aiTesting");

test("exposes the expected KARVIO marketplace modules", () => {
  assert.deepEqual(VALID_MODULES, ["product", "seller", "cart", "order", "security"]);
});

test("generates product test cases with required fields", () => {
  const result = generateTestPlan({ module: "product" });
  assert.equal(result.module, "product");
  assert.equal(result.executionPerformed, false);
  assert.ok(result.total >= 1);
  for (const item of result.testCases) {
    assert.ok(item.id);
    assert.ok(item.title);
    assert.ok(item.testData);
    assert.ok(item.expectedResult);
    assert.equal(item.status, "not-run");
  }
});

test("filters by priority and applies a safe limit", () => {
  const result = generateTestPlan({ module: "order", priority: "critical", limit: 1 });
  assert.equal(result.total, 1);
  assert.equal(result.testCases[0].priority, "critical");
});

test("rejects unknown modules", () => {
  assert.throws(
    () => generateTestPlan({ module: "payments" }),
    (error) => error.code === "INVALID_TEST_MODULE"
  );
});

test("normalizes module names and caps excessive limits", () => {
  const result = generateTestPlan({ module: " ORDER ", limit: 500 });
  assert.equal(result.module, "order");
  assert.equal(result.total, 7);
});
