"use strict";

const express = require("express");
const requireAdmin = require("../middleware/requireAdmin");
const { generateTestPlan, VALID_MODULES } = require("../utils/aiTesting");
const { checkOllamaHealth, generateTestSuggestions } = require("../utils/ollama");

const router = express.Router();

// All AI-testing endpoints are restricted to authenticated administrators.
router.use(requireAdmin);

router.get("/modules", (req, res) => {
  res.json({
    success: true,
    modules: VALID_MODULES,
    executionEnabled: false,
    message: "Choose a module to generate a reviewable test plan."
  });
});

router.get("/ollama/status", async (req, res) => {
  try {
    const status = await checkOllamaHealth();
    return res.json({ success: true, ...status });
  } catch (error) {
    return res.status(503).json({ success: false, available: false, message: error.message });
  }
});

router.post("/ollama/test-suggestions", async (req, res) => {
  try {
    const { module, requirement } = req.body || {};
    const plan = await generateTestSuggestions({ module, requirement });
    return res.json({
      success: true,
      plan,
      notice: "AI suggestions are unverified. No tests were executed and no marketplace data was changed."
    });
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) console.error("KARVIO Ollama suggestion error:", error.message);
    return res.status(statusCode).json({
      success: false,
      message: statusCode === 500 ? "Could not generate AI test suggestions." : error.message
    });
  }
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
