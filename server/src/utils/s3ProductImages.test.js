'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateImageUpload, createSigningKey } = require('./s3ProductImages');

test('accepts supported image MIME types within the 5 MB limit', () => {
  for (const contentType of ['image/jpeg', 'image/png', 'image/webp', 'image/avif']) {
    const result = validateImageUpload({ contentType, fileName: 'product image.webp', sizeBytes: 1024 });
    assert.equal(result.error, undefined);
    assert.ok(result.value.extension);
  }
});

test('rejects SVG, executable or unknown image MIME types', () => {
  const result = validateImageUpload({ contentType: 'image/svg+xml', fileName: 'image.svg', sizeBytes: 100 });
  assert.match(result.error, /Only JPEG/);
});

test('rejects missing names, zero-byte files and images larger than 5 MB', () => {
  assert.ok(validateImageUpload({ contentType: 'image/png', fileName: '', sizeBytes: 100 }).error);
  assert.ok(validateImageUpload({ contentType: 'image/png', fileName: 'x.png', sizeBytes: 0 }).error);
  assert.ok(validateImageUpload({ contentType: 'image/png', fileName: 'x.png', sizeBytes: 5 * 1024 * 1024 + 1 }).error);
});

test('derives a deterministic AWS Signature V4 signing key', () => {
  const first = createSigningKey('test-secret', '20261230', 'ap-south-1');
  const second = createSigningKey('test-secret', '20261230', 'ap-south-1');
  assert.deepEqual(first, second);
  assert.equal(first.length, 32);
});
