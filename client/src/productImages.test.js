import test from "node:test";
import assert from "node:assert/strict";
import { getProductImage, productImageBySlug } from "./productImages.js";

test("all 28 live catalogue slugs have distinct image URLs", () => {
  const urls = Object.values(productImageBySlug);
  assert.equal(Object.keys(productImageBySlug).length, 28);
  assert.equal(new Set(urls).size, 28);
  assert.ok(urls.every((url) => /^https:\/\//.test(url)));
});

test("placeholder API image is replaced by the mapped product image", () => {
  assert.equal(
    getProductImage({
      slug: "black-zip-hoodie",
      image: "https://placehold.co/600x750?text=Black+Zip+Hoodie",
      category: "Hoodies",
    }),
    productImageBySlug["black-zip-hoodie"],
  );
});

test("a real product image already stored in the API is preserved", () => {
  const image = "https://cdn.example.com/real-product.jpg";
  assert.equal(getProductImage({ slug: "black-zip-hoodie", image }), image);
});

test("unknown products receive the category fallback instead of a placeholder", () => {
  assert.equal(
    getProductImage({ slug: "unknown-product", image: "https://placehold.co/1", category: "Fashion" }),
    "/images/fashion-product.svg",
  );
});

test("null product while loading does not crash the storefront image resolver", () => {
  assert.equal(getProductImage(null), "/images/fashion-product.svg");
  assert.equal(getProductImage(undefined), "/images/fashion-product.svg");
});

test("placeholder domains are detected and replaced", () => {
  for (const image of [
    "https://placehold.co/600x750",
    "https://placeholder.com/600x750",
    "https://via.placeholder.com/600x750",
  ]) {
    assert.equal(
      getProductImage({ slug: "black-zip-hoodie", image }),
      productImageBySlug["black-zip-hoodie"],
    );
  }
});
