const test = require("node:test");
const assert = require("node:assert/strict");
const { createRazorpayOrder, validateOrderInput } = require("./razorpayClient");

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
test("marks network failures as unknown provider outcomes", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-1",
      credentials,
      fetchImpl: async () => { throw new Error("socket timed out"); },
    }),
    (error) => {
      assert.equal(error.providerOutcomeUnknown, true);
      assert.match(error.message, /reconcile the provider order/);
      return true;
    }
  );
});

test("marks provider 5xx responses as unknown but 4xx rejections as definitive", async () => {
  for (const [status, expectedUnknown] of [[502, true], [401, false]]) {
    await assert.rejects(
      createRazorpayOrder({
        amountPaise: 100,
        receipt: "karvio-1",
        credentials,
        fetchImpl: async () => ({
          ok: false,
          status,
          json: async () => ({ error: { code: "PROVIDER_ERROR" } }),
        }),
      }),
      (error) => {
        assert.equal(error.providerOutcomeUnknown, expectedUnknown);
        return true;
      }
    );
  }
});

test("marks unreadable provider responses as unknown outcomes", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-1",
      credentials,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad json"); } }),
    }),
    (error) => {
      assert.equal(error.providerOutcomeUnknown, true);
      return true;
    }
  );
});
