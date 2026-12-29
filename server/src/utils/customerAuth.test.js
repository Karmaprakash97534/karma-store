const test = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword, signAccessToken, verifyAccessToken } = require("./customerAuth");

test("customer passwords are salted, hashed, and verified", async () => {
  const password = "KARVIO-Customer-Password-123!";
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("incorrect-password", first), false);
  assert.equal(await verifyPassword(password, "plaintext"), false);
});

test("customer password policy rejects weak and oversized values", async () => {
  await assert.rejects(() => hashPassword("short"), /12 to 128/);
  await assert.rejects(() => hashPassword("x".repeat(129)), /12 to 128/);
});

test("customer access token is signed, role-scoped, and rejects tampering", () => {
  const previous = process.env.CUSTOMER_JWT_SECRET;
  process.env.CUSTOMER_JWT_SECRET = "test-only-customer-secret-with-32-bytes-minimum";
  try {
    const token = signAccessToken("507f1f77bcf86cd799439011");
    const payload = verifyAccessToken(token);
    assert.equal(payload.sub, "507f1f77bcf86cd799439011");
    assert.equal(payload.role, "customer");
    assert.equal(payload.sv, 0);
    assert.equal(verifyAccessToken(signAccessToken("507f1f77bcf86cd799439011", 3)).sv, 3);
    assert.equal(payload.exp - payload.iat, 60 * 60);
    assert.equal(verifyAccessToken(token + "tampered"), null);
    assert.equal(verifyAccessToken("not-a-token"), null);
  } finally {
    if (previous === undefined) delete process.env.CUSTOMER_JWT_SECRET;
    else process.env.CUSTOMER_JWT_SECRET = previous;
  }
});

test("customer tokens require a dedicated secret", () => {
  const previous = process.env.CUSTOMER_JWT_SECRET;
  delete process.env.CUSTOMER_JWT_SECRET;
  try {
    assert.throws(() => signAccessToken("507f1f77bcf86cd799439011"), /CUSTOMER_JWT_SECRET/);
  } finally {
    if (previous !== undefined) process.env.CUSTOMER_JWT_SECRET = previous;
  }
});
