const test = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword, signCustomerToken, verifyCustomerToken } = require("./customerAuth");

process.env.CUSTOMER_JWT_SECRET = "test-customer-secret-that-is-at-least-32-bytes-long";

test("customer password hashes verify only the correct password", async () => {
  const hash = await hashPassword("a-strong-password-123");
  assert.match(hash, /^scrypt\\$/);
  assert.equal(await verifyPassword("a-strong-password-123", hash), true);
  assert.equal(await verifyPassword("wrong-password", hash), false);
});

test("customer access token verifies its subject and rejects tampering", () => {
  const id = "507f1f77bcf86cd799439011";
  const token = signCustomerToken(id);
  assert.equal(verifyCustomerToken(token).sub, id);
  assert.equal(verifyCustomerToken(token + "tampered"), null);
  assert.equal(verifyCustomerToken("not-a-token"), null);
});

test("customer token requires a sufficiently long signing secret", () => {
  const secret = process.env.CUSTOMER_JWT_SECRET;
  process.env.CUSTOMER_JWT_SECRET = "short";
  assert.throws(() => signCustomerToken("507f1f77bcf86cd799439011"), /at least 32 bytes/);
  process.env.CUSTOMER_JWT_SECRET = secret;
});
