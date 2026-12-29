const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const { verifyAccessToken } = require("../utils/customerAuth");

async function requireCustomer(req, res, next) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ success: false, message: "Customer login required." });
  }

  let payload;
  try {
    payload = verifyAccessToken(match[1]);
  } catch (error) {
    console.error("Customer token configuration error:", error.message);
    return res.status(503).json({ success: false, message: "Customer authentication is not configured." });
  }
  if (!payload || !mongoose.isValidObjectId(payload.sub)) {
    return res.status(401).json({ success: false, message: "Session is invalid or expired. Please log in again." });
  }

  try {
    const customer = await Customer.findById(payload.sub)
      .select("_id name email phone status createdAt sessionVersion")
      .lean();
    if (!customer || customer.status !== "active" || (payload.sv ?? 0) !== (customer.sessionVersion ?? 0)) {
      return res.status(401).json({ success: false, message: "Customer account is not active." });
    }
    req.customer = customer;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = requireCustomer;
