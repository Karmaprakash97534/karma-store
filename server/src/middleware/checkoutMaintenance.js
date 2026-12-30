/**
 * Operational checkout write-freeze switch.
 *
 * Set CHECKOUT_MAINTENANCE_MODE=true in the API environment and restart the
 * API containers to temporarily reject new order writes during a migration.
 * Reads and order tracking remain available.
 */
function checkoutMaintenance(req, res, next) {
  if (String(process.env.CHECKOUT_MAINTENANCE_MODE || "").toLowerCase() !== "true") {
    return next();
  }

  res.set("Retry-After", "300");
  return res.status(503).json({
    success: false,
    code: "CHECKOUT_MAINTENANCE",
    message: "Checkout is temporarily unavailable for maintenance. Please try again shortly.",
  });
}

module.exports = checkoutMaintenance;
