const test = require("node:test");
const assert = require("node:assert/strict");
const { canTransitionQuoteStatus } = require("./quoteStatus");

test("allows normal quote progression", () => {
  assert.equal(canTransitionQuoteStatus("Pending", "Contacted"), true);
  assert.equal(canTransitionQuoteStatus("Contacted", "Quoted"), true);
  assert.equal(canTransitionQuoteStatus("Quoted", "Accepted"), true);
});

test("allows declining an open quote", () => {
  assert.equal(canTransitionQuoteStatus("Pending", "Declined"), true);
  assert.equal(canTransitionQuoteStatus("Contacted", "Declined"), true);
  assert.equal(canTransitionQuoteStatus("Quoted", "Declined"), true);
});

test("prevents skipping quote stages or reopening terminal quotes", () => {
  assert.equal(canTransitionQuoteStatus("Pending", "Quoted"), false);
  assert.equal(canTransitionQuoteStatus("Pending", "Accepted"), false);
  assert.equal(canTransitionQuoteStatus("Accepted", "Quoted"), false);
  assert.equal(canTransitionQuoteStatus("Declined", "Contacted"), false);
});

test("rejects unknown states", () => {
  assert.equal(canTransitionQuoteStatus("Unknown", "Quoted"), false);
});
