"use strict";

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const mongoose = require("mongoose");
const PaymentAttempt = require("./models/PaymentAttempt");
const { fetchRazorpayOrdersByReceipt } = require("./utils/razorpayClient");

const REVIEW_AFTER_MS = 30 * 60 * 1000;

async function reconcileUnknownRazorpayOrders({ attemptIds } = {}) {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  await mongoose.connect(process.env.MONGODB_URI);

  const filter = {
    provider: "razorpay",
    status: "CREATED",
    razorpayOrderId: null,
    razorpayReceipt: { $type: "string", $ne: "" },
    failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
  };
  if (Array.isArray(attemptIds) && attemptIds.length) {
    filter._id = { $in: attemptIds };
  }
  const attempts = await PaymentAttempt.find(filter).sort({ createdAt: 1 }).limit(100).lean();

  const summary = { examined: attempts.length, linked: 0, notFound: 0, ambiguous: 0, invalid: 0, errors: 0, needsReview: 0 };

  for (const attempt of attempts) {
    try {
      const orders = await fetchRazorpayOrdersByReceipt({ receipt: attempt.razorpayReceipt });
      if (orders.length === 0) {
        summary.notFound += 1;
        if (Date.now() - new Date(attempt.createdAt).getTime() >= REVIEW_AFTER_MS) {
          const flagged = await PaymentAttempt.updateOne(
            {
              _id: attempt._id,
              status: "CREATED",
              razorpayOrderId: null,
              failureCode: "PROVIDER_ORDER_CREATION_OUTCOME_UNKNOWN",
              "reconciliation.status": { $ne: "REQUIRED" },
            },
            {
              $set: {
                reconciliation: {
                  status: "REQUIRED",
                  reason: "PROVIDER_ORDER_NOT_FOUND",
                  providerPaymentId: null,
                  detectedAt: new Date(),
                },
              },
            },
            { runValidators: true }
          );
          if (flagged.modifiedCount === 1) summary.needsReview += 1;
        }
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
        providerOrder.receipt !== attempt.razorpayReceipt ||
        providerOrder.notes?.paymentAttemptId !== String(attempt._id) ||
        providerOrder.notes?.karvioOrderId !== String(attempt.orderId)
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
  return summary;
}

if (require.main === module) {
  reconcileUnknownRazorpayOrders()
    .then((summary) => {
      if (summary.errors || summary.ambiguous || summary.invalid || summary.needsReview) {
        process.exitCode = 1;
      }
    })
    .catch((error) => {
      console.error("Razorpay reconciliation failed:", error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    });
}

module.exports = { reconcileUnknownRazorpayOrders };
