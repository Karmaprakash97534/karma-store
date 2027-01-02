const test = require("node:test");
const assert = require("node:assert/strict");
const { createRazorpayOrder, fetchRazorpayOrdersByReceipt, validateOrderInput } = require("./razorpayClient");

const credentials = {
  keyId: "rzp_test_public123",
  keySecret: "test_secret_do_not_return",
  mode: "test",
};

test("creates a Razorpay order with server-supplied paise and INR only", async () => {
  let request;
  const result = await createRazorpayOrder({
    amountPaise: 129900,
    receipt: "karvio-checkout-123",
    notes: { source: "karvio" },
    credentials,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: "order_test_123",
          amount: 129900,
          currency: "INR",
          receipt: "karvio-checkout-123",
          status: "created",
        }),
      };
    },
  });

  assert.equal(request.url, "https://api.razorpay.com/v1/orders");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers["Content-Type"], "application/json");
  assert.equal(
    request.options.headers.Authorization,
    `Basic ${Buffer.from("rzp_test_public123:test_secret_do_not_return").toString("base64")}`
  );
  assert.deepEqual(JSON.parse(request.options.body), {
    amount: 129900,
    currency: "INR",
    receipt: "karvio-checkout-123",
    notes: { source: "karvio" },
  });
  assert.deepEqual(result, {
    id: "order_test_123",
    amount: 129900,
    currency: "INR",
    receipt: "karvio-checkout-123",
    status: "created",
  });
  assert.equal(JSON.stringify(result).includes(credentials.keySecret), false);
});

test("rejects invalid amounts, receipts and notes before making a network call", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error("must not be called"); };
  for (const amountPaise of [0, -1, 12.5, "1000", Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      createRazorpayOrder({ amountPaise, receipt: "karvio-1", credentials, fetchImpl }),
      /amount/
    );
  }
  await assert.rejects(
    createRazorpayOrder({ amountPaise: 100, receipt: " ".repeat(1), credentials, fetchImpl }),
    /receipt/
  );
  await assert.rejects(
    createRazorpayOrder({ amountPaise: 100, receipt: "r".repeat(41), credentials, fetchImpl }),
    /receipt/
  );
  await assert.rejects(
    createRazorpayOrder({ amountPaise: 100, receipt: "karvio-1", notes: { bad: 123 }, credentials, fetchImpl }),
    /notes/
  );
  assert.equal(calls, 0);
});

test("refuses missing or non-test credentials", async () => {
  await assert.rejects(
    createRazorpayOrder({ amountPaise: 100, receipt: "karvio-1", credentials: null }),
    /test credentials/
  );
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-1",
      credentials: { ...credentials, mode: "live" },
    }),
    /test credentials/
  );
});

test("does not expose Razorpay error details or credentials", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-1",
      credentials,
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: "BAD_REQUEST_ERROR", description: credentials.keySecret } }),
      }),
    }),
    (error) => {
      assert.match(error.message, /401, BAD_REQUEST_ERROR/);
      assert.equal(error.message.includes(credentials.keySecret), false);
      return true;
    }
  );
});

test("rejects a successful API response with a mismatched amount or currency", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-1",
      credentials,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ id: "order_test_1", amount: 99, currency: "INR", receipt: "karvio-1" }),
      }),
    }),
    /did not match/
  );
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-1",
      credentials,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ id: "order_test_1", amount: 100, currency: "USD", receipt: "karvio-1" }),
      }),
    }),
    /did not match/
  );
});

test("validates note limits", () => {
  assert.throws(() => validateOrderInput({
    amountPaise: 100,
    receipt: "karvio-1",
    notes: Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`k${index}`, "v"])),
  }), /notes/);
});


test("marks network failures and provider 5xx responses as unknown outcomes", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-timeout-1",
      credentials,
      fetchImpl: async () => { throw new Error("socket timeout"); },
    }),
    (error) => error.outcomeUnknown === true
  );
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-5xx-1",
      credentials,
      fetchImpl: async () => ({
        ok: false,
        status: 502,
        json: async () => ({ error: { code: "SERVER_ERROR" } }),
      }),
    }),
    (error) => error.outcomeUnknown === true
  );
});

test("classifies malformed successful provider JSON as an unknown outcome", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-malformed-2xx",
      credentials,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => { throw new SyntaxError("invalid JSON"); },
      }),
    }),
    (error) => error.outcomeUnknown === true
  );
});

test("keeps explicit provider 4xx rejections classified as known failures", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-4xx-1",
      credentials,
      fetchImpl: async () => ({
        ok: false,
        status: 400,
        json: async () => ({ error: { code: "BAD_REQUEST_ERROR" } }),
      }),
    }),
    (error) => error.outcomeUnknown === false
  );
});

test("looks up provider orders by exact receipt using authenticated GET", async () => {
  let request;
  const result = await fetchRazorpayOrdersByReceipt({
    receipt: "kv-attempt-123",
    credentials,
    fetchImpl: async (url, options) => {
      request = { url: new URL(url), options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            { id: "order_test_match", receipt: "kv-attempt-123", amount: 1000, currency: "INR" },
            { id: "order_test_other", receipt: "different-receipt", amount: 1000, currency: "INR" },
          ],
        }),
      };
    },
  });

  assert.equal(request.url.pathname, "/v1/orders");
  assert.equal(request.url.searchParams.get("receipt"), "kv-attempt-123");
  assert.equal(request.url.searchParams.get("count"), "100");
  assert.equal(request.options.method, "GET");
  assert.equal(request.options.headers.Authorization,
    `Basic ${Buffer.from("rzp_test_public123:test_secret_do_not_return").toString("base64")}`);
  assert.deepEqual(result, [
    { id: "order_test_match", receipt: "kv-attempt-123", amount: 1000, currency: "INR" },
  ]);
});

test("rejects invalid receipt lookup input and malformed provider responses", async () => {
  await assert.rejects(
    fetchRazorpayOrdersByReceipt({ receipt: " " , credentials }),
    /receipt/
  );
  await assert.rejects(
    fetchRazorpayOrdersByReceipt({
      receipt: "kv-123",
      credentials,
      fetchImpl: async () => ({ ok: true, json: async () => ({ items: "invalid" }) }),
    }),
    /response is invalid/
  );
});


test("treats provider 408, 409 and 429 responses as ambiguous outcomes", async () => {
  for (const status of [408, 409, 429]) {
    await assert.rejects(
      createRazorpayOrder({
        amountPaise: 100,
        receipt: `karvio-ambiguous-${status}`,
        credentials,
        fetchImpl: async () => ({
          ok: false,
          status,
          json: async () => ({ error: { code: "REQUEST_OUTCOME_UNCERTAIN" } }),
        }),
      }),
      (error) => error.outcomeUnknown === true
    );
  }
});
