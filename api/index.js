const connectDB = require('../backend/config/db');
const { app } = require('../backend/server');

let dbPromise = null;

module.exports = async (req, res) => {
  if (!dbPromise) {
    dbPromise = connectDB();
  }
  await dbPromise;
  return app(req, res);
};
