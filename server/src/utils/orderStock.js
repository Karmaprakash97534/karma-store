function buildRestockOperations(items = []) {
  const quantities = new Map();

  for (const item of items) {
    const productId = String(item.productId || "");
    const quantity = Number(item.quantity);
    if (!productId || !Number.isInteger(quantity) || quantity < 1) {
      throw new TypeError("Order contains invalid stock restoration data.");
    }
    quantities.set(productId, (quantities.get(productId) || 0) + quantity);
  }

  return [...quantities].map(([productId, quantity]) => ({
    updateOne: {
      filter: { _id: productId },
      update: { $inc: { stock: quantity } },
    },
  }));
}

module.exports = { buildRestockOperations };
