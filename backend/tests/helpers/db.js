const crypto = require('crypto');
const os = require('os');
const mongoose = require('mongoose');

// MongoDB driver 7 loads `os` via dynamic import(), which Jest's CommonJS
// sandbox rejects; without this the handshake metadata is empty and the
// server refuses the connection. Plain Node (production) is unaffected.
const driverOptions = { runtimeAdapters: { os } };

// By default each test file gets a throwaway in-memory MongoDB.
// Set MONGODB_TEST_URI (e.g. mongodb://127.0.0.1:27017) to use an existing
// server instead (useful where policy blocks the downloaded mongod binary);
// each test file then gets its own randomly named database, dropped afterwards.
let server;

async function connect() {
  if (process.env.MONGODB_TEST_URI) {
    await mongoose.connect(process.env.MONGODB_TEST_URI, {
      ...driverOptions,
      dbName: `cartify_test_${crypto.randomBytes(4).toString('hex')}`,
    });
  } else {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    server = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
    await mongoose.connect(server.getUri(), driverOptions);
  }
  // Unique indexes (e.g. User.email) must exist before duplicate tests run.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

async function clear() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

async function close() {
  if (process.env.MONGODB_TEST_URI) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (server) await server.stop();
}

module.exports = { connect, clear, close };
