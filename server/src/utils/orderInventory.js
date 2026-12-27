const CANCELLED_STATUS = "Cancelled";

class TransitionAbort extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

async function applyStockDelta(Product, item, delta, session, { requireActive = true } = {}) {
  const quantity = Number(item.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error("Order contains an invalid item quantity.");
  }

  if (delta < 0) {
    const filter = { _id: item.productId, stock: { $gte: quantity } };
    if (requireActive) filter.active = true;
    const result = await Product.updateOne(
      filter,
      { $inc: { stock: -quantity } },
      { session }
    );
    if (result.modifiedCount !== 1) return false;
    return true;
  }

  const result = await Product.updateOne(
    { _id: item.productId },
    { $inc: { stock: quantity } },
    { session }
  );
  if (result.matchedCount !== 1) {
    throw new Error("A product linked to this order no longer exists.");
  }
  return true;
}

/**
 * Order status and inventory are changed in one MongoDB transaction.
 * This prevents cancellation/reopening requests from interleaving between
 * the order status write and its corresponding stock adjustment.
 *
 * MongoDB transactions require a replica set or sharded cluster (MongoDB
 * Atlas supports this). If transactions are unavailable, fail closed:
 * never change an order status without its matching inventory update.
 */
async function transitionOrderStatus({ Order, Product, orderId, status }) {
  const session = await Order.db.startSession();
  let outcome;

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) {
        outcome = { kind: "not-found" };
        return;
      }

      const previousStatus = order.status;
      if (previousStatus === status) {
        outcome = { kind: "ok", order };
        return;
      }

      const reactivating = previousStatus === CANCELLED_STATUS && status !== CANCELLED_STATUS;
      const cancelling = previousStatus !== CANCELLED_STATUS && status === CANCELLED_STATUS;

      // A shipped or delivered order must use a return/refund workflow; it
      // must not be treated as an ordinary cancellation and restocked.
      if (cancelling && !["Pending", "Confirmed"].includes(previousStatus)) {
        throw new TransitionAbort("invalid-transition");
      }
      // Reopen a cancelled order only into a pre-shipment state so stock is
      // reserved before fulfilment can continue.
      if (reactivating && !["Pending", "Confirmed"].includes(status)) {
        throw new TransitionAbort("invalid-transition");
      }

      if (reactivating) {
        for (const item of order.items) {
          const reserved = await applyStockDelta(Product, item, -1, session);
          if (!reserved) throw new TransitionAbort("stock-conflict");
        }
      }

      const updated = await Order.findOneAndUpdate(
        { _id: orderId, status: previousStatus },
        { $set: { status } },
        { new: true, runValidators: true, session }
      );

      if (!updated) throw new TransitionAbort("status-conflict");

      if (cancelling) {
        for (const item of order.items) {
          await applyStockDelta(Product, item, 1, session, { requireActive: false });
        }
      }

      outcome = { kind: "ok", order: updated };
    });

    return outcome;
  } catch (error) {
    if (error instanceof TransitionAbort) return { kind: error.kind };
    throw error;
  } finally {
    await session.endSession();
  }
}

module.exports = { transitionOrderStatus };
