const test = require("node:test");
const assert = require("node:assert/strict");
const { isPlaceholderProductImageUrl } = require("./productImageUrl");

test("identifies common placeholder and demo image hosts", () => {
  for (const url of [
    "https://placehold.co/600x600",
    "https://placeholder.com/product.png",
    "https://via.placeholder.com/300",
    "https://dummyimage.com/600x400",
    "https://placekitten.com/600/600",
    "https://placebear.com/600/600",
  ]) assert.equal(isPlaceholderProductImageUrl(url), true, url);
});

test("identifies placeholder image paths and text labels", () => {
  assert.equal(isPlaceholderProductImageUrl("https://cdn.example.com/images/no-image.png"), true);
  assert.equal(isPlaceholderProductImageUrl("https://cdn.example.com/assets/placeholder-product.jpg"), true);
  assert.equal(isPlaceholderProductImageUrl("https://cdn.example.com/image.png?text=placeholder"), true);
});

test("allows ordinary HTTPS and HTTP product image URLs", () => {
  assert.equal(isPlaceholderProductImageUrl("https://images.example.com/products/shirt-front.jpg"), false);
  assert.equal(isPlaceholderProductImageUrl("http://cdn.example.org/catalog/item-123.webp"), false);
  assert.equal(isPlaceholderProductImageUrl("not a url"), false);
});
