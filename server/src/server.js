const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const productRoutes = require("./routes/productRoutes");
const orderRoutes = require("./routes/orderRoutes");
const sellerRoutes = require("./routes/sellerRoutes");
const adminRoutes = require("./routes/adminRoutes");

const app = express();
// Render terminates TLS and forwards the original client IP through one trusted proxy hop.
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 1);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
  throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 5.");
}
app.set("trust proxy", trustProxyHops);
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
app.use(express.json({ limit: "1mb" }));

app.get("/api/v1/health", (req, res) => {
  res.json({
    success: true,
    message: "KARVIO API is running",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

app.use("/api/v1/products", productRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/sellers", sellerRoutes);
app.use("/api/v1/admin", adminRoutes);

app.use((req, res) => res.status(404).json({ success: false, message: "API route not found" }));
app.use((err, req, res, next) => {
  console.error("Server error:", err.message);
  res.status(500).json({ success: false, message: "Internal server error" });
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

startServer();
