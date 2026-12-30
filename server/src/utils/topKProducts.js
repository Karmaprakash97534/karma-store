"use strict";

/**
 * Select the highest-scoring K products with a bounded min-heap.
 * Complexity: O(n log k) time and O(k) additional space.
 * Input order is used as a stable tie-breaker.
 */
function topKProducts(products, limit, scoreOf = (product) => product?.score) {
  if (!Array.isArray(products)) throw new TypeError("Products must be an array.");
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError("Limit must be a non-negative safe integer.");
  }
  if (typeof scoreOf !== "function") throw new TypeError("scoreOf must be a function.");
  if (limit === 0 || products.length === 0) return [];

  const heap = [];
  const compare = (a, b) => a.score - b.score || b.index - a.index;
  const swap = (a, b) => { const value = heap[a]; heap[a] = heap[b]; heap[b] = value; };

  function push(entry) {
    heap.push(entry);
    let child = heap.length - 1;
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2);
      if (compare(heap[parent], heap[child]) <= 0) break;
      swap(parent, child);
      child = parent;
    }
  }

  function replaceRoot(entry) {
    heap[0] = entry;
    let parent = 0;
    while (true) {
      const left = parent * 2 + 1;
      const right = left + 1;
      let smallest = parent;
      if (left < heap.length && compare(heap[left], heap[smallest]) < 0) smallest = left;
      if (right < heap.length && compare(heap[right], heap[smallest]) < 0) smallest = right;
      if (smallest === parent) break;
      swap(parent, smallest);
      parent = smallest;
    }
  }

  products.forEach((product, index) => {
    const score = Number(scoreOf(product));
    if (!Number.isFinite(score)) throw new TypeError("Every product must have a finite numeric score.");
    const entry = { product, score, index };
    if (heap.length < limit) push(entry);
    else if (compare(entry, heap[0]) > 0) replaceRoot(entry);
  });

  return heap
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.product);
}

module.exports = { topKProducts };
