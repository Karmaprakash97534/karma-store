const { getRazorpayTestCredentials } = require("./razorpaySecurity");

const RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders";

function validateOrderInput({ amountPaise, receipt, notes }) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new TypeError("Razorpay amount must be a positive integer in paise.");
  }
  if (typeof receipt !== "string" || !receipt.trim() || receipt.length > 40) {
    throw new TypeError("A non-empty Razorpay receipt of at most 40 characters is required.");
  }
  if (notes !== undefined) {
    if (!notes || typeof notes !== "object" || Array.isArray(notes)) {
      throw new TypeError("Razorpay notes must be a plain object.");
    }
    const entries = Object.entries(notes);
    if (entries.length > 15 || entries.some(([key, value]) =>
      !key.trim() || key.length > 256 || typeof value !== "string" || value.length > 256
    )) {
      throw new TypeError("Razorpay notes support at most 15 string key/value pairs of up to 256 characters.");
    }
  }
}

async function fetchRazorpayOrdersByReceipt({
  receipt,
  credentials = getRazorpayTestCredentials(),
  fetchImpl = globalThis.fetch,
}) {
  if (typeof receipt !== "string" || !receipt.trim() || receipt.length > 40) {
    throw new TypeError("A non-empty Razorpay receipt of at most 40 characters is required.");
  }
  if (!credentials?.keyId || !credentials?.keySecret || credentials.mode !== "test") {
    throw new Error("Razorpay test credentials are not configured on the server.");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("This Node.js runtime does not provide fetch; use Node.js 18 or newer.");
  }
  const authorization = Buffer.from(`${credentials.keyId}:${credentials.keySecret}`, "utf8").toString("base64");
  const url = new URL(RAZORPAY_ORDERS_URL);
  url.searchParams.set("receipt", receipt.trim());
  url.searchParams.set("count", "100");
  const response = await fetchImpl(url.toString(), {
    method: "GET",
    headers: { Authorization: `Basic ${authorization}`, Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  let payload;
  try { payload = await response.json(); }
  catch { throw new Error("Razorpay order lookup returned an invalid response."); }
  if (!response.ok) throw new Error(`Razorpay order lookup failed (${response.status}).`);
  if (!payload || !Array.isArray(payload.items)) throw new Error("Razorpay order lookup response is invalid.");
  return payload.items.filter((item) => item && item.receipt === receipt.trim());
}

async function createRazorpayOrder({
  amountPaise,
  receipt,
  notes = {},
  credentials = getRazorpayTestCredentials(),
  fetchImpl = globalThis.fetch,
}) {
  validateOrderInput({ amountPaise, receipt, notes });
  if (!credentials?.keyId || !credentials?.keySecret || credentials.mode !== "test") {
    throw new Error("Razorpay test credentials are not configured on the server.");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("This Node.js runtime does not provide fetch; use Node.js 18 or newer.");
  }

  const authorization = Buffer.from(
    `${credentials.keyId}:${credentials.keySecret}`,
    "utf8"
  ).toString("base64");

  let response;
  try {
    response = await fetchImpl(RAZORPAY_ORDERS_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authorization}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: receipt.trim(),
        notes,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    const error = new Error("Razorpay order request outcome is unknown; reconciliation is required.");
    error.outcomeUnknown = true;
    throw error;
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    const error = new Error("Razorpay order response was unreadable; reconciliation is required.");
    error.outcomeUnknown = true;
    throw error;
  }

  if (!response.ok) {
    const code = typeof payload?.error?.code === "string"
      ? payload.error.code.slice(0, 80)
      : "RAZORPAY_REQUEST_FAILED";
    const error = new Error(`Razorpay order request failed (${response.status}, ${code}).`);
    error.outcomeUnknown = response.status >= 500 || [408, 409, 429].includes(response.status);
    throw error;
  }

  if (
    !payload ||
    typeof payload.id !== "string" ||
    !payload.id.startsWith("order_") ||
    payload.amount !== amountPaise ||
    payload.currency !== "INR" ||
    payload.receipt !== receipt.trim()
  ) {
    const error = new Error("Razorpay order response did not match the requested amount and receipt.");
    error.outcomeUnknown = true;
    throw error;
  }

  return {
    id: payload.id,
    amount: payload.amount,
    currency: payload.currency,
    receipt: payload.receipt,
    status: typeof payload.status === "string" ? payload.status : "created",
  };
}

module.exports = { createRazorpayOrder, fetchRazorpayOrdersByReceipt, validateOrderInput };
