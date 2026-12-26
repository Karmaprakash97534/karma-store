"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ProductSearchTrie } = require("./productSearch");

test("suggests product names by case-insensitive prefix", () => {
  const trie = new ProductSearchTrie();
  trie.insert("Wireless Headphones");
  trie.insert("Wireless Mouse");
  trie.insert("Cotton T-Shirt");
  assert.deepEqual(trie.suggest("WIRE"), ["Wireless Headphones", "Wireless Mouse"]);
});

test("returns no suggestions for missing prefixes and ignores empty values", () => {
  const trie = new ProductSearchTrie();
  trie.insert("");
  trie.insert("  ");
  assert.deepEqual(trie.suggest("phone"), []);
  assert.deepEqual(trie.suggest(""), []);
});

test("deduplicates normalized names and caps the result limit", () => {
  const trie = new ProductSearchTrie();
  trie.insert("KARVIO Bag");
  trie.insert("karvio bag");
  trie.insert("KARVIO Bottle");
  assert.equal(trie.suggest("kar", 1).length, 1);
  assert.equal(trie.suggest("kar").length, 2);
});


test("suggests products when query matches the start of any product-name word", () => {
  const trie = new ProductSearchTrie();
  trie.insert("Black Slim Fit Shirt");
  trie.insert("Mens Polo T-Shirt");
  trie.insert("Blue Denim Jeans");
  assert.deepEqual(trie.suggest("shirt"), ["Black Slim Fit Shirt"]);
  assert.deepEqual(trie.suggest("t-"), ["Mens Polo T-Shirt"]);
  assert.deepEqual(trie.suggest("den"), ["Blue Denim Jeans"]);
});
