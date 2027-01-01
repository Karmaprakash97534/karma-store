"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { topKProducts } = require("./topKProducts");

test("returns the highest K scores in descending order", () => {
  const products = [{ id: "a", score: 2 }, { id: "b", score: 9 }, { id: "c", score: 5 }, { id: "d", score: 7 }];
  assert.deepEqual(topKProducts(products, 2).map((p) => p.id), ["b", "d"]);
});

test("preserves original order for equal scores", () => {
  const products = [{ id: "first", score: 8 }, { id: "second", score: 8 }, { id: "third", score: 8 }];
  assert.deepEqual(topKProducts(products, 2).map((p) => p.id), ["first", "second"]);
});

test("supports custom scoring and K larger than catalogue", () => {
  const products = [{ id: "a", popularity: 2 }, { id: "b", popularity: 4 }];
  assert.deepEqual(topKProducts(products, 10, (p) => p.popularity), [...products].reverse());
});

test("returns empty for zero K or empty catalogue", () => {
  assert.deepEqual(topKProducts([{ score: 1 }], 0), []);
  assert.deepEqual(topKProducts([], 4), []);
});

test("rejects invalid limits, catalogue and scores", () => {
  assert.throws(() => topKProducts({}, 2), /array/);
  assert.throws(() => topKProducts([], -1), /non-negative/);
  assert.throws(() => topKProducts([{ score: Infinity }], 1), /finite numeric score/);
});
