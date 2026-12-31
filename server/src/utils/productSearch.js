"use strict";

function normalize(value) {
  return String(value || "").normalize("NFKC").trim().toLocaleLowerCase("en-IN");
}

class TrieNode {
  constructor() {
    this.children = new Map();
    this.words = new Map();
  }
}

/** Word-prefix index for fast product-name autocomplete. */
class ProductSearchTrie {
  constructor() {
    this.root = new TrieNode();
  }

  insert(value) {
    const display = String(value || "").trim();
    const normalized = normalize(display);
    if (!normalized) return;

    // Keep whole-name prefix matching and also index each word, including
    // words separated by punctuation such as the hyphen in "T-Shirt".
    const terms = new Set([normalized, ...(normalized.match(/[\p{L}\p{N}]+/gu) || [])]);
    for (const term of terms) {
      let node = this.root;
      for (const character of term) {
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
