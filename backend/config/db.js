const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    // Fail fast with a clear message rather than hanging on an unreachable
    // cluster (e.g. Atlas IP allow-list not including this machine).
    const conn = await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
