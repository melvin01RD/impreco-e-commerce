import test from "node:test";
import assert from "node:assert/strict";

// Never reached: the test replaces mongoose.connect.
process.env.MONGODB_URI = "mongodb://127.0.0.1:1/auth-init-retry";
process.env.BETTER_AUTH_SECRET = "test-only-".repeat(4);

test("a failed first connection is retried by the next session read", async () => {
  const { auth } = await import("../lib/auth/auth");
  const { mongoose } = await import("../lib/db");
  const read = () => auth.api.getSession({ headers: new Headers() });

  let attempts = 0;
  const connect = mongoose.connect;
  mongoose.connect = (async () => {
    attempts += 1;
    throw new Error("unreachable");
  }) as typeof mongoose.connect;
  try {
    // Callers sharing one start share its failure, and its single attempt.
    const together = await Promise.allSettled([read(), read()]);
    assert.deepEqual(together.map((r) => r.status), ["rejected", "rejected"]);
    assert.equal(attempts, 1);

    await assert.rejects(read());
    assert.equal(attempts, 2);
  } finally {
    mongoose.connect = connect;
  }
});

test("reading the settings opens the connection instead of assuming one", async () => {
  const { getSettings } = await import("../models/settings.model");
  const { mongoose } = await import("../lib/db");

  let attempts = 0;
  const connect = mongoose.connect;
  mongoose.connect = (async () => {
    attempts += 1;
    throw new Error("unreachable");
  }) as typeof mongoose.connect;
  try {
    // Not "Cannot call `settings.findOne()` before initial connection is
    // complete": a page may read the settings before anything else connects.
    await assert.rejects(getSettings(), /MongoDB connection failed/);
    assert.equal(attempts, 1);
  } finally {
    mongoose.connect = connect;
  }
});
