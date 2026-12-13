const connectDB = require('./config/db');
const { app } = require('./server');

let dbPromise = null;

/**
 * Vercel Serverless Express Entrypoint
 * Connects lazily to MongoDB using MONGO_URI and delegates HTTP requests to Express `app`.
 */
module.exports = async (req, res) => {
  try {
    if (!dbPromise) {
      dbPromise = connectDB({ exitOnError: false });
    }
    await dbPromise;
    return app(req, res);
  } catch (error) {
    dbPromise = null;
    return res.status(500).json({
      message: error.message || 'Database connection error',
    });
  }
};
