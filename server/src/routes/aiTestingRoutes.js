"use strict";

const express = require("express");
const requireAdmin = require("../middleware/requireAdmin");
const { generateTestPlan, VALID_MODULES } = require("../utils/aiTesting");

const router = express.Router();

// All test-planning endpoints are restricted to authenticated administrators.
router.use(requireAdmin);

router.get("/modules", (req, res) => {
  res.json({
    success: true,
    modules: VALID_MODULES,
    executionEnabled: false,
    message: "Choose a module to generate a reviewable test plan."
  });
});

router.post("/plans", (req, res) => {
  try {
    const { module, priority, limit } = req.body || {};

    if (priority !== undefined &&
        !["critical", "high", "medium"].includes(String(priority).toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: "Priority must be critical, high, or medium."
      });
    }

    if (limit !== undefined &&
        (!Number.isInteger(limit) || limit < 1 || limit > 50)) {
      return res.status(400).json({
        success: false,
        message: "Limit must be a whole number between 1 and 50."
      });
    }

    const plan = generateTestPlan({
      module,
      priority: priority === undefined ? undefined : String(priority).toLowerCase(),
      limit
    });

    return res.json({
      success: true,
      plan,
      notice: "These are generated test scenarios. No live tests were executed."
    });
  } catch (error) {
    if (error.code === "INVALID_TEST_MODULE") {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error("KARVIO test-plan generation error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Could not generate the test plan."
    });
  }
});

module.exports = router;
