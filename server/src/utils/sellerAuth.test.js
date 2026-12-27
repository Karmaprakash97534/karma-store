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


test("seller token verification fails closed when the JWT secret is missing or weak", () => {
  const previous = process.env.SELLER_JWT_SECRET;
  try {
    delete process.env.SELLER_JWT_SECRET;
    assert.equal(verifyAccessToken("header.payload.signature"), null);
    process.env.SELLER_JWT_SECRET = "too-short";
    assert.equal(verifyAccessToken("header.payload.signature"), null);
  } finally {
    if (previous === undefined) delete process.env.SELLER_JWT_SECRET;
    else process.env.SELLER_JWT_SECRET = previous;
  }
});

test("seller access token rejects expired tokens and invalid seller claims", () => {
  const crypto = require("node:crypto");
  const previous = process.env.SELLER_JWT_SECRET;
  const secret = "test-only-secret-with-at-least-32-bytes";
  process.env.SELLER_JWT_SECRET = secret;
  const makeToken = (payload) => {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const data = header + "." + body;
    const signature = crypto.createHmac("sha256", secret).update(data).digest("base64url");
    return data + "." + signature;
  };
  try {
    const now = Math.floor(Date.now() / 1000);
    assert.equal(verifyAccessToken(makeToken({
      sub: "507f1f77bcf86cd799439011", role: "seller", iat: now - 90000, exp: now - 1,
    })), null);
    assert.equal(verifyAccessToken(makeToken({
      sub: "not-an-object-id", role: "seller", iat: now, exp: now + 3600,
    })), null);
    assert.equal(verifyAccessToken(makeToken({
      sub: "507f1f77bcf86cd799439011", role: "admin", iat: now, exp: now + 3600,
    })), null);
    assert.equal(verifyAccessToken(makeToken({
      sub: "507f1f77bcf86cd799439011", role: "seller", exp: now + 3600,
    })), null);
    assert.equal(verifyAccessToken(makeToken({
      sub: "507f1f77bcf86cd799439011", role: "seller", iat: now + 120, exp: now + 3600,
    })), null);
    assert.equal(verifyAccessToken(makeToken({
      sub: "507f1f77bcf86cd799439011", role: "seller", iat: now, exp: now + 28801,
    })), null);
  } finally {
    if (previous === undefined) delete process.env.SELLER_JWT_SECRET;
    else process.env.SELLER_JWT_SECRET = previous;
  }
});

