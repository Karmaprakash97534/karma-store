const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

const { signAdminToken, verifyAdminToken } = require("./adminAuth");

const SECRET = "test-admin-jwt-secret-with-more-than-32-bytes";

test("admin JWT is signed and verifies with the configured secret", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const token = signAdminToken();
  const payload = verifyAdminToken(token);
  assert.equal(payload.role, "admin");
  assert.equal(payload.sub, "karvio-admin");
  assert.ok(payload.exp > Math.floor(Date.now() / 1000));
});

test("admin JWT rejects a tampered signature", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const token = signAdminToken();
  const tampered = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
  assert.equal(verifyAdminToken(tampered), null);
});

test("admin JWT rejects expired tokens", () => {
  process.env.ADMIN_JWT_SECRET = SECRET;
  const token = signAdminToken();
  const [header, encodedPayload] = token.split(".");
  const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  payload.exp = 1;
  const nextPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const data = header + "." + nextPayload;
  const signature = crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
  assert.equal(verifyAdminToken(data + "." + signature), null);
});

test("admin JWT refuses a missing or weak signing secret", () => {
  const previous = process.env.ADMIN_JWT_SECRET;
  delete process.env.ADMIN_JWT_SECRET;
  assert.throws(() => signAdminToken(), /at least 32 bytes/);
  if (previous === undefined) delete process.env.ADMIN_JWT_SECRET;
  else process.env.ADMIN_JWT_SECRET = previous;
});
