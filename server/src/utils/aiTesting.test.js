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


test("clamps limits to the supported range", () => {
  const minimum = generateTestPlan({ module: "cart", limit: 0 });
  const negative = generateTestPlan({ module: "cart", limit: -20 });
  assert.equal(minimum.total, 1);
  assert.equal(negative.total, 1);
});

test("priority filtering is case-insensitive", () => {
  const result = generateTestPlan({ module: "seller", priority: "CRITICAL" });
  assert.ok(result.total > 0);
  assert.ok(result.testCases.every((item) => item.priority === "critical"));
});

test("returns an empty plan when a valid priority has no matching cases", () => {
  const result = generateTestPlan({ module: "cart", priority: "critical" });
  assert.equal(result.total, 0);
  assert.deepEqual(result.testCases, []);
});

test("does not claim generated test cases were executed", () => {
  for (const module of VALID_MODULES) {
    const result = generateTestPlan({ module });
    assert.equal(result.executionPerformed, false);
    assert.ok(result.testCases.every((item) => item.status === "not-run"));
  }
});

test("uses unique test case IDs across all marketplace modules", () => {
  const ids = VALID_MODULES.flatMap((module) =>
    generateTestPlan({ module }).testCases.map((item) => item.id)
  );
  assert.equal(new Set(ids).size, ids.length);
});

test("returns consistent module and priority metadata for every case", () => {
  for (const module of VALID_MODULES) {
    const result = generateTestPlan({ module });
    assert.equal(result.total, result.testCases.length);
    assert.ok(result.testCases.every((item) =>
      item.module === module &&
      ["critical", "high", "medium"].includes(item.priority)
    ));
  }
});
