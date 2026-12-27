const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);
const TOKEN_TTL_SECONDS = 8 * 60 * 60;

function hashToken(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return "scrypt$" + salt.toString("hex") + "$" + derived.toString("hex");
}

async function verifyPassword(password, stored) {
  if (typeof stored !== "string") return false;
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !/^[a-f0-9]{32}$/i.test(saltHex || "") || !/^[a-f0-9]{128}$/i.test(hashHex || "")) return false;
  const derived = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  return crypto.timingSafeEqual(derived, Buffer.from(hashHex, "hex"));
}

function getJwtSecret() {
  const secret = process.env.SELLER_JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("SELLER_JWT_SECRET must contain at least 32 bytes.");
  }
  return secret;
}

function signAccessToken(sellerId) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: String(sellerId),
    role: "seller",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  })).toString("base64url");
  const data = header + "." + payload;
  const signature = crypto.createHmac("sha256", getJwtSecret()).update(data).digest("base64url");
  return data + "." + signature;
}

function verifyAccessToken(token) {
  if (typeof token !== "string" || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const data = parts[0] + "." + parts[1];
  const expected = crypto.createHmac("sha256", getJwtSecret()).update(data).digest();
  let supplied;
  try { supplied = Buffer.from(parts[2], "base64url"); } catch { return null; }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== "HS256" || payload.role !== "seller" || typeof payload.sub !== "string" || !/^[a-f\d]{24}$/i.test(payload.sub) || !Number.isFinite(payload.exp) || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

function createActivationToken() {
  const token = crypto.randomBytes(32).toString("hex");
  return { token, tokenHash: hashToken(token) };
}

function buildActivationFilter(token, now = new Date()) {
  return {
    activationTokenHash: hashToken(token),
    status: "pending_activation",
    activationExpiresAt: { $gt: now },
  };
}

function buildActivationUpdate(passwordHash) {
  return {
    $set: {
      passwordHash,
      activationTokenHash: null,
      activationExpiresAt: null,
      status: "active",
    },
  };
}

module.exports = {
  hashToken, hashPassword, verifyPassword, signAccessToken, verifyAccessToken,
  createActivationToken, buildActivationFilter, buildActivationUpdate,
};
