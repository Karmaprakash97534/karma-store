'use strict';

/**
 * Lightweight in-memory DSA primitives for catalogue discovery.
 * Keep this module side-effect free; callers must pass only published products.
 */

class TrieNode {
  constructor() {
    this.children = new Map();
    this.productIds = new Set();
  }
}

class ProductPrefixIndex {
  constructor() {
    this.root = new TrieNode();
  }

  add(product) {
    if (!product || product._id == null || typeof product.name !== 'string') return;
    const normalized = product.name.trim().toLocaleLowerCase();
    if (!normalized) return;

    let node = this.root;
    for (const character of normalized) {
      if (!node.children.has(character)) node.children.set(character, new TrieNode());
      node = node.children.get(character);
      node.productIds.add(String(product._id));
    }
  }

  search(prefix, limit = 8) {
    const normalized = typeof prefix === 'string' ? prefix.trim().toLocaleLowerCase() : '';
    if (!normalized || !Number.isInteger(limit) || limit < 1) return [];

    let node = this.root;
    for (const character of normalized) {
      node = node.children.get(character);
      if (!node) return [];
    }
    return Array.from(node.productIds).slice(0, limit);
  }
}

class MinHeap {
  constructor() {
    this.items = [];
  }

  push(item) {
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.items[parent].score <= this.items[index].score) break;
      [this.items[parent], this.items[index]] = [this.items[index], this.items[parent]];
      index = parent;
    }
  }

  pop() {
    if (this.items.length === 0) return undefined;
    const minimum = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.items.length && this.items[left].score < this.items[smallest].score) smallest = left;
        if (right < this.items.length && this.items[right].score < this.items[smallest].score) smallest = right;
        if (smallest === index) break;
        [this.items[index], this.items[smallest]] = [this.items[smallest], this.items[index]];
        index = smallest;
      }
    }
    return minimum;
  }

  peek() {
    return this.items[0];
  }

  get size() {
    return this.items.length;
  }
}

/**
 * Returns the highest-scoring K products in O(N log K).
 * scoreOf must return a finite, explainable numeric score.
 */
function selectTopK(products, k, scoreOf) {
  if (!Array.isArray(products) || !Number.isInteger(k) || k <= 0 || typeof scoreOf !== 'function') return [];

  const heap = new MinHeap();
  for (const product of products) {
    if (!product || product.isPublished === false || product.stock === 0) continue;
    const score = scoreOf(product);
    if (!Number.isFinite(score)) continue;

    const candidate = { product, score };
    if (heap.size < k) heap.push(candidate);
    else if (score > heap.peek().score) {
      heap.pop();
      heap.push(candidate);
    }
  }

  const result = [];
  while (heap.size) result.push(heap.pop());
  return result.sort((a, b) => b.score - a.score).map(({ product }) => product);
}

module.exports = { ProductPrefixIndex, selectTopK };
