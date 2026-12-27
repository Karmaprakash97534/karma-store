const test = require("node:test");
const assert = require("node:assert/strict");
const { reserveStock } = require("./stockReservation");

function makeInventory(initial) {
  const stock = new Map(Object.entries(initial));
  return {
    stock,
    async decrement(id, quantity) {
      const current = stock.get(id) || 0;
      if (current < quantity) return { modifiedCount: 0 };
      stock.set(id, current - quantity);
      return { modifiedCount: 1 };
    },
    async restore(id, quantity) {
      stock.set(id, (stock.get(id) || 0) + quantity);
    },
  };
}

test("restores earlier product reservations when a later product is out of stock", async () => {
  const inventory = makeInventory({ A: 5, B: 1 });
  const result = await reserveStock(
    new Map([["A", 2], ["B", 2]]),
    inventory.decrement,
    inventory.restore
  );
  assert.equal(result.success, false);
  assert.equal(inventory.stock.get("A"), 5);
  assert.equal(inventory.stock.get("B"), 1);
});

test("restores earlier reservations when a later stock update throws", async () => {
  const inventory = makeInventory({ A: 5, B: 5 });
  await assert.rejects(
    reserveStock(
      new Map([["A", 2], ["B", 1]]),
      async (id, quantity) => {
        if (id === "B") throw new Error("simulated database failure");
        return inventory.decrement(id, quantity);
      },
      inventory.restore
    ),
    /simulated database failure/
  );
  assert.equal(inventory.stock.get("A"), 5);
  assert.equal(inventory.stock.get("B"), 5);
});

test("allows only one concurrent reservation when one unit remains", async () => {
  const inventory = makeInventory({ A: 1 });
  const attempts = await Promise.all([
    reserveStock(new Map([["A", 1]]), inventory.decrement, inventory.restore),
    reserveStock(new Map([["A", 1]]), inventory.decrement, inventory.restore),
  ]);
  assert.equal(attempts.filter((attempt) => attempt.success).length, 1);
  assert.equal(attempts.filter((attempt) => !attempt.success).length, 1);
  assert.equal(inventory.stock.get("A"), 0);
});

test("rollback is safe to call again after all reservations are restored", async () => {
  const inventory = makeInventory({ A: 3 });
  const result = await reserveStock(
    new Map([["A", 2]]),
    inventory.decrement,
    inventory.restore
  );
  assert.equal(inventory.stock.get("A"), 1);
  await result.rollback();
  await result.rollback();
  assert.equal(inventory.stock.get("A"), 3);
});


test("exposes a retry when a stock restore fails during reservation rollback", async () => {
  const inventory = makeInventory({ A: 5, B: 5 });
  let restoreAttempts = 0;
  let reservationError;
  try {
    await reserveStock(
      new Map([["A", 2], ["B", 1]]),
      async (id, quantity) => {
        if (id === "B") throw new Error("simulated database failure");
        return inventory.decrement(id, quantity);
      },
      async (id, quantity) => {
        restoreAttempts += 1;
        if (restoreAttempts === 1) throw new Error("temporary restore failure");
        return inventory.restore(id, quantity);
      }
    );
    assert.fail("Expected stock reservation to reject");
  } catch (error) {
    reservationError = error;
  }
  assert.match(reservationError.message, /simulated database failure/);
  assert.match(reservationError.rollbackError.message, /temporary restore failure/);
  assert.equal(typeof reservationError.rollback, "function");
  await reservationError.rollback();
  assert.equal(inventory.stock.get("A"), 5);
  assert.equal(inventory.stock.get("B"), 5);
});

test("restores reservations in reverse order when a later product is unavailable", async () => {
  const inventory = makeInventory({ A: 4, B: 4, C: 0 });
  const restoreOrder = [];
  const result = await reserveStock(
    new Map([["A", 1], ["B", 2], ["C", 1]]),
    inventory.decrement,
    async (id, quantity) => {
      restoreOrder.push(id);
      await inventory.restore(id, quantity);
    }
  );
  assert.equal(result.success, false);
  assert.deepEqual(restoreOrder, ["B", "A"]);
  assert.deepEqual(Object.fromEntries(inventory.stock), { A: 4, B: 4, C: 0 });
});

test("empty reservation set succeeds without calling inventory callbacks", async () => {
  let calls = 0;
  const result = await reserveStock(
    new Map(),
    async () => { calls += 1; return { modifiedCount: 1 }; },
    async () => { calls += 1; }
  );
  assert.equal(result.success, true);
  assert.equal(calls, 0);
  await result.rollback();
  assert.equal(calls, 0);
});
