'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ProductPrefixIndex, selectTopK } = require('./productDiscovery');

test('ProductPrefixIndex returns matching product IDs case-insensitively', () => {
  const index = new ProductPrefixIndex();
  index.add({ _id: '1', name: 'Mobile Phone' });
  index.add({ _id: '2', name: 'Mobile Cover' });
  index.add({ _id: '3', name: 'Laptop' });

  assert.deepEqual(new Set(index.search('MOB')), new Set(['1', '2']));
  assert.deepEqual(index.search('lap'), ['3']);
  assert.deepEqual(index.search('unknown'), []);
});

test('ProductPrefixIndex ignores invalid products and bounds results', () => {
  const index = new ProductPrefixIndex();
  index.add(null);
  index.add({ _id: '1', name: '  ' });
  index.add({ _id: '2', name: 'Stationery' });
  index.add({ _id: '3', name: 'Stapler' });

  assert.equal(index.search('sta', 1).length, 1);
  assert.deepEqual(index.search('', 5), []);
});

test('selectTopK returns highest scoring published and in-stock products', () => {
  const products = [
    { _id: 'a', score: 3 },
    { _id: 'b', score: 10 },
    { _id: 'c', score: 8, isPublished: false },
    { _id: 'd', score: 7, stock: 0 },
    { _id: 'e', score: 6 }
  ];

  assert.deepEqual(
    selectTopK(products, 2, (product) => product.score).map((product) => product._id),
    ['b', 'e']
  );
});

test('selectTopK safely handles invalid K and non-finite scores', () => {
  const products = [{ _id: 'a' }, { _id: 'b', score: Number.NaN }];
  assert.deepEqual(selectTopK(products, 0, () => 1), []);
  assert.deepEqual(selectTopK(products, 2, (product) => product.score), []);
});
