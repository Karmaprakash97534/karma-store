const test = require("node:test");
const assert = require("node:assert/strict");
const { transitionOrderStatus } = require("./orderInventory");

function harness({ status = "Pending", stock = 10, itemQuantity = 2, productActive = true } = {}) {
  const order = {
    _id: "order-1",
    status,
    items: [{ productId: "product-1", quantity: itemQuantity }],
  };
  const product = { _id: "product-1", stock, active: productActive };
  let transactionTail = Promise.resolve();

  const Order = {
    db: {
      async startSession() {
        return {
          async withTransaction(callback) {
            const previous = transactionTail;
            let release;
            transactionTail = new Promise((resolve) => { release = resolve; });
            await previous;

            const orderSnapshot = { status: order.status };
            const stockSnapshot = product.stock;
            try {
              return await callback();
            } catch (error) {
              order.status = orderSnapshot.status;
              product.stock = stockSnapshot;
              throw error;
            } finally {
              release();
            }
          },
          async endSession() {},
        };
      },
    },
    findById(id) {
      return {
        session: async () => id === order._id
          ? { ...order, items: order.items.map((item) => ({ ...item })) }
          : null,
      };
    },
    async findOneAndUpdate(filter, update) {
      if (filter._id !== order._id || order.status !== filter.status) return null;
      order.status = update.$set.status;
      return { ...order, items: order.items.map((item) => ({ ...item })) };
    },
  };

  const Product = {
    async updateOne(filter, update, options) {
      assert.ok(options?.session, "inventory writes must use the order transaction session");
      if (filter._id !== product._id) return { matchedCount: 0, modifiedCount: 0 };
      if (filter.active === true && !product.active) return { matchedCount: 1, modifiedCount: 0 };
      if (filter.stock?.$gte !== undefined && product.stock < filter.stock.$gte) {
        return { matchedCount: 1, modifiedCount: 0 };
      }
      product.stock += update.$inc.stock;
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };

  return { Order, Product, order, product };
}

test("cancelling an order restores stock exactly once", async () => {
  const h = harness({ stock: 4 });
  const first = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Cancelled" });
  assert.equal(first.kind, "ok");
  assert.equal(h.order.status, "Cancelled");
  assert.equal(h.product.stock, 6);

  const repeated = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Cancelled" });
  assert.equal(repeated.kind, "ok");
  assert.equal(h.product.stock, 6);
});

test("reopening a cancelled order reserves stock again", async () => {
  const h = harness({ status: "Cancelled", stock: 5 });
  const result = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Confirmed" });
  assert.equal(result.kind, "ok");
  assert.equal(h.order.status, "Confirmed");
  assert.equal(h.product.stock, 3);
});

test("reopening fails safely when stock is insufficient", async () => {
  const h = harness({ status: "Cancelled", stock: 1 });
  const result = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Confirmed" });
  assert.equal(result.kind, "stock-conflict");
  assert.equal(h.order.status, "Cancelled");
  assert.equal(h.product.stock, 1);
});

test("missing order is reported without changing inventory", async () => {
  const h = harness({ stock: 4 });
  const result = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "missing", status: "Cancelled" });
  assert.equal(result.kind, "not-found");
  assert.equal(h.product.stock, 4);
});

test("a status compare-and-set conflict aborts inventory changes", async () => {
  const h = harness({ status: "Cancelled", stock: 5 });
  h.Order.findOneAndUpdate = async () => null;
  const result = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Confirmed" });
  assert.equal(result.kind, "status-conflict");
  assert.equal(h.order.status, "Cancelled");
  assert.equal(h.product.stock, 5);
});

test("failed restock rolls back the order status and all stock writes", async () => {
  const h = harness({ status: "Pending", stock: 4 });
  h.order.items.push({ productId: "missing-product", quantity: 1 });
  h.Order.findById = (id) => ({
    session: async () => id === h.order._id
      ? { ...h.order, items: h.order.items.map((item) => ({ ...item })) }
      : null,
  });

  await assert.rejects(
    transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Cancelled" }),
    /no longer exists/
  );
  assert.equal(h.order.status, "Pending");
  assert.equal(h.product.stock, 4);
});

test("simultaneous cancel and reopen transitions serialize without stock drift", async () => {
  const h = harness({ status: "Pending", stock: 4 });
  const [cancelled, reopened] = await Promise.all([
    transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Cancelled" }),
    transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Confirmed" }),
  ]);

  assert.equal(cancelled.kind, "ok");
  assert.equal(reopened.kind, "ok");
  assert.equal(h.order.status, "Confirmed");
  assert.equal(h.product.stock, 4);
});

test("shipped and delivered orders cannot be cancelled as ordinary orders", async () => {
  for (const status of ["Shipped", "Delivered"]) {
    const h = harness({ status, stock: 4 });
    const result = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status: "Cancelled" });
    assert.equal(result.kind, "invalid-transition");
    assert.equal(h.order.status, status);
    assert.equal(h.product.stock, 4);
  }
});

test("a cancelled order cannot jump directly to shipped or delivered", async () => {
  for (const status of ["Shipped", "Delivered"]) {
    const h = harness({ status: "Cancelled", stock: 5 });
    const result = await transitionOrderStatus({ Order: h.Order, Product: h.Product, orderId: "order-1", status });
    assert.equal(result.kind, "invalid-transition");
    assert.equal(h.order.status, "Cancelled");
    assert.equal(h.product.stock, 5);
  }
});

test("order lifecycle rejects backward and post-delivery transitions", async () => {
  const cases = [
    ["Pending", "Shipped"],
    ["Confirmed", "Pending"],
    ["Shipped", "Confirmed"],
    ["Delivered", "Cancelled"],
    ["Delivered", "Shipped"],
    ["Cancelled", "Shipped"],
    ["Cancelled", "Delivered"],
  ];

  for (const [current, next] of cases) {
    const h = harness({ status: current, stock: 7 });
    const result = await transitionOrderStatus({
      Order: h.Order, Product: h.Product, orderId: "order-1", status: next,
    });
    assert.equal(result.kind, "invalid-transition", `${current} -> ${next}`);
    assert.equal(h.order.status, current);
    assert.equal(h.product.stock, 7);
  }
});

test("valid forward transitions do not alter stock except cancellation or reopening", async () => {
  for (const [current, next] of [["Pending", "Confirmed"], ["Confirmed", "Shipped"], ["Shipped", "Delivered"]]) {
    const h = harness({ status: current, stock: 8 });
    const result = await transitionOrderStatus({
      Order: h.Order, Product: h.Product, orderId: "order-1", status: next,
    });
    assert.equal(result.kind, "ok");
    assert.equal(h.order.status, next);
    assert.equal(h.product.stock, 8);
  }
});
