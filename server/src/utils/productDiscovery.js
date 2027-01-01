'use strict';

/** A min-heap used to keep only the K newest eligible catalogue products. */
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
 * Select the K highest-scoring eligible items in O(N log K).
 * scoreOf must return a finite numeric score.
 */
function selectTopK(items, k, scoreOf) {
  if (!Array.isArray(items) || !Number.isInteger(k) || k <= 0 || typeof scoreOf !== 'function') return [];

  const heap = new MinHeap();
  for (const item of items) {
    if (!item || item.active === false || item.stock === 0) continue;
    const score = scoreOf(item);
    if (!Number.isFinite(score)) continue;

    const candidate = { item, score };
    if (heap.size < k) heap.push(candidate);
    else if (score > heap.peek().score) {
      heap.pop();
      heap.push(candidate);
    }
  }

  const selected = [];
  while (heap.size) selected.push(heap.pop());
  return selected.sort((a, b) => b.score - a.score).map(({ item }) => item);
}

module.exports = { selectTopK };
