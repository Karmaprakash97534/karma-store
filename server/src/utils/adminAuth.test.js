const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

const { signAdminToken, verifyAdminToken } = require("./adminAuth");

const SECRET = "test-admin-jwt-secret-with-more-than-32-bytes";
const TOKEN_TTL_SECONDS = 2 * 60 * 60;

function createSignedToken(payload, header = { alg: "HS256", typ: "JWT" }) {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const data = encodedHeader + "." + encodedPayload;
  const signature = crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
  return data + "." + signature;
}

test("admin JWT is signed and verifies with the configured secret", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const token = signAdminToken();
  const payload = verifyAdminToken(token);
  assert.equal(payload.role, "admin");
  assert.equal(payload.sub, "karvio-admin");
  assert.equal(payload.exp - payload.iat, TOKEN_TTL_SECONDS);
});

test("admin JWT rejects a tampered signature", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const token = signAdminToken();
  const [header, payload, signature] = token.split(".");
  const changedFirstSignatureChar = signature[0] === "A" ? "B" : "A";
  const tampered = [header, payload, changedFirstSignatureChar + signature.slice(1)].join(".");
  assert.equal(verifyAdminToken(tampered), null);
});

test("admin JWT rejects expired tokens", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const now = Math.floor(Date.now() / 1000);
  const token = createSignedToken({
    sub: "karvio-admin", role: "admin", iat: now - 100, exp: now - 1,
  });
  assert.equal(verifyAdminToken(token), null);
});

test("admin JWT rejects tokens with a future issued-at time", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const now = Math.floor(Date.now() / 1000);
  const token = createSignedToken({
    sub: "karvio-admin", role: "admin", iat: now + 60, exp: now + 3600,
  });
  assert.equal(verifyAdminToken(token), null);
});

test("admin JWT rejects tokens whose lifetime exceeds two hours", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const now = Math.floor(Date.now() / 1000);
  const token = createSignedToken({
    sub: "karvio-admin", role: "admin", iat: now - 1, exp: now + TOKEN_TTL_SECONDS + 1,
  });
  assert.equal(verifyAdminToken(token), null);
});

test("admin JWT rejects an unexpected token type", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const now = Math.floor(Date.now() / 1000);
  const token = createSignedToken({
    sub: "karvio-admin", role: "admin", iat: now, exp: now + 60,
  }, { alg: "HS256", typ: "NOT-JWT" });
  assert.equal(verifyAdminToken(token), null);
});

test("admin JWT refuses a missing or weak signing secret", () => {
  const previous = process.env.ADMIN_JWT_SECRET;
  delete process.env.ADMIN_JWT_SECRET;
  try {
    assert.throws(() => signAdminToken(), /at least 32 bytes/);
  } finally {
    if (previous === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = previous;
  }
});
