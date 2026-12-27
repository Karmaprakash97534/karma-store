const crypto = require("crypto");

const DEFAULT_WINDOW_MS = 15 * 60 * 1000;

/**
 * Creates an atomic MongoDB fixed-window limiter.
 * The unique key makes each scope/IP pair a single counter shared by all API instances.
 */
function createMongoRateLimiter({ model, clock = () => Date.now() }) {
  if (!model) throw new TypeError("A MongoDB rate-limit model is required.");

  let indexesReady;
  async function ensureIndexes() {
    if (!indexesReady) {
      indexesReady = model.init().catch((error) => {
        indexesReady = null;
        throw error;
      });
    }
    await indexesReady;
  }

  return async function consumeRateLimit({ scope, ip, limit, windowMs = DEFAULT_WINDOW_MS }) {
    if (!scope || !ip || !Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
      throw new TypeError("Valid scope, IP, limit, and window are required.");
    }

    await ensureIndexes();
    const now = new Date(clock());
    const cutoff = new Date(now.getTime() - windowMs);
    const expiresAt = new Date(now.getTime() + windowMs);
    // Hash the identifier so raw client IP addresses are not stored in this collection.
    const key = crypto.createHash("sha256").update(scope + ":" + ip).digest("hex");
    const windowExpired = {
      $or: [
        { $eq: [{ $type: "$windowStartedAt" }, "missing"] },
        { $lte: ["$windowStartedAt", cutoff] },
      ],
    };

    const filter = { key };
    const update = [{
      $set: {
        count: {
          $cond: [windowExpired, 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }],
        },
        windowStartedAt: {
          $cond: [windowExpired, now, "$windowStartedAt"],
        },
        expiresAt: {
          $cond: [windowExpired, expiresAt, "$expiresAt"],
        },
      },
    }];

    let result;
    try {
      result = await model.findOneAndUpdate(
        filter,
        update,
        { upsert: true, new: true, returnDocument: "after" }
      );
    } catch (error) {
      // Two first requests can race to create the unique key. The winner inserts;
      // the loser retries as an update so both requests are counted atomically.
      if (error.code !== 11000) throw error;
      result = await model.findOneAndUpdate(
        filter,
        update,
        { upsert: false, new: true, returnDocument: "after" }
      );
    }

    const record = result?.value || result;
    if (!record || !Number.isInteger(record.count)) {
      throw new Error("MongoDB rate-limit counter returned an invalid result.");
    }
    return record.count <= limit;
  };
}

module.exports = { createMongoRateLimiter, DEFAULT_WINDOW_MS };
