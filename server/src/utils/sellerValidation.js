"use strict";

function validateApplication(body = {}) {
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

module.exports = { validateApplication };
