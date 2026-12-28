"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateProductImageSet,
  validateProductImageUrl,
} = require("./productImageValidation");

test("accepts absolute HTTP and HTTPS product image URLs, including CDN query strings", () => {
  assert.equal(
    validateProductImageUrl(
      "https://cdn.example.com/products/shirt.jpg?width=800&format=webp",
      { required: true }
    ),
    null
  );
  assert.equal(
    validateProductImageUrl("http://images.example.com/product"),
    null
  );
});

test("rejects missing, malformed, unsupported-protocol, and credential-bearing image URLs", () => {
  assert.match(validateProductImageUrl("", { required: true }), /genuine product image URL/i);
  assert.match(validateProductImageUrl("not a URL"), /absolute HTTP or HTTPS URL/i);
  assert.match(validateProductImageUrl("javascript:alert(1)"), /absolute HTTP or HTTPS URL/i);
  assert.match(
    validateProductImageUrl("https://user:password@images.example.com/item.jpg"),
    /absolute HTTP or HTTPS URL/i
  );
});

test("rejects known placeholder image hosts and their subdomains", () => {
  for (const image of [
    "https://placehold.co/600x800?text=Product",
    "https://www.placeholder.com/product.png",
    "https://via.placeholder.com/300",
    "https://dummyimage.com/600x800",
    "https://fakeimg.pl/600x800",
    "https://placekitten.com/600/800",
  ]) {
    assert.match(validateProductImageUrl(image), /placeholder image URLs are not allowed/i);
  }
});

test("requires valid primary and gallery image URLs before publication", () => {
  assert.match(
    validateProductImageSet({ image: "", images: [] }),
    /genuine product image URL/i
  );
  assert.match(
    validateProductImageSet({
      image: "https://cdn.example.com/product.jpg",
      images: ["https://placehold.co/400"],
    }),
    /placeholder image URLs are not allowed/i
  );
  assert.equal(
    validateProductImageSet({
      image: "https://cdn.example.com/product.jpg",
      images: ["https://cdn.example.com/alternate.jpg"],
    }),
    null
  );
});
