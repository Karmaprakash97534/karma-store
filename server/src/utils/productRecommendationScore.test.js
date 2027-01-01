"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { productRecommendationScore } = require("./productRecommendationScore");

test("uses available rating, review, sales and popularity signals", () => {
  const strong = productRecommendationScore({ ratingAverage: 4.8, reviewCount: 120, unitsSold: 400, popularityScore: 90 });
  const weak = productRecommendationScore({ ratingAverage: 3.2, reviewCount: 2, unitsSold: 1, popularityScore: 10 });
  assert.ok(strong > weak);
});

test("does not invent rating or popularity for products with missing metadata", () => {
  assert.equal(productRecommendationScore({}), 0);
});

test("clamps ratings and popularity and ignores invalid values", () => {
  const score = productRecommendationScore({ ratingAverage: 99, reviewCount: -2, unitsSold: "bad", popularityScore: 900 });
  assert.equal(score, 120);
});

test("supports alternate legacy rating and sales field names", () => {
  const score = productRecommendationScore({ averageRating: 4, ratingsCount: 10, soldCount: 20 });
  assert.ok(score > 80);
});
