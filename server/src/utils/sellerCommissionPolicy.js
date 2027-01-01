const MAX_COMMISSION_RATE_BPS = 10000;

function percentToBasisPoints(percent) {
  const value = Number(percent);
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100 ||
    Math.round(value * 100) !== value * 100
  ) {
    throw new RangeError("Commission must be between 0 and 100%, with at most two decimal places.");
  }
  return Math.round(value * 100);
}

function validatePolicySnapshot(policy) {
  if (!policy || !Number.isInteger(policy.version) || policy.version < 1) {
    throw new TypeError("Policy version must be a positive integer.");
  }
  if (
    !Number.isInteger(policy.commissionRateBps) ||
    policy.commissionRateBps < 0 ||
    policy.commissionRateBps > MAX_COMMISSION_RATE_BPS
  ) {
    throw new RangeError("Commission rate must be integer basis points between 0 and 10000.");
  }
  if (!(policy.effectiveFrom instanceof Date) || Number.isNaN(policy.effectiveFrom.getTime())) {
    throw new TypeError("A valid policy effectiveFrom date is required.");
  }
  if (typeof policy.createdByAdminId !== "string" || !policy.createdByAdminId.trim()) {
    throw new TypeError("The admin actor is required for commission policy audit.");
  }
  return true;
}

// Half-up integer rounding; all monetary input/output remains integer paise.
function calculateCommissionPaise(grossAmountPaise, commissionRateBps) {
  if (!Number.isSafeInteger(grossAmountPaise) || grossAmountPaise < 0) {
    throw new RangeError("Gross amount must be a non-negative safe integer in paise.");
  }
  if (
    !Number.isInteger(commissionRateBps) ||
    commissionRateBps < 0 ||
    commissionRateBps > MAX_COMMISSION_RATE_BPS
  ) {
    throw new RangeError("Commission rate must be integer basis points between 0 and 10000.");
  }
  const numerator = BigInt(grossAmountPaise) * BigInt(commissionRateBps);
  return Number((numerator + 5000n) / 10000n);
}

module.exports = {
  MAX_COMMISSION_RATE_BPS,
  percentToBasisPoints,
  validatePolicySnapshot,
  calculateCommissionPaise,
};
