const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const razorpayPaymentRoutes = require("../routes/razorpayPaymentRoutes");

const valid = {
  customerName: "KARVIO Buyer",
  phone: "9876543210",
  shippingAddress: "12 Test Road",
  city: "Hyderabad",
  state: "Telangana",
  pincode: "500001",
  idempotencyKey: "karvio-checkout-key-0001",
  items: [{ productId: new mongoose.Types.ObjectId().toString(), quantity: 2, size: "M" }],
};

test("Razorpay checkout validates a complete customer cart and idempotency key", () => {
  assert.equal(razorpayPaymentRoutes.validateCheckout(valid), null);
});

test("Razorpay checkout rejects missing or malformed customer fields", () => {
  for (const patch of [
    { customerName: "" },
    { phone: "1234567890" },
    { shippingAddress: " " },
    { city: "" },
    { state: "" },
    { pincode: "50001" },
    { idempotencyKey: "short" },
    { idempotencyKey: "has spaces and is not valid" },
    { items: [] },
    { items: [{ ...valid.items[0], quantity: 0 }] },
    { items: [{ ...valid.items[0], quantity: 1.5 }] },
    { items: [{ ...valid.items[0], productId: "not-an-object-id" }] },
    { items: [{ ...valid.items[0], size: " " }] },
  ]) {
    assert.equal(typeof razorpayPaymentRoutes.validateCheckout({ ...valid, ...patch }), "string");
  }
});

test("Razorpay checkout rejects unsafe quantity and oversized cart input", () => {
  assert.equal(typeof razorpayPaymentRoutes.validateCheckout({
    ...valid,
    items: [{ ...valid.items[0], quantity: 1001 }],
  }), "string");
  assert.equal(typeof razorpayPaymentRoutes.validateCheckout({
    ...valid,
    items: Array.from({ length: 51 }, () => valid.items[0]),
  }), "string");
});
