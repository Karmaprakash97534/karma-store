const crypto = require("crypto");
function safeHexEqual(expectedHex, suppliedHex) {
  if (typeof expectedHex !== "string" || typeof suppliedHex !== "string") return false;
  if (!/^[a-f0-9]{64}$/i.test(expectedHex) || !/^[a-f0-9]{64}$/i.test(suppliedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const supplied = Buffer.from(suppliedHex, "hex");
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}
function createCheckoutSignature({ orderId, paymentId, keySecret }) {
  if (![orderId, paymentId, keySecret].every((value) => typeof value === "string" && value.trim())) throw new TypeError("Razorpay order ID, payment ID and key secret are required.");
  return crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
}
function verifyCheckoutSignature({ orderId, paymentId, signature, keySecret }) {
  if (!signature) return false;
  return safeHexEqual(createCheckoutSignature({ orderId, paymentId, keySecret }), signature);
}
function createWebhookSignature({ rawBody, webhookSecret }) {
  if (!(typeof rawBody === "string" || Buffer.isBuffer(rawBody)) || typeof webhookSecret !== "string" || !webhookSecret.trim()) throw new TypeError("Raw webhook body and webhook secret are required.");
  return crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
}
function verifyWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!signature) return false;
  return safeHexEqual(createWebhookSignature({ rawBody, webhookSecret }), signature);
}
function getRazorpayTestCredentials(env = process.env) {
  const keyId = String(env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = String(env.RAZORPAY_KEY_SECRET || "");
  const mode = String(env.RAZORPAY_MODE || "test").trim().toLowerCase();
  if (mode !== "test") throw new Error("Only Razorpay test mode is enabled in this integration stage.");
  if (!keyId && !keySecret) return null;
  if (!/^rzp_test_[A-Za-z0-9]+$/.test(keyId) || !keySecret.trim()) throw new Error("Configure a valid Razorpay test Key ID and Key Secret; live keys are not accepted.");
  return { keyId, keySecret, mode: "test" };
}
module.exports = { createCheckoutSignature, verifyCheckoutSignature, createWebhookSignature, verifyWebhookSignature, getRazorpayTestCredentials };
