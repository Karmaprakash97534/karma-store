const { getRazorpayTestCredentials } = require("./razorpaySecurity");

const RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders";

function providerOutcomeError(message, outcomeUnknown = false) {
  const error = new Error(message);
  error.providerOutcomeUnknown = outcomeUnknown;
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
    // A timeout or dropped connection does not prove that Razorpay rejected
    // the request: the provider may have created the order before disconnect.
    throw providerOutcomeError(
      "Razorpay order result is unknown; reconcile the provider order before retrying.",
      true
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw providerOutcomeError(
      "Razorpay returned an unreadable response; reconcile the provider order before retrying.",
      true
    );
  }

  if (!response.ok) {
    const code = typeof payload?.error?.code === "string"
      ? payload.error.code.slice(0, 80)
      : "RAZORPAY_REQUEST_FAILED";
    const outcomeUnknown = response.status >= 500;
    throw providerOutcomeError(
      `Razorpay rejected the order request (${response.status}, ${code}).`,
      outcomeUnknown
    );
  }

  if (
    !payload ||
    typeof payload.id !== "string" ||
    !payload.id.startsWith("order_") ||
    payload.amount !== amountPaise ||
    payload.currency !== "INR" ||
    payload.receipt !== receipt.trim()
  ) {
    throw providerOutcomeError(
      "Razorpay order response did not match the request; reconcile the provider order before retrying.",
      true
    );
  }

  return {
    id: payload.id,
    amount: payload.amount,
    currency: payload.currency,
    receipt: payload.receipt,
    status: typeof payload.status === "string" ? payload.status : "created",
  };
}

module.exports = { createRazorpayOrder, validateOrderInput };
