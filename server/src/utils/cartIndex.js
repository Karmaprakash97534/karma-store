"use strict";

/**
 * Build a HashMap-backed index for cart lines.
 * Identity is the product + variant pair, so different variants never collapse.
 * The input is not mutated; quantities are consolidated in first-seen order.
 */
function indexCartItems(items) {
  if (!Array.isArray(items)) throw new TypeError("Cart items must be an array.");

  const byKey = new Map();
  const ordered = [];

  for (const item of items) {
    if (!item || typeof item !== "object") throw new TypeError("Each cart item must be an object.");
    const productId = String(item.productId ?? item.product ?? "").trim();
    const variantId = String(item.variantId ?? "").trim();
    if (!productId) throw new Error("Cart item is missing a product ID.");

    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error("Cart item quantity must be a positive safe integer.");
    }

    const key = JSON.stringify([productId, variantId]);
    const existing = byKey.get(key);
    if (existing) {
      const total = existing.quantity + quantity;
      if (!Number.isSafeInteger(total)) throw new Error("Combined cart quantity exceeds the safe integer limit.");
      existing.quantity = total;
    } else {
      const indexed = { ...item, productId, variantId, quantity };
      byKey.set(key, indexed);
      ordered.push(indexed);
    }
  }

  return { byKey, items: ordered };
}

function mergeCartItems(existingItems, incomingItems) {
  return indexCartItems([...(existingItems || []), ...(incomingItems || [])]).items;
}

module.exports = { indexCartItems, mergeCartItems };
