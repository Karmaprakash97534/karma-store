"use strict";

function normalize(value) {
  return String(value || "").normalize("NFKD").replace(/\\p{M}/gu, "").trim().toLocaleLowerCase("en-IN");
}

class TrieNode {
  constructor() {
    this.children = new Map();
    this.words = new Map();
  }
}

/** Prefix index for fast product-name autocomplete. */
class ProductSearchTrie {
  constructor() {
    this.root = new TrieNode();
  }

  insert(value) {
    const display = String(value || "").trim();
    const normalized = normalize(display);
    if (!normalized) return;

    // Index the complete name and each word so "shirt" can find
    // "Black Slim Fit Shirt", not only names beginning with "shirt".
    const prefixes = new Set([normalized, ...normalized.split(/\s+/).filter(Boolean)]);
    for (const prefix of prefixes) {
      let node = this.root;
      for (const character of prefix) {
        if (!node.children.has(character)) node.children.set(character, new TrieNode());
        node = node.children.get(character);
        node.words.set(normalized, display);
      }
    }
  }

  suggest(prefix, limit = 8) {
    const normalized = normalize(prefix);
    const safeLimit = Math.max(1, Math.min(Number(limit) || 8, 20));
    if (!normalized) return [];

    let node = this.root;
    for (const character of normalized) {
      node = node.children.get(character);
      if (!node) return [];
    }

    return [...node.words.values()]
      .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))
      .slice(0, safeLimit);
  }
}

module.exports = { ProductSearchTrie, normalize };
