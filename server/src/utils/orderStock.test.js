const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRestockOperations } = require("./orderStock");

test("aggregates repeated product lines before restoring stock", () => {
  assert.deepEqual(
    buildRestockOperations([
      { productId: "p1", quantity: 2 },
      { productId: "p2", quantity: 1 },
      { productId: "p1", quantity: 3 },
    ]),
    [
      { updateOne: { filter: { _id: "p1" }, update: { $inc: { stock: 5 } } } },
      { updateOne: { filter: { _id: "p2" }, update: { $inc: { stock: 1 } } } },
    ],
  );
});

test("returns no operations for an empty order", () => {
  assert.deepEqual(buildRestockOperations([]), []);
});

test("rejects invalid restoration quantities", () => {
  assert.throws(() => buildRestockOperations([{ productId: "p1", quantity: 0 }]), TypeError);
  assert.throws(() => buildRestockOperations([{ productId: "p1", quantity: 1.5 }]), TypeError);
});
