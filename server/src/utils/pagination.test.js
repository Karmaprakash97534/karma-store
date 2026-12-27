"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parsePagination } = require("./pagination");

test("keeps legacy catalogue requests unpaginated unless requested", () => {
  assert.deepEqual(parsePagination({}), { enabled: false });
});

test("uses safe defaults when only page is supplied", () => {
  assert.deepEqual(parsePagination({ page: "2" }), {
    enabled: true,
    value: { page: 2, limit: 24, skip: 24 },
  });
});

test("caps page size at 100", () => {
  assert.deepEqual(parsePagination({ page: "3", limit: "500" }), {
    enabled: true,
    value: { page: 3, limit: 100, skip: 200 },
  });
});

test("rejects zero, negative, decimal, and non-numeric values", () => {
  for (const query of [{ page: "0" }, { page: "-1" }, { page: "1.5" }, { limit: "abc" }]) {
    assert.match(parsePagination(query).error, /positive whole numbers/i);
  }
});

test("rejects unsafe integer values", () => {
  assert.match(parsePagination({ page: "999999999999999999999" }).error, /supported range/i);
});
