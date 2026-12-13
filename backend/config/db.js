const mongoose = require('mongoose');

/**
 * Establishes a MongoDB connection using MONGO_URI from environment variables.
 * If USE_MEMORY_DB=true (or local MongoDB is unreachable in dev/demo mode),
 * starts an in-memory MongoDB instance via mongodb-memory-server.
 */
const connectDB = async ({ exitOnError = true } = {}) => {
  if (mongoose.connection.readyState === 1) {
    return { conn: mongoose.connection, usingMemoryDb: false };
  }

  const uri =
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    'mongodb://127.0.0.1:27017/skillbridge';

  if (!process.env.VERCEL && process.env.USE_MEMORY_DB === 'true') {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const mongod = await MongoMemoryServer.create();
    const memUri = mongod.getUri();
    const conn = await mongoose.connect(memUri);
    console.log(`In-Memory MongoDB connected: ${memUri}`);
    return { conn, usingMemoryDb: true };
  }

  try {
    const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
    console.log(`MongoDB connected: ${conn.connection.host}`);
    return { conn, usingMemoryDb: false };
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    if (exitOnError) {
      process.exit(1);
    }
    throw error;
  }
};

module.exports = connectDB;
