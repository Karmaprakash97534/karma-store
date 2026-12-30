const test = require("node:test");
const assert = require("node:assert/strict");
const { canTransitionQuoteStatus, buildQuoteStatusUpdate } = require("./quoteStatus");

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

test("preserves an issued quote price when it is later accepted or declined", () => {
  const accepted = buildQuoteStatusUpdate("Accepted", {
    sellerNote: "Buyer confirmed",
    quotedUnitPrice: 1250,
    adminId: "admin-1",
    reviewedAt: new Date("2026-12-30T10:00:00.000Z"),
  });
  assert.equal(Object.hasOwn(accepted.$set, "quotedUnitPrice"), false);
  assert.equal(accepted.$set.status, "Accepted");

  const declined = buildQuoteStatusUpdate("Declined", {
    sellerNote: "Buyer declined",
    quotedUnitPrice: 1250,
    adminId: "admin-1",
    reviewedAt: new Date("2026-12-30T10:00:00.000Z"),
  });
  assert.equal(Object.hasOwn(declined.$set, "quotedUnitPrice"), false);
  assert.equal(declined.$set.status, "Declined");
});

test("sets the quoted price when issuing a quote", () => {
  const update = buildQuoteStatusUpdate("Quoted", {
    sellerNote: "Includes GST",
    quotedUnitPrice: 1250,
    adminId: "admin-1",
    reviewedAt: new Date("2026-12-30T10:00:00.000Z"),
  });
  assert.equal(update.$set.quotedUnitPrice, 1250);
});
