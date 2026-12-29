const test = require("node:test");
const assert = require("node:assert/strict");
const {
  RESET_TOKEN_TTL_MS,
  createPasswordResetToken,
  hashPasswordResetToken,
  getResetUrl,
} = require("./customerPasswordReset");

test("password reset tokens are cryptographically random, hashed, and short lived", () => {
  const first = createPasswordResetToken();
  const second = createPasswordResetToken();
  assert.notEqual(first.token, second.token);
  assert.equal(first.token.length, 43);
  assert.equal(first.tokenHash, hashPasswordResetToken(first.token));
  assert.equal(first.tokenHash.length, 64);
  assert.notEqual(first.token, first.tokenHash);
  assert.ok(first.expiresAt.getTime() > Date.now());
  assert.ok(first.expiresAt.getTime() <= Date.now() + RESET_TOKEN_TTL_MS + 100);
  assert.equal(hashPasswordResetToken("too-short"), null);
  assert.equal(hashPasswordResetToken(null), null);
});

test("password reset URLs require HTTPS outside local development", () => {
  const previousUrl = process.env.CUSTOMER_RESET_URL;
  const previousNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    process.env.CUSTOMER_RESET_URL = "http://shop.example.test/reset-password";
    assert.throws(() => getResetUrl("token"), /HTTPS/);
    process.env.CUSTOMER_RESET_URL = "https://shop.example.test/reset-password";
    const url = new URL(getResetUrl("sample-token"));
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, "shop.example.test");
    assert.equal(url.searchParams.get("token"), "sample-token");
    process.env.CUSTOMER_RESET_URL = "https://user:password@shop.example.test/reset-password";
    assert.throws(() => getResetUrl("token"), /unsupported components/);
  } finally {
    if (previousUrl === undefined) delete process.env.CUSTOMER_RESET_URL;
    else process.env.CUSTOMER_RESET_URL = previousUrl;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});
