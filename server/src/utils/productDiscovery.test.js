'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { selectTopK } = require('./productDiscovery');

test('selectTopK returns the newest eligible products in descending score order', () => {
  const products = [
    { _id: 'a', createdAt: new Date('2026-01-01'), stock: 4 },
    { _id: 'b', createdAt: new Date('2026-03-01'), stock: 2 },
    { _id: 'c', createdAt: new Date('2026-04-01'), stock: 0 },
    { _id: 'd', createdAt: new Date('2026-02-01'), stock: 1, active: false },
    { _id: 'e', createdAt: new Date('2026-02-15'), stock: 3 }
  ];

  const result = selectTopK(products, 2, (product) => product.createdAt.getTime());
  assert.deepEqual(result.map((product) => product._id), ['b', 'e']);
});

test('selectTopK safely handles invalid K and non-finite scores', () => {
  const products = [{ _id: 'a', stock: 1 }, { _id: 'b', score: Number.NaN, stock: 1 }];
  assert.deepEqual(selectTopK(products, 0, () => 1), []);
  assert.deepEqual(selectTopK(products, 2, (product) => product.score), []);
});

test('selectTopK returns all eligible products when fewer than K exist', () => {
  const products = [
    { _id: 'a', score: 3, stock: 1 },
    { _id: 'b', score: 5, stock: 1 },
    { _id: 'c', score: 9, stock: 0 }
  ];
  assert.deepEqual(selectTopK(products, 5, (product) => product.score).map((product) => product._id), ['b', 'a']);
});
