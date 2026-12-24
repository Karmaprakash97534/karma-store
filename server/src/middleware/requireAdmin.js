const { verifyAdminToken } = require("../utils/adminAuth");

function requireAdmin(req, res, next) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ success: false, message: "Admin login required." });
  }

  let payload;
  try {
    payload = verifyAdminToken(match[1]);
  } catch (error) {
    console.error("Admin JWT configuration error:", error.message);
    return res.status(503).json({ success: false, message: "Admin authentication is not configured." });
  }

  if (!payload) {
    return res.status(401).json({ success: false, message: "Admin session is invalid or expired. Please sign in again." });
  }

  req.admin = { id: payload.sub, role: payload.role };
  next();
}

module.exports = requireAdmin;
