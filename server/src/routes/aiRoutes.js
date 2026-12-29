"use strict";

const express = require("express");
const Product = require("../models/Product");
const {
  MAX_CONTEXT_PRODUCTS,
  validateAssistantMessage,
  buildCatalogueQuery,
  buildAssistantInput,
  extractResponseText,
} = require("../utils/aiAssistant");

const router = express.Router();
const requestWindows = new Map();
const AI_REQUEST_LIMIT = 8;
const AI_WINDOW_MS = 10 * 60 * 1000;

function allowAssistantRequest(ip, now = Date.now()) {
  const key = String(ip || "unknown");
  const current = requestWindows.get(key);
  if (!current || now - current.startedAt >= AI_WINDOW_MS) {
    requestWindows.set(key, { startedAt: now, count: 1 });
  } else if (current.count >= AI_REQUEST_LIMIT) {
    return false;
  } else {
    current.count += 1;
  }
  if (requestWindows.size > 5000) {
    for (const [candidate, window] of requestWindows) {
      if (now - window.startedAt >= AI_WINDOW_MS) requestWindows.delete(candidate);
    }
    if (requestWindows.size > 5000) return false;
  }
  return true;
}

router.get("/status", (req, res) => {
  const configured = Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL);
  return res.json({ success: true, available: configured });
});

router.post("/assistant", async (req, res) => {
  const validation = validateAssistantMessage(req.body?.message);
  if (validation.error) {
    return res.status(400).json({ success: false, message: validation.error });
  }

  if (!allowAssistantRequest(req.ip)) {
    return res.status(429).json({ success: false, message: "Too many AI questions. Please wait a few minutes and try again." });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  if (!apiKey || !model) {
    return res.status(503).json({
      success: false,
      code: "AI_NOT_CONFIGURED",
      message: "The KARVIO AI assistant is not configured yet.",
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const approvedFilter = {
      active: true,
      approvalStatus: { $in: ["approved", null] },
    };
    const query = buildCatalogueQuery(validation.value);
    const products = await Product.find({ ...approvedFilter, ...query })
      .select("name category brand price stock description sizes")
      .sort({ updatedAt: -1 })
      .limit(MAX_CONTEXT_PRODUCTS)
      .lean();

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: buildAssistantInput(validation.value, products),
        max_output_tokens: 350,
        store: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const requestId = response.headers.get("x-request-id");
      console.error("KARVIO AI provider error:", response.status, requestId || "request-id-unavailable");
      return res.status(502).json({
        success: false,
        message: "The AI assistant is temporarily unavailable. Please try again.",
      });
    }

    const payload = await response.json();
    const answer = extractResponseText(payload);
    if (!answer) {
      return res.status(502).json({
        success: false,
        message: "The AI assistant could not prepare an answer. Please try again.",
      });
    }
    return res.json({ success: true, answer });
  } catch (error) {
    if (error.name === "AbortError") {
      return res.status(504).json({ success: false, message: "The AI assistant took too long. Please try again." });
    }
    console.error("KARVIO AI assistant failed:", error.message);
    return res.status(500).json({ success: false, message: "The AI assistant is temporarily unavailable." });
  } finally {
    clearTimeout(timeout);
  }
});

module.exports = router;
