const { app } = require('./server');

/**
 * Vercel Express Framework Entrypoint
 * Exports the Express `app` instance directly for @vercel/express.
 */
module.exports = app;
