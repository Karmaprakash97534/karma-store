const crypto = require("crypto");

const RESET_TOKEN_BYTES = 32;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

function createPasswordResetToken() {
  const token = crypto.randomBytes(RESET_TOKEN_BYTES).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  return { token, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) };
}

function hashPasswordResetToken(token) {
  if (typeof token !== "string" || token.length < 32 || token.length > 256) return null;
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getResetUrl(token) {
  const configured = process.env.CUSTOMER_RESET_URL;
  if (!configured) throw new Error("Customer password reset URL is not configured.");
  const url = new URL(configured);
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(isLocal && process.env.NODE_ENV !== "production")) {
    throw new Error("Customer password reset URL must use HTTPS.");
  }
  if (url.username || url.password || url.hash) {
    throw new Error("Customer password reset URL contains unsupported components.");
  }
  url.searchParams.set("token", token);
  return url.toString();
}

async function sendPasswordResetEmail({ email, token }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CUSTOMER_RESET_FROM;
  if (!apiKey || !from) throw new Error("Customer password recovery email is not configured.");

  const resetUrl = getResetUrl(token);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Reset your KARVIO password",
      text: "We received a request to reset your KARVIO password. This link expires in 15 minutes and can be used once: " +
        resetUrl + "\\n\\nIf you did not request this, you can ignore this email.",
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    // Do not include provider response bodies, recipient addresses, or tokens in logs.
    throw new Error("Password recovery email provider rejected the request.");
  }
}

module.exports = {
  RESET_TOKEN_TTL_MS,
  createPasswordResetToken,
  hashPasswordResetToken,
  getResetUrl,
  sendPasswordResetEmail,
};
