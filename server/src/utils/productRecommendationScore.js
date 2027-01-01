"use strict";

function finiteNonNegative(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/**
 * Ranking heuristic for existing catalogue metadata.
 * Optional review/popularity fields contribute only when present; no ratings are fabricated.
 */
function productRecommendationScore(product) {
  const rating = Math.min(5, finiteNonNegative(product?.ratingAverage ?? product?.averageRating ?? product?.rating));
  const reviews = finiteNonNegative(product?.reviewCount ?? product?.ratingsCount);
  const sold = finiteNonNegative(product?.unitsSold ?? product?.soldCount);
  const popularity = Math.min(100, finiteNonNegative(product?.popularityScore));
  const createdAt = product?.createdAt ? new Date(product.createdAt).getTime() : 0;
  const ageDays = createdAt > 0 ? Math.max(0, (Date.now() - createdAt) / 86_400_000) : Infinity;
  const freshness = Number.isFinite(ageDays) ? Math.max(0, 10 - Math.log2(ageDays + 1)) : 0;

  return rating * 20 + Math.log1p(reviews) * 4 + Math.log1p(sold) * 8 + popularity * 0.2 + freshness;
}

module.exports = { productRecommendationScore };
