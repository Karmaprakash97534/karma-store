async function reserveStock(stockTotals, decrementStock, restoreStock) {
  const reserved = [];

  async function rollback() {
    while (reserved.length > 0) {
      const item = reserved[reserved.length - 1];
      await restoreStock(item.id, item.quantity);
      reserved.pop();
    }
  }

  try {
    for (const [id, quantity] of stockTotals) {
      const result = await decrementStock(id, quantity);
      if (result?.modifiedCount !== 1) {
        await rollback();
        return { success: false, rollback };
      }
      reserved.push({ id, quantity });
    }
    return { success: true, rollback };
  } catch (error) {
    try {
      await rollback();
    } catch (rollbackError) {
      error.rollbackError = rollbackError;
      // Preserve the retryable rollback closure for the route-level recovery path.
      error.rollback = rollback;
    }
    throw error;
  }
}

module.exports = { reserveStock };
