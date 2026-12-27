function validateAndAggregateCartItems(items, isValidObjectId) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return { error: "Cart mein valid products add karein." };
  }

  const stockTotals = new Map();

  for (const item of items) {
    if (
      !item ||
      !isValidObjectId(item.productId) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      typeof item.size !== "string" ||
      !item.size.trim()
    ) {
      return { error: "Cart mein kisi product ki details galat hain." };
    }

    const id = String(item.productId);
    const nextTotal = (stockTotals.get(id) || 0) + item.quantity;
    if (!Number.isSafeInteger(nextTotal)) {
      return { error: "Product quantity limit se zyada hai." };
    }
    stockTotals.set(id, nextTotal);
  }

  return { stockTotals };
}

function calculateOrderTotals(orderItems) {
  if (!Array.isArray(orderItems) || orderItems.length === 0) {
    return { error: "Order mein valid products hona zaroori hai." };
  }

  let subtotal = 0;
  for (const item of orderItems) {
    if (
      !item ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1
    ) {
      return { error: "Order price ya quantity valid nahi hai." };
    }

    const lineTotal = item.price * item.quantity;
    if (!Number.isFinite(lineTotal) || !Number.isFinite(subtotal + lineTotal)) {
      return { error: "Order total limit se zyada hai." };
    }
    subtotal += lineTotal;
  }

  const shippingFee = subtotal >= 1999 ? 0 : 99;
  const total = subtotal + shippingFee;
  if (!Number.isFinite(total)) {
    return { error: "Order total limit se zyada hai." };
  }
  return { subtotal, shippingFee, total };
}

module.exports = { validateAndAggregateCartItems, calculateOrderTotals };
