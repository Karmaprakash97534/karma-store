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


test("classifies confirmed provider 4xx rejection as safe to roll back", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-reject",
      credentials,
      fetchImpl: async () => ({
        ok: false,
        status: 400,
        json: async () => ({ error: { code: "BAD_REQUEST_ERROR" } }),
      }),
    }),
    (error) => {
      assert.equal(error.definitiveRejection, true);
      assert.equal(error.outcomeUnknown, undefined);
      return true;
    }
  );
});

test("classifies provider timeout as ambiguous and unsafe to roll back", async () => {
  await assert.rejects(
    createRazorpayOrder({
      amountPaise: 100,
      receipt: "karvio-timeout",
      credentials,
      fetchImpl: async () => { throw new Error("socket timed out"); },
    }),
    (error) => {
      assert.equal(error.outcomeUnknown, true);
      assert.equal(error.definitiveRejection, undefined);
      return true;
    }
  );
});

test("classifies provider 5xx and malformed success response as ambiguous", async () => {
  const cases = [
    async () => ({ ok: false, status: 502, json: async () => ({ error: { code: "GATEWAY_ERROR" } }) }),
    async () => ({ ok: true, status: 200, json: async () => { throw new Error("invalid JSON"); } }),
    async () => ({ ok: true, status: 200, json: async () => ({ id: "order_test_1", amount: 99, currency: "INR", receipt: "karvio-unknown" }) }),
  ];
  for (const fetchImpl of cases) {
    await assert.rejects(
      createRazorpayOrder({ amountPaise: 100, receipt: "karvio-unknown", credentials, fetchImpl }),
      (error) => {
        assert.equal(error.outcomeUnknown, true);
        assert.equal(error.definitiveRejection, undefined);
        return true;
      }
    );
  }
});


test("treats provider timeout and throttling statuses as ambiguous", async () => {
  for (const status of [408, 409, 425, 429, 500, 502, 503]) {
    await assert.rejects(
      createRazorpayOrder({
        amountPaise: 100,
        receipt: "karvio-ambiguous",
        credentials,
        fetchImpl: async () => ({
          ok: false,
          status,
          json: async () => ({ error: { code: "TEMPORARY_ERROR" } }),
        }),
      }),
      (error) => {
        assert.equal(error.outcomeUnknown, true, `status ${status} must remain ambiguous`);
        assert.equal(error.definitiveRejection, undefined);
        return true;
      }
    );
  }
});


test("looks up Razorpay orders by exact receipt using test credentials", async () => {
  let request;
  const { fetchRazorpayOrdersByReceipt } = require("./razorpayClient");
  const result = await fetchRazorpayOrdersByReceipt({
    receipt: "kv-attempt-123",
    credentials,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: [{
          id: "order_test_recovered",
          amount: 129900,
          currency: "INR",
          receipt: "kv-attempt-123",
          notes: { paymentAttemptId: "attempt-123" },
        }] }),
      };
    },
  });
  const parsed = new URL(request.url);
  assert.equal(parsed.pathname, "/v1/orders");
  assert.equal(parsed.searchParams.get("receipt"), "kv-attempt-123");
  assert.equal(parsed.searchParams.get("count"), "100");
  assert.equal(request.options.method, "GET");
  assert.equal(request.options.headers.Authorization, `Basic ${Buffer.from("rzp_test_public123:test_secret_do_not_return").toString("base64")}`);
  assert.equal(result[0].id, "order_test_recovered");
  assert.equal(result[0].notes.paymentAttemptId, "attempt-123");
});

test("keeps receipt lookup failures ambiguous and rejects malformed result collections", async () => {
  const { fetchRazorpayOrdersByReceipt } = require("./razorpayClient");
  await assert.rejects(
    fetchRazorpayOrdersByReceipt({ receipt: "kv-attempt-123", credentials, fetchImpl: async () => { throw new Error("timeout"); } }),
    (error) => error.outcomeUnknown === true
  );
  await assert.rejects(
    fetchRazorpayOrdersByReceipt({
      receipt: "kv-attempt-123", credentials,
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ items: "not-an-array" }) }),
    }),
    (error) => error.outcomeUnknown === true
  );
});
