const mongoose = require("mongoose");
const app = require("../src/server");

let connectionPromise;

async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(process.env.MONGODB_URI)
      .catch((error) => {
        connectionPromise = undefined;
        throw error;
      });
  }

  await connectionPromise;
}

module.exports = async function handler(req, res) {
  try {
    await connectDatabase();
    return app(req, res);
  } catch (error) {
    console.error("Vercel API startup failed:", error.message);
    if (!res.headersSent) {
      return res.status(503).json({
        success: false,
        message: "API temporarily unavailable",
      });
    }
  }
};

// Keep the raw request stream available for Razorpay webhook HMAC verification.
module.exports.config = {
  api: {
    bodyParser: false,
  },
};
