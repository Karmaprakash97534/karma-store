const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const productRoutes = require("./routes/productRoutes");
const quoteRequestRoutes = require("./routes/quoteRequestRoutes");
const { createAiRouter } = require("./routes/aiRoutes");
const orderRoutes = require("./routes/orderRoutes");
const sellerRoutes = require("./routes/sellerRoutes");
const adminRoutes = require("./routes/adminRoutes");
const razorpayWebhookRoutes = require("./routes/razorpayWebhook");
const razorpayPaymentRoutes = require("./routes/razorpayPaymentRoutes");
const razorpayPaymentVerificationRoutes = require("./routes/razorpayPaymentVerificationRoutes");
const { getHealthStatus } = require("./utils/healthStatus");
const { createRequestContext } = require("./middleware/requestContext");

const app = express();

// Attach a per-request correlation ID and structured completion log before routes.
app.use(createRequestContext());

// Render forwards requests through one trusted reverse-proxy hop.
// Use the original client IP for seller authentication rate limiting.
app.set("trust proxy", 1);
const configuredOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const allowedOrigins = [...new Set([
  ...configuredOrigins,
  "https://karma-store-hosd.vercel.app",
  "https://karma-store-rkr5.vercel.app",
  "https://karma-store-rkr5-gjphyqorh-prakash-vishwakarmas-projects.vercel.app",
  "https://karma-store-x45e.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5180",
])];

const isAllowedVercelPreview = (origin = "") =>
  /^https:\/\/karma-store-rkr5-[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
  /^https:\/\/karma-store-x45e-[a-z0-9-]+-prakash-vishwakarmas-projects\.vercel\.app$/i.test(origin);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || isAllowedVercelPreview(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed by CORS"));
  },
}));

// Razorpay signs the exact raw bytes. Mount this before express.json().
app.use(
  "/api/v1/payments/razorpay/webhook",
  express.raw({ type: "application/json", limit: "256kb" }),
  razorpayWebhookRoutes
);
app.use(express.json({ limit: "1mb" }));

app.get("/api/v1/health", (req, res) => {
  const health = getHealthStatus(mongoose.connection.readyState);
  res.status(health.httpStatus).json(health.body);
});

app.use("/api/v1/products", productRoutes);
app.use("/api/v1/quotes", quoteRequestRoutes);
app.use("/api/v1/ai", createAiRouter({ rateLimitCollection: mongoose.connection.collection("seller_rate_limits") }));
app.use("/api/v1/payments/razorpay", razorpayPaymentRoutes);
app.use("/api/v1/payments/razorpay", razorpayPaymentVerificationRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/sellers", sellerRoutes);
app.use("/api/v1/admin", adminRoutes);

app.use((req, res) => res.status(404).json({
  success: false,
  message: "API route not found",
  requestId: req.requestId,
}));
app.use((err, req, res, next) => {
  console.error(JSON.stringify({
    event: "http_request_failed",
    requestId: req.requestId,
    errorName: err && err.name ? err.name : "Error",
    statusCode: 500,
  }));
  res.status(500).json({
    success: false,
    message: "Internal server error",
    requestId: req.requestId,
  });
});

async function startServer() {
  try {
    if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing in .env");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("MongoDB connected successfully");
    const port = process.env.PORT || 5000;
    app.listen(port, "0.0.0.0", () => console.log("KARVIO API running on port " + port));
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
}


// Export the Express app for Vercel serverless functions and integration tests.
module.exports = app;

// Start a persistent HTTP listener only when this file is run directly.
if (require.main === module) {
  startServer();
}
