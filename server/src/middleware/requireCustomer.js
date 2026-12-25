const Customer = require("../models/Customer");
const { verifyCustomerToken } = require("../utils/customerAuth");

function readToken(req) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\\s+(.+)$/i);
  return match ? match[1] : null;
}

async function requireCustomer(req, res, next) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ success: false, message: "Customer login required." });
  try {
    const payload = verifyCustomerToken(token);
    if (!payload) return res.status(401).json({ success: false, message: "Customer session is invalid or expired. Please sign in again." });
    const customer = await Customer.findById(payload.sub).select("_id name email emailVerified");
    if (!customer) return res.status(401).json({ success: false, message: "Customer account was not found." });
    req.customer = customer;
    return next();
  } catch (error) {
    if (error.message.includes("CUSTOMER_JWT_SECRET")) return res.status(503).json({ success: false, message: "Customer authentication is not configured." });
    return next(error);
  }
}

async function optionalCustomer(req, res, next) {
  const authorization = req.get("authorization") || "";
  if (!authorization) return next();
  const token = readToken(req);
  if (!token) return res.status(401).json({ success: false, message: "Invalid customer authorization header." });
  try {
    const payload = verifyCustomerToken(token);
    if (!payload) return res.status(401).json({ success: false, message: "Customer session is invalid or expired." });
    req.customer = await Customer.findById(payload.sub).select("_id name email");
    if (!req.customer) return res.status(401).json({ success: false, message: "Customer account was not found." });
    return next();
  } catch (error) {
    if (error.message.includes("CUSTOMER_JWT_SECRET")) return res.status(503).json({ success: false, message: "Customer authentication is not configured." });
    return next(error);
  }
}

module.exports = { requireCustomer, optionalCustomer };
