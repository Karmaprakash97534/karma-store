const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);
const TOKEN_TTL_SECONDS = 60 * 60;

function getJwtSecret() {
  const secret = process.env.CUSTOMER_JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("CUSTOMER_JWT_SECRET must contain at least 32 bytes.");
  }
  return secret;
}

async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    throw new TypeError("Password must be 12 to 128 characters.");
  }
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return "scrypt$" + salt.toString("hex") + "$" + derived.toString("hex");
}

async function verifyPassword(password, stored) {
  if (typeof password !== "string" || typeof stored !== "string") return false;
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !/^[a-f0-9]{32}$/i.test(saltHex || "") || !/^[a-f0-9]{128}$/i.test(hashHex || "")) return false;
  const derived = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  return crypto.timingSafeEqual(derived, Buffer.from(hashHex, "hex"));
}

function signAccessToken(customerId, sessionVersion = 0) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: String(customerId),
    role: "customer",
    sv: Number.isSafeInteger(sessionVersion) && sessionVersion >= 0 ? sessionVersion : 0,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  })).toString("base64url");
  const data = header + "." + payload;
  const signature = crypto.createHmac("sha256", getJwtSecret()).update(data).digest("base64url");
  return data + "." + signature;
}

function verifyAccessToken(token) {
  if (typeof token !== "string" || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const expected = crypto.createHmac("sha256", getJwtSecret())
      .update(parts[0] + "." + parts[1]).digest();
    const supplied = Buffer.from(parts[2], "base64url");
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      header.alg !== "HS256" ||
      payload.role !== "customer" ||
      (payload.sv !== undefined && (!Number.isSafeInteger(payload.sv) || payload.sv < 0)) ||
      typeof payload.sub !== "string" ||
      !/^[a-f\d]{24}$/i.test(payload.sub) ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= now
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

module.exports = { hashPassword, verifyPassword, signAccessToken, verifyAccessToken, TOKEN_TTL_SECONDS };
