const crypto = require("crypto");

const indexPromises = new WeakMap();

function createRateLimitKey(bucket, identifier) {
  const digest = crypto.createHash("sha256").update(String(identifier || "unknown")).digest("hex");
  return String(bucket) + ":" + digest;
}

async function ensureIndexes(collection) {
  let pending = indexPromises.get(collection);
  if (!pending) {
    pending = Promise.all([
      collection.createIndex({ key: 1 }, { unique: true, name: "seller_rate_limit_key_unique" }),
      collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "seller_rate_limit_ttl" }),
    ]);
    indexPromises.set(collection, pending);
  }
  try {
    await pending;
  } catch (error) {
    indexPromises.delete(collection);
    throw error;
  }
}

async function consumeRateLimit({ collection, key, limit, windowMs, now = new Date() }) {
  if (!collection || !key || !Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
    throw new TypeError("A collection, key, positive limit, and positive windowMs are required.");
  }
  await ensureIndexes(collection);

  const windowStart = new Date(now.getTime() - windowMs);
  const expiredWindow = {
    $or: [
      { $eq: [{ $type: "$windowStartedAt" }, "missing"] },
      { $lte: ["$windowStartedAt", windowStart] },
    ],
  };
  const pipeline = [{
    $set: {
      key: { $ifNull: ["$key", key] },
      count: { $cond: [expiredWindow, 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }] },
      windowStartedAt: { $cond: [expiredWindow, now, "$windowStartedAt"] },
      expiresAt: new Date(now.getTime() + windowMs),
    },
  }];

  let document;
  try {
    document = await collection.findOneAndUpdate(
      { key },
      pipeline,
      { upsert: true, returnDocument: "after" }
    );
  } catch (error) {
    // Concurrent first requests can race to create the unique key.
    if (error.code !== 11000) throw error;
    document = await collection.findOneAndUpdate(
      { key },
      pipeline,
      { returnDocument: "after" }
    );
  }
  document = document?.value || document;
  if (!document) throw new Error("Could not read the updated rate-limit counter.");

  const elapsed = Math.max(0, now.getTime() - new Date(document.windowStartedAt).getTime());
  return {
    allowed: document.count <= limit,
    count: document.count,
    retryAfterMs: Math.max(0, windowMs - elapsed),
  };
}

async function clearRateLimit({ collection, key }) {
  if (!collection || !key) return;
  await collection.deleteOne({ key });
}

module.exports = { createRateLimitKey, consumeRateLimit, clearRateLimit };
