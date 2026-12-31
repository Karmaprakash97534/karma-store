"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ProductSearchTrie } = require("./productSearch");

test("suggests product names by case-insensitive full-name prefix", () => {
  const trie = new ProductSearchTrie();
  trie.insert("Wireless Headphones");
  trie.insert("Wireless Mouse");
  trie.insert("Cotton T-Shirt");
  assert.deepEqual(trie.suggest("WIRE"), ["Wireless Headphones", "Wireless Mouse"]);
});

test("suggests products when a query prefixes any product-name word", () => {
  const trie = new ProductSearchTrie();
  trie.insert("Checked Cotton Shirt");
  trie.insert("Cotton T-Shirt");
  trie.insert("Premium White Shirt");
  assert.deepEqual(trie.suggest("shirt"), [
    "Checked Cotton Shirt",
    "Cotton T-Shirt",
    "Premium White Shirt",
  ]);
  assert.deepEqual(trie.suggest("pre"), ["Premium White Shirt"]);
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
