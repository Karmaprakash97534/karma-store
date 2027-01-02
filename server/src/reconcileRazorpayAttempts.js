"use strict";

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const mongoose = require("mongoose");
const PaymentAttempt = require("./models/PaymentAttempt");
const { fetchRazorpayOrdersByReceipt } = require("./utils/razorpayClient");

async function reconcileUnknownRazorpayOrders({
  mongoUri = process.env.MONGODB_URI,
  fetchOrders = fetchRazorpayOrdersByReceipt,
  attemptIds,
} = {}) {
  if (!mongoUri) throw new Error("MONGODB_URI is required.");
  // Reuse an existing connection in integration tests and worker processes.
  // The CLI entry point remains responsible for disconnecting its connection.
  if (mongoose.connection.readyState === 0) await mongoose.connect(mongoUri);

  const attempts = await PaymentAttempt.find({
    ...(Array.isArray(attemptIds) ? { _id: { $in: attemptIds } } : {}),
    provider: "razorpay",
    status: "CREATED",
    razorpayOrderId: null,
    razorpayReceipt: { $type: "string", $ne: "" },
    failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
  }).sort({ createdAt: 1 }).limit(100).lean();

  const summary = { examined: attempts.length, linked: 0, notFound: 0, ambiguous: 0, invalid: 0, errors: 0 };

  for (const attempt of attempts) {
    try {
      const orders = await fetchOrders({ receipt: attempt.razorpayReceipt });
      if (orders.length === 0) {
        summary.notFound += 1;
        continue;
      }
      if (orders.length !== 1) {
        await PaymentAttempt.updateOne(
          { _id: attempt._id, razorpayOrderId: null, failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN" },
          { $set: { failureCode: "PROVIDER_RECEIPT_MATCH_AMBIGUOUS" } }
        );
        summary.ambiguous += 1;
        continue;
      }

      const providerOrder = orders[0];
      if (
        typeof providerOrder.id !== "string" ||
        !providerOrder.id.startsWith("order_") ||
        providerOrder.amount !== attempt.amountPaise ||
        providerOrder.currency !== attempt.currency ||
        providerOrder.receipt !== attempt.razorpayReceipt
      ) {
        await PaymentAttempt.updateOne(
          { _id: attempt._id, razorpayOrderId: null, failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN" },
          { $set: { failureCode: "PROVIDER_RECEIPT_MATCH_INVALID" } }
        );
        summary.invalid += 1;
        continue;
      }

      const saved = await PaymentAttempt.findOneAndUpdate(
        {
          _id: attempt._id,
          status: "CREATED",
          razorpayOrderId: null,
          failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
        },
        { $set: { razorpayOrderId: providerOrder.id, failureCode: null } },
        { new: true, runValidators: true }
      );
      if (saved) summary.linked += 1;
    } catch (error) {
      summary.errors += 1;
      console.error("Razorpay reconciliation lookup failed:", String(attempt._id), error.message);
    }
  }

  console.log("Razorpay reconciliation summary:", JSON.stringify(summary));
  if (summary.errors || summary.ambiguous || summary.invalid) process.exitCode = 1;
  return summary;
}

if (require.main === module) {
  reconcileUnknownRazorpayOrders()
    .catch((error) => {
      console.error("Razorpay reconciliation failed:", error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    });
}

module.exports = { reconcileUnknownRazorpayOrders };
