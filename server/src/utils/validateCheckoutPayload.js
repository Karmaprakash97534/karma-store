"use strict";

const mongoose = require("mongoose");

function validateCheckoutPayload(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Checkout details invalid hain." };
  }

  const textFields = ["customerName", "shippingAddress", "city", "state"];
  for (const field of textFields) {
    if (typeof body[field] !== "string" || !body[field].trim()) {
      return { error: "Customer ki saari details bharna zaroori hai." };
    }
  }

  const customer = {
    customerName: body.customerName.trim(),
    phone: String(body.phone ?? "").trim(),
    shippingAddress: body.shippingAddress.trim(),
    city: body.city.trim(),
    state: body.state.trim(),
    pincode: String(body.pincode ?? "").trim(),
  };

  if (
    customer.customerName.length > 100 ||
    customer.shippingAddress.length > 300 ||
    customer.city.length > 80 ||
    customer.state.length > 80
  ) {
    return { error: "Customer details ki maximum length cross ho gayi hai." };
  }
  if (!/^[6-9]\d{9}$/.test(customer.phone)) {
    return { error: "Sahi 10-digit Indian mobile number enter karein." };
  }
  if (!/^\d{6}$/.test(customer.pincode)) {
    return { error: "Sahi 6-digit PIN code enter karein." };
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    return { error: "Cart mein valid products add karein." };
  }

  const items = [];
  for (const item of body.items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { error: "Cart mein kisi product ki details galat hain." };
    }
    if (
      !mongoose.isValidObjectId(item.productId) ||
      !Number.isInteger(item.quantity) || item.quantity < 1 ||
      typeof item.size !== "string" || !item.size.trim() ||
      item.size.trim().length > 40
    ) {
      return { error: "Cart mein kisi product ki details galat hain." };
    }
    items.push({
      productId: String(item.productId).toLowerCase(),
      quantity: item.quantity,
      size: item.size.trim(),
    });
  }

  return { value: { ...customer, items } };
}

module.exports = { validateCheckoutPayload };
