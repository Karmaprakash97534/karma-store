#!/bin/sh
set -eu

echo "Waiting for MongoDB authentication endpoint..."
attempt=0
until mongosh "$MONGO_ADMIN_URI" --quiet --eval 'db.adminCommand({ ping: 1 }).ok' >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then
    echo "MongoDB did not become available in time." >&2
    exit 1
  fi
  sleep 2
done

echo "Initializing the single-node replica set..."
mongosh "$MONGO_ADMIN_URI" --quiet --eval '
  try {
    rs.status();
    print("Replica set already initialized.");
  } catch (error) {
    const result = rs.initiate({
      _id: "rs0",
      members: [{ _id: 0, host: "mongo:27017" }]
    });
    printjson(result);
  }
'

attempt=0
until mongosh "$MONGO_ADMIN_URI" --quiet --eval 'db.hello().isWritablePrimary ? quit(0) : quit(1)' >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then
    echo "MongoDB replica set did not elect a primary." >&2
    exit 1
  fi
  sleep 2
done

echo "Creating least-privilege application database users..."
mongosh "$MONGO_ADMIN_URI" --quiet <<'MONGO_SCRIPT'
const databases = [
  { name: "karvio_legacy", user: process.env.MONGO_LEGACY_USER, password: process.env.MONGO_LEGACY_PASSWORD },
  { name: "karvio_identity", user: process.env.MONGO_IDENTITY_USER, password: process.env.MONGO_IDENTITY_PASSWORD },
  { name: "karvio_orders", user: process.env.MONGO_ORDER_USER, password: process.env.MONGO_ORDER_PASSWORD },
  { name: "karvio_catalogue", user: process.env.MONGO_PRODUCT_USER, password: process.env.MONGO_PRODUCT_PASSWORD }
];

for (const entry of databases) {
  if (!entry.user || !entry.password) {
    throw new Error("A database application username or password is missing.");
  }
  const target = db.getSiblingDB(entry.name);
  if (!target.getUser(entry.user)) {
    target.createUser({
      user: entry.user,
      pwd: entry.password,
      roles: [{ role: "readWrite", db: entry.name }]
    });
  }
}
print("KARVIO database users are ready.");
MONGO_SCRIPT
