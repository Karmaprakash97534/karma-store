import test from "node:test";
import assert from "node:assert/strict";
import { paginateProducts } from "./cataloguePagination.js";

const products = Array.from({ length: 25 }, (_, index) => ({ id: index + 1 }));

test("shows the first page with the configured page size", () => {
  const result = paginateProducts(products, 1, 12);
  assert.deepEqual(result.items.map((item) => item.id), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.equal(result.pageStart, 0);
  assert.equal(result.pageEnd, 12);
  assert.equal(result.totalPages, 3);
});

test("shows the remaining products on the final page", () => {
  const result = paginateProducts(products, 3, 12);
  assert.deepEqual(result.items.map((item) => item.id), [25]);
  assert.equal(result.pageStart, 24);
  assert.equal(result.pageEnd, 25);
});

test("clamps requested pages below one and above the last page", () => {
  assert.equal(paginateProducts(products, 0, 12).page, 1);
  assert.equal(paginateProducts(products, 99, 12).page, 3);
});

test("returns an empty page safely when there are no products", () => {
  const result = paginateProducts([], 5, 12);
  assert.deepEqual(result.items, []);
  assert.equal(result.page, 1);
  assert.equal(result.totalPages, 1);
  assert.equal(result.pageStart, 0);
  assert.equal(result.pageEnd, 0);
});

test("normalizes invalid page sizes and page numbers", () => {
  assert.equal(paginateProducts(products, "not-a-page", 0).page, 1);
  assert.equal(paginateProducts(products, 2, 0).items.length, 12);
});

test("handles a partial second page without skipping products", () => {
  const result = paginateProducts(products, 2, 12);
  assert.deepEqual(result.items.map((item) => item.id), Array.from({ length: 12 }, (_, i) => i + 13));
  assert.equal(result.pageEnd, 24);
});
