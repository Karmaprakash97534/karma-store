"use strict";

/**
 * KARVIO marketplace test-plan generator.
 * This is a deterministic, explainable baseline for AI-assisted QA.
 * It does not execute requests or mutate marketplace data.
 */

const TEST_BLUEPRINTS = {
  product: [
    ["PRODUCT-001", "Product has required name, category and price", "Valid product data", "Product is accepted and displayed", "high"],
    ["PRODUCT-002", "Reject a negative or non-numeric price", "price = -1 or \"abc\"", "Validation error; product is not saved", "high"],
    ["PRODUCT-003", "Reject negative stock", "stock = -1", "Validation error; stock remains unchanged", "high"],
    ["PRODUCT-004", "Reject an invalid image URL", "image = \"javascript:alert(1)\"", "Only HTTP/HTTPS image URLs are accepted", "medium"],
    ["PRODUCT-005", "Inactive product is hidden from public catalogue", "active = false", "Product is absent from public listing", "high"]
  ],
  seller: [
    ["SELLER-001", "Submit seller application with valid details", "Valid business, owner, email, phone and address", "Application is created with pending status", "high"],
    ["SELLER-002", "Reject malformed email or mobile number", "Invalid email or non-10-digit Indian mobile", "Validation error; no application is created", "high"],
    ["SELLER-003", "Prevent duplicate seller application", "Reuse an existing application email", "Conflict response; duplicate is not created", "high"],
    ["SELLER-004", "Seller cannot access another seller's products", "Seller A requests Seller B resource", "Request is denied", "critical"],
    ["SELLER-005", "Pending seller cannot use active seller functions", "Seller status = pending_activation", "Protected seller action is denied", "critical"]
  ],
  cart: [
    ["CART-001", "Add an available product to cart", "Active product with stock", "Correct product, size and quantity appear", "high"],
    ["CART-002", "Reject quantity below one", "quantity = 0", "Cart update is rejected", "medium"],
    ["CART-003", "Prevent quantity above available stock", "quantity greater than stock", "User receives stock validation", "high"],
    ["CART-004", "Remove a cart item", "Existing cart item", "Item is removed and totals recalculate", "medium"]
  ],
  order: [
    ["ORDER-001", "Place a valid COD order", "Valid customer, address and in-stock items", "Order is created with Pending status", "critical"],
    ["ORDER-002", "Reject invalid Indian mobile number", "phone = 12345", "400 validation response; no order is created", "high"],
    ["ORDER-003", "Reject invalid PIN code", "pincode = 123", "400 validation response; no order is created", "high"],
    ["ORDER-004", "Reject unavailable stock", "Requested quantity exceeds stock", "409 response; stock is not decremented", "critical"],
    ["ORDER-005", "Calculate free shipping at ₹1,999", "Subtotal = 1999", "Shipping fee is ₹0", "high"],
    ["ORDER-006", "Calculate shipping below ₹1,999", "Subtotal = 1998", "Shipping fee is ₹99", "high"],
    ["ORDER-007", "Ignore client-supplied item price", "Tampered price in checkout payload", "Server uses database product price", "critical"]
  ],
  security: [
    ["SEC-001", "Reject protected admin API without token", "No Authorization header", "401/403 response; no protected data returned", "critical"],
    ["SEC-002", "Reject invalid or expired admin token", "Malformed or expired Bearer token", "401/403 response", "critical"],
    ["SEC-003", "Reject untrusted browser origin", "Origin outside configured allowlist", "CORS request is blocked", "high"],
    ["SEC-004", "Do not expose applicant private details publicly", "Unauthenticated request for applications", "Access is denied", "critical"]
  ]
};

const VALID_MODULES = Object.keys(TEST_BLUEPRINTS);

function generateTestPlan(input = {}) {
  const moduleName = String(input.module || "").trim().toLowerCase();
  if (!VALID_MODULES.includes(moduleName)) {
    const error = new Error(`Unsupported module. Choose: ${VALID_MODULES.join(", ")}.`);
    error.code = "INVALID_TEST_MODULE";
    throw error;
  }

  const requestedLimit = Number.isInteger(input.limit) ? input.limit : 50;
  const limit = Math.min(Math.max(requestedLimit, 1), 50);
  const priority = input.priority ? String(input.priority).toLowerCase() : null;
  const cases = TEST_BLUEPRINTS[moduleName]
    .filter((row) => !priority || row[4] === priority)
    .slice(0, limit)
    .map(([id, title, testData, expectedResult, severity]) => ({
      id,
      module: moduleName,
      title,
      testData,
      expectedResult,
      priority: severity,
      status: "not-run"
    }));

  return {
    module: moduleName,
    generatedBy: "karvio-rule-based-test-planner",
    executionPerformed: false,
    total: cases.length,
    testCases: cases
  };
}

module.exports = { generateTestPlan, VALID_MODULES };
