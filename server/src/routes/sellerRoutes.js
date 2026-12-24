const express = require("express");
const SellerApplication = require("../models/SellerApplication");

const router = express.Router();

function requireAdmin(req, res, next) {
  const expected = process.env.ADMIN_PASSWORD;
  const supplied = req.get("x-admin-password");
  if (!expected) return res.status(503).json({ success: false, message: "Admin access is not configured." });
  if (!supplied || supplied !== expected) return res.status(401).json({ success: false, message: "Unauthorized." });
  next();
}

function validateApplication(body) {
  const value = {
    businessName: String(body.businessName || "").trim(),
    ownerName: String(body.ownerName || "").trim(),
    email: String(body.email || "").trim().toLowerCase(),
    phone: String(body.phone || "").replace(/[\\s-]/g, ""),
    gstin: String(body.gstin || "").trim().toUpperCase(),
    businessAddress: String(body.businessAddress || "").trim(),
  };
  if (!value.businessName || value.businessName.length > 120) return { error: "Business name is required (max 120 characters)." };
  if (!value.ownerName || value.ownerName.length > 100) return { error: "Owner name is required (max 100 characters)." };
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value.email) || value.email.length > 254) return { error: "Enter a valid email address." };
  if (!/^[6-9]\\d{9}$/.test(value.phone)) return { error: "Enter a valid 10-digit Indian mobile number." };
  if (value.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value.gstin)) return { error: "Enter a valid GSTIN or leave it blank." };
  if (!value.businessAddress || value.businessAddress.length > 500) return { error: "Business address is required (max 500 characters)." };
  return { value };
}

// Public seller application. Applications remain pending until admin review.
router.post("/applications", async (req, res) => {
  const validation = validateApplication(req.body || {});
  if (validation.error) return res.status(400).json({ success: false, message: validation.error });
  try {
    const application = await SellerApplication.create(validation.value);
    return res.status(201).json({
      success: true,
      message: "Seller application submitted. KARVIO will review it before seller access is enabled.",
      applicationId: application._id,
      status: application.status,
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ success: false, message: "An application already exists for this email." });
    console.error("Seller application error:", err.message);
    return res.status(500).json({ success: false, message: "Could not submit seller application." });
  }
});

// Admin-only application list. Applicant details are never public.
router.get("/applications", requireAdmin, async (req, res) => {
  try {
    const applications = await SellerApplication.find().select("-__v").sort({ createdAt: -1 }).lean();
    res.json({ success: true, count: applications.length, applications });
  } catch (err) {
    console.error("Seller application list error:", err.message);
    res.status(500).json({ success: false, message: "Could not load seller applications." });
  }
});

// Approval/rejection does not yet create login credentials or dashboard access.
router.patch("/applications/:id/status", requireAdmin, async (req, res) => {
  const { id } = req.params;
  if (!/^[a-f\\d]{24}$/i.test(id)) return res.status(400).json({ success: false, message: "Invalid application ID." });
  const status = String(req.body?.status || "");
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ success: false, message: "Status must be approved or rejected." });
  try {
    const application = await SellerApplication.findByIdAndUpdate(id, { status, reviewedAt: new Date() }, { new: true, runValidators: true }).select("-__v");
    if (!application) return res.status(404).json({ success: false, message: "Seller application not found." });
    res.json({ success: true, message: `Seller application ${status}.`, application });
  } catch (err) {
    console.error("Seller application review error:", err.message);
    res.status(500).json({ success: false, message: "Could not update seller application." });
  }
});

module.exports = router;
