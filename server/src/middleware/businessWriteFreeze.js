/**
 * Global API write freeze for a controlled database migration.
 *
 * Mount after the signed Razorpay raw-body webhook route and before all
 * business routers. This deliberately blocks every API mutation method,
 * including seller/admin/customer writes and POST-based login/activation.
 * GET/HEAD reads and the signed payment webhook remain available.
 */
function businessWriteFreeze(req, res, next) {
  if (String(process.env.BUSINESS_WRITE_FREEZE || "").toLowerCase() !== "true") {
    return next();
  }

  if (!["POST", "PUT", "PATCH", "DELETE"].includes(String(req.method || "").toUpperCase())) {
    return next();
  }

  res.set("Retry-After", "300");
  return res.status(503).json({
    success: false,
    code: "BUSINESS_WRITE_FREEZE",
    message: "KARVIO is temporarily read-only for a controlled data migration. Please retry later.",
  });
}

module.exports = businessWriteFreeze;
