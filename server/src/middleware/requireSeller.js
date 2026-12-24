const Seller = require("../models/Seller");
const { verifyAccessToken } = require("../utils/sellerAuth");

async function requireSeller(req, res, next) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ success: false, message: "Seller login required." });

  let payload;
  try {
    payload = verifyAccessToken(match[1]);
  } catch (error) {
    console.error("Seller token configuration error:", error.message);
    return res.status(503).json({ success: false, message: "Seller authentication is not configured." });
  }
  if (!payload) return res.status(401).json({ success: false, message: "Session is invalid or expired. Please log in again." });

  try {
    const seller = await Seller.findById(payload.sub).select("_id businessName ownerName email status").lean();
    if (!seller || seller.status !== "active") {
      return res.status(401).json({ success: false, message: "Seller account is not active." });
    }
    req.seller = seller;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = requireSeller;
