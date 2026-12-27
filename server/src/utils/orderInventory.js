const CANCELLED_STATUS = "Cancelled";

async function applyStockDelta(Product, item, delta, { requireActive = true } = {}) {
  const quantity = Number(item.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error("Order contains an invalid item quantity.");
  }

  if (delta < 0) {
    const filter = { _id: item.productId, stock: { $gte: quantity } };
    if (requireActive) filter.active = true;
    const result = await Product.updateOne(filter, { $inc: { stock: -quantity } });
    if (result.modifiedCount !== 1) return false;
    return true;
  }

  const result = await Product.updateOne(
    { _id: item.productId },
    { $inc: { stock: quantity } }
  );
  if (result.matchedCount !== 1) {
    throw new Error("A product linked to this order no longer exists.");
  }
  return true;
}

async function compensateStock(Product, changes) {
  for (const change of [...changes].reverse()) {
    await applyStockDelta(Product, change.item, -change.delta, { requireActive: false });
  }
}

async function transitionOrderStatus({ Order, Product, orderId, status }) {
  const order = await Order.findById(orderId);
  if (!order) return { kind: "not-found" };

  const previousStatus = order.status;
  if (previousStatus === status) return { kind: "ok", order };

  const reactivating = previousStatus === CANCELLED_STATUS && status !== CANCELLED_STATUS;
  const cancelling = previousStatus !== CANCELLED_STATUS && status === CANCELLED_STATUS;
  const stockChanges = [];

  // Re-reserve inventory before reopening a cancelled order. If stock is no
  // longer available, keep the order cancelled and leave inventory unchanged.
  if (reactivating) {
    for (const item of order.items) {
      const applied = await applyStockDelta(Product, item, -1);
      if (!applied) {
        await compensateStock(Product, stockChanges);
        return { kind: "stock-conflict" };
      }
      stockChanges.push({ item, delta: -1 });
    }
  }

  // Compare-and-set prevents two admins from applying the same transition.
  const updated = await Order.findOneAndUpdate(
    { _id: orderId, status: previousStatus },
    { $set: { status } },
    { new: true, runValidators: true }
  );

  if (!updated) {
    if (reactivating) await compensateStock(Product, stockChanges);
    return { kind: "status-conflict" };
  }

  // Restock only after the status transition wins, so duplicate cancellation
  // requests cannot restore inventory twice.
  if (cancelling) {
    try {
      for (const item of order.items) {
        const applied = await applyStockDelta(Product, item, 1);
        if (!applied) throw new Error("Could not restore inventory for an order item.");
        stockChanges.push({ item, delta: 1 });
      }
    } catch (error) {
      // Best-effort compensation if an inventory write fails partway through.
      await compensateStock(Product, stockChanges);
      await Order.findOneAndUpdate(
        { _id: orderId, status },
        { $set: { status: previousStatus } },
        { new: true, runValidators: true }
      );
      throw error;
    }
  }

  return { kind: "ok", order: updated };
}

module.exports = { transitionOrderStatus };
