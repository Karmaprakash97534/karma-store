import test from "node:test";
import assert from "node:assert/strict";
import { getAvailableStock, getProductDetailSelection, hasAvailableStock, parseProductList } from "./productDetailUtils.js";

test("parses direct product arrays", () => {
  const products = [{ _id: "p1" }];
  assert.deepEqual(parseProductList(products), products);
});

test("parses products property", () => {
  const products = [{ _id: "p1" }];
  assert.deepEqual(parseProductList({ products }), products);
});

test("parses data array", () => {
  const products = [{ _id: "p1" }];
  assert.deepEqual(parseProductList({ data: products }), products);
});

test("parses data.products", () => {
  const products = [{ _id: "p1" }];
  assert.deepEqual(parseProductList({ data: { products } }), products);
});

test("invalid API shapes return an empty list", () => {
  assert.deepEqual(parseProductList(null), []);
  assert.deepEqual(parseProductList({ data: null }), []);
  assert.deepEqual(parseProductList({ products: {} }), []);
});

test("only finite positive stock is purchasable", () => {
  for (const stock of [0, -1, null, undefined, "unknown", NaN, Infinity]) {
    assert.equal(hasAvailableStock({ stock }), false);
    assert.equal(getAvailableStock({ stock }), 0);
  }
  for (const stock of [1, 3, "5"]) {
    assert.equal(hasAvailableStock({ stock }), true);
    assert.ok(getAvailableStock({ stock }) > 0);
  }
});

test("null product is safely treated as unavailable", () => {
  assert.equal(hasAvailableStock(null), false);
  assert.equal(getAvailableStock(undefined), 0);
});


test("resets product-specific selections when navigating to a different product", () => {
  assert.deepEqual(getProductDetailSelection({ sizes: ["XL", "M"], stock: 8 }), {
    selectedSize: "XL",
    quantity: 1,
    selectedImage: "",
  });
});

test("uses One Size and clears the image for products without size options", () => {
  assert.deepEqual(getProductDetailSelection({ stock: 2 }), {
    selectedSize: "One Size",
    quantity: 1,
    selectedImage: "",
  });
});
