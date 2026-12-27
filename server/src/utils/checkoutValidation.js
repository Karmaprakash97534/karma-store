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
    stockTotals.set(id, (stockTotals.get(id) || 0) + item.quantity);
  }

  return { stockTotals };
}

function calculateOrderTotals(orderItems) {
  const subtotal = orderItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
  const shippingFee = subtotal >= 1999 ? 0 : 99;
  return { subtotal, shippingFee, total: subtotal + shippingFee };
}

module.exports = { validateAndAggregateCartItems, calculateOrderTotals };
