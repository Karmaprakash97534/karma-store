"use strict";

function validateCheckoutCustomer(input = {}) {
  const customerName = typeof input.customerName === "string" ? input.customerName.trim() : "";
  const phone = String(input.phone ?? "").trim();
  const shippingAddress = typeof input.shippingAddress === "string" ? input.shippingAddress.trim() : "";
  const city = typeof input.city === "string" ? input.city.trim() : "";
  const state = typeof input.state === "string" ? input.state.trim() : "";
  const pincode = String(input.pincode ?? "").trim();

  if (!customerName || !phone || !shippingAddress || !city || !state || !pincode) {
    return { error: "Customer ki saari details bharna zaroori hai." };
  }
  if (customerName.length > 100 || shippingAddress.length > 300 || city.length > 80 || state.length > 80) {
    return { error: "Customer details ki maximum length cross ho gayi hai." };
  }
  if (!/^[6-9][0-9]{9}$/.test(phone)) {
    return { error: "Sahi 10-digit Indian mobile number enter karein." };
  }
  if (!/^[0-9]{6}$/.test(pincode)) {
    return { error: "Sahi 6-digit PIN code enter karein." };
  }

  return {
    value: { customerName, phone, shippingAddress, city, state, pincode },
  };
}

module.exports = { validateCheckoutCustomer };
