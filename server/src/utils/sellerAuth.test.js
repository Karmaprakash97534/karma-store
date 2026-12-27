const test = require("node:test");
const assert = require("node:assert/strict");
const {
  hashToken,
  hashPassword,
  verifyPassword,
  signAccessToken,
  verifyAccessToken,
  createActivationToken,
} = require("./sellerAuth");

test("seller passwords are salted and can be verified", async () => {
  const first = await hashPassword("KARVIO-Seller-Password-123!");
  const second = await hashPassword("KARVIO-Seller-Password-123!");
  assert.notEqual(first, second);
  assert.equal(await verifyPassword("KARVIO-Seller-Password-123!", first), true);
  assert.equal(await verifyPassword("wrong-password", first), false);
});

test("seller access token is signed and rejects tampering", () => {
  const previous = process.env.SELLER_JWT_SECRET;
  process.env.SELLER_JWT_SECRET = "test-only-secret-with-at-least-32-bytes";
  try {
    const token = signAccessToken("507f1f77bcf86cd799439011");
    const payload = verifyAccessToken(token);
    assert.equal(payload.sub, "507f1f77bcf86cd799439011");
    assert.equal(payload.role, "seller");
    assert.equal(verifyAccessToken(token + "tampered"), null);
  } finally {
    if (previous === undefined) delete process.env.SELLER_JWT_SECRET;
    else process.env.SELLER_JWT_SECRET = previous;
  }
});

test("activation tokens are random and only their hashes are stored", () => {
  const first = createActivationToken();
  const second = createActivationToken();
  assert.match(first.token, /^[a-f0-9]{64}$/);
  assert.equal(first.tokenHash, hashToken(first.token));
  assert.notEqual(first.token, second.token);
  assert.notEqual(first.tokenHash, first.token);
});


test("activation filter only matches pending sellers with a future expiry and hashed token", () => {
  const { buildActivationFilter } = require("./sellerAuth");
  const now = new Date("2026-12-27T12:00:00.000Z");
  const token = "a".repeat(64);
  assert.deepEqual(buildActivationFilter(token, now), {
    activationTokenHash: hashToken(token),
    status: "pending_activation",
    activationExpiresAt: { $gt: now },
  });
  assert.notEqual(buildActivationFilter(token, now).activationTokenHash, token);
});

test("activation update activates seller and clears the one-time token", () => {
  const { buildActivationUpdate } = require("./sellerAuth");
  assert.deepEqual(buildActivationUpdate("scrypt$hashed-password"), {
    $set: {
      passwordHash: "scrypt$hashed-password",
      activationTokenHash: null,
      activationExpiresAt: null,
      status: "active",
    },
  });
});
