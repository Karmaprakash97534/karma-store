const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Seller = require("../models/Seller");
const { createActivationToken, hashPassword, buildActivationFilter, buildActivationUpdate } = require("../utils/sellerAuth");

test("MongoDB allows only one concurrent use of a seller activation token", async () => {
  const uri = process.env.TEST_MONGODB_URI;
  assert.ok(uri, "TEST_MONGODB_URI must point to the CI MongoDB service");

  await mongoose.connect(uri);
  const email = `activation-race-${process.pid}-${Date.now()}@example.test`;
  const activation = createActivationToken();
  const applicationId = new mongoose.Types.ObjectId();

  try {
    await Seller.create({
      applicationId,
      businessName: "Concurrency Test Shop",
      ownerName: "CI Test",
      email,
      phone: "9876543210",
      activationTokenHash: activation.tokenHash,
      activationExpiresAt: new Date(Date.now() + 60_000),
      status: "pending_activation",
    });

    const [passwordHashA, passwordHashB] = await Promise.all([
      hashPassword("KARVIO-test-password-A"),
      hashPassword("KARVIO-test-password-B"),
    ]);

    const filter = buildActivationFilter(activation.token);
    const [first, second] = await Promise.all([
      Seller.findOneAndUpdate(filter, buildActivationUpdate(passwordHashA), { new: true, runValidators: true }),
      Seller.findOneAndUpdate(filter, buildActivationUpdate(passwordHashB), { new: true, runValidators: true }),
    ]);

    assert.equal([first, second].filter(Boolean).length, 1, "exactly one request must consume the token");
    const stored = await Seller.findOne({ email }).select("+passwordHash +activationTokenHash");
    assert.equal(stored.status, "active");
    assert.equal(stored.activationTokenHash, null);
    assert.equal(stored.activationExpiresAt, null);
    assert.ok([passwordHashA, passwordHashB].includes(stored.passwordHash));
  } finally {
    await Seller.deleteOne({ email });
    await mongoose.disconnect();
  }
});
