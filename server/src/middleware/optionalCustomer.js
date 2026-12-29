const requireCustomer = require("./requireCustomer");

// Guest requests remain public. If a bearer token is supplied, it must be valid;
// invalid credentials must never silently downgrade an authenticated request to guest.
async function optionalCustomer(req, res, next) {
  const authorization = req.get("authorization") || "";
  if (!authorization) return next();
  return requireCustomer(req, res, next);
}

module.exports = optionalCustomer;
