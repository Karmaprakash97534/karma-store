const { getRazorpayTestCredentials } = require("./razorpaySecurity");

const RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders";

function providerError(message, classification) {
  const error = new Error(message);
  Object.assign(error, classification);
  return error;
}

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

async function createRazorpayOrder({
  amountPaise,
  receipt,
  notes = {},
  credentials = getRazorpayTestCredentials(),
  fetchImpl = globalThis.fetch,
}) {
  validateOrderInput({ amountPaise, receipt, notes });
  if (!credentials?.keyId || !credentials?.keySecret || credentials.mode !== "test") {
    throw providerError("Razorpay test credentials are not configured on the server.", { requestNotSent: true });
  }
  if (typeof fetchImpl !== "function") {
    throw providerError("This Node.js runtime does not provide fetch; use Node.js 18 or newer.", { requestNotSent: true });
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
    throw providerError("Razorpay order service outcome is unknown. Keep the same checkout attempt while it is reconciled.", { outcomeUnknown: true });
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw providerError("Razorpay returned an unreadable response; order creation outcome is unknown.", { outcomeUnknown: true });
  }

  if (!response.ok) {
    const code = typeof payload?.error?.code === "string"
      ? payload.error.code.slice(0, 80)
      : "RAZORPAY_REQUEST_FAILED";
    const definiteRejection = [400, 401, 403, 404, 422].includes(response.status);
    throw providerError(`Razorpay order request failed (${response.status}, ${code}).`, definiteRejection
      ? { definitiveRejection: true }
      : { outcomeUnknown: true });
  }

  if (
    !payload ||
    typeof payload.id !== "string" ||
    !payload.id.startsWith("order_") ||
    payload.amount !== amountPaise ||
    payload.currency !== "INR" ||
    payload.receipt !== receipt.trim()
  ) {
    throw providerError("Razorpay order response did not match the requested amount and receipt; creation outcome is unknown.", { outcomeUnknown: true });
  }

  return {
    id: payload.id,
    amount: payload.amount,
    currency: payload.currency,
    receipt: payload.receipt,
    status: typeof payload.status === "string" ? payload.status : "created",
  };
}


async function fetchRazorpayOrdersByReceipt({ receipt, credentials = getRazorpayTestCredentials(), fetchImpl = globalThis.fetch }) {
  if (typeof receipt !== "string" || !receipt.trim() || receipt.length > 40) {
    throw new TypeError("A valid Razorpay receipt is required.");
  }
  if (!credentials?.keyId || !credentials?.keySecret || credentials.mode !== "test") {
    throw providerError("Razorpay test credentials are not configured on the server.", { requestNotSent: true });
  }
  if (typeof fetchImpl !== "function") {
    throw providerError("This Node.js runtime does not provide fetch.", { requestNotSent: true });
  }
  const authorization = Buffer.from(`${credentials.keyId}:${credentials.keySecret}`, "utf8").toString("base64");
  let response;
  try {
    const url = new URL(RAZORPAY_ORDERS_URL);
    url.searchParams.set("receipt", receipt.trim());
    url.searchParams.set("count", "100");
    response = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { Authorization: `Basic ${authorization}` },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw providerError("Razorpay order reconciliation is temporarily unavailable.", { outcomeUnknown: true });
  }
  let payload;
  try { payload = await response.json(); }
  catch { throw providerError("Razorpay reconciliation response was unreadable.", { outcomeUnknown: true }); }
  if (!response.ok || !payload || !Array.isArray(payload.items)) {
    throw providerError("Razorpay order reconciliation could not be confirmed.", { outcomeUnknown: true });
  }
  return payload.items.map((item) => ({
    id: item?.id,
    amount: item?.amount,
    currency: item?.currency,
    receipt: item?.receipt,
    notes: item?.notes,
  }));
}

module.exports = { createRazorpayOrder, fetchRazorpayOrdersByReceipt, validateOrderInput };
