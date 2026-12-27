// Optional real-MongoDB integration tests for stock reservation.
// Set MONGO_TEST_URI to a dedicated database whose database name contains "test".
// These tests never fall back to the application's production MONGO_URI.

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Product = require("../models/Product");
const { reserveStock } = require("./stockReservation");

const mongoTestUri = process.env.MONGO_TEST_URI;
const enabled = Boolean(mongoTestUri);

function assertDedicatedTestDatabase(uri) {
  const parsed = new URL(uri);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!databaseName || !/test/i.test(databaseName)) {
    throw new Error(
      "MONGO_TEST_URI must target a dedicated database whose name contains 'test'."
    );
  }
}

test.before(async () => {
  if (!enabled) return;
  assertDedicatedTestDatabase(mongoTestUri);
  if (
    process.env.MONGO_URI &&
    new URL(mongoTestUri).toString() === new URL(process.env.MONGO_URI).toString()
  ) {
    throw new Error("MONGO_TEST_URI must not equal the application's MONGO_URI.");
  }
  await mongoose.connect(mongoTestUri, { serverSelectionTimeoutMS: 5000 });
});

test.after(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

let sequence = 0;

async function createProduct(stock) {
  sequence += 1;
  return Product.create({
    name: "Stock reservation integration fixture",
    slug: `stock-reservation-test-${process.pid}-${Date.now()}-${sequence}`,
    category: "Integration Test",
    price: 100,
    sizes: ["M"],
    stock,
    active: true,
  });
}

async function decrement(id, quantity) {
  return Product.updateOne(
    { _id: id, active: true, stock: { $gte: quantity } },
    { $inc: { stock: -quantity } }
  );
}

async function restore(id, quantity) {
  const result = await Product.updateOne(
    { _id: id },
    { $inc: { stock: quantity } }
  );
  if (result.modifiedCount !== 1) {
    throw new Error(`Unable to restore test stock for product ${id}`);
  }
  return result;
}

test(
  "MongoDB restores an earlier reservation when a later product is out of stock",
  { skip: !enabled },
  async (t) => {
    const first = await createProduct(5);
    const second = await createProduct(1);
    t.after(async () => {
      await Product.deleteMany({ _id: { $in: [first._id, second._id] } });
    });

    const result = await reserveStock(
      new Map([[String(first._id), 2], [String(second._id), 2]]),
      decrement,
      restore
    );

    assert.equal(result.success, false);
    assert.equal((await Product.findById(first._id)).stock, 5);
    assert.equal((await Product.findById(second._id)).stock, 1);
  }
);

test(
  "MongoDB conditional updates allow only one concurrent reservation of the last unit",
  { skip: !enabled },
  async (t) => {
    const product = await createProduct(1);
    t.after(async () => {
      await Product.deleteOne({ _id: product._id });
    });

    const attempts = await Promise.all([
      reserveStock(new Map([[String(product._id), 1]]), decrement, restore),
      reserveStock(new Map([[String(product._id), 1]]), decrement, restore),
    ]);

    assert.equal(attempts.filter((item) => item.success).length, 1);
    assert.equal(attempts.filter((item) => !item.success).length, 1);
    assert.equal((await Product.findById(product._id)).stock, 0);
  }
);
