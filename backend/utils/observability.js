const os = require('os');
const mongoose = require('mongoose');
const client = require('prom-client');
const Sentry = require('@sentry/node');
const { trace, SpanStatusCode } = require('@opentelemetry/api');

// Dedicated Prometheus Registry (prevents duplicate registration across test hot-reloads)
const register = new client.Registry();
register.setDefaultLabels({ service: 'skillbridge-backend' });
client.collectDefaultMetrics({ register, prefix: 'skillbridge_' });

const httpRequestDurationSeconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

const activeDbConnections = new client.Gauge({
  name: 'active_db_connections',
  help: 'Active MongoDB connection pool count / state',
  registers: [register],
});

const totalBookingsCreatedCounter = new client.Counter({
  name: 'total_bookings_created_counter',
  help: 'Total bookings created across SkillBridge channels',
  labelNames: ['category', 'channel'],
  registers: [register],
});

const socketConnectedClients = new client.Gauge({
  name: 'socket_connected_clients',
  help: 'Number of currently connected Socket.io clients',
  registers: [register],
});

const tracer = trace.getTracer('skillbridge-backend', '1.0.0');

// Rolling in-memory telemetry buffers for Admin System Health UI
const latencySamples = []; // { durationMs, timestamp }
const errorTimestamps = []; // ms epochs
const recentSpans = []; // latest OTel-style traces
let totalRequestsCount = 0;
let totalErrorsCount = 0;
let bookingsCreatedInProcess = 0;
let currentSocketClients = 0;
let sentryInitialized = false;

let lastCpuUsage = process.cpuUsage();
let lastCpuAt = Date.now();

const sampleCpuPercent = () => {
  const now = Date.now();
  const elapsedMs = Math.max(100, now - lastCpuAt);
  const diff = process.cpuUsage(lastCpuUsage);
  lastCpuUsage = process.cpuUsage();
  lastCpuAt = now;

  const cpuTimeMs = (diff.user + diff.system) / 1000;
  const cores = Math.max(1, os.cpus()?.length || 1);
  const processPct = (cpuTimeMs / (elapsedMs * cores)) * 100;
  const loadPct = ((os.loadavg()?.[0] || 0) / cores) * 100;
  const chosen = Math.max(processPct, loadPct, 0.8);
  return Number(Math.min(100, chosen).toFixed(1));
};

const getMongoPoolCount = () => {
  if (mongoose.connection.readyState !== 1) {
    activeDbConnections.set(0);
    return 0;
  }
  try {
    const servers = mongoose.connection.client?.topology?.s?.servers;
    if (servers && typeof servers.values === 'function') {
      let count = 0;
      for (const srv of servers.values()) {
        count += Number(srv?.s?.pool?.totalConnectionCount || 1);
      }
      const resolved = Math.max(1, count);
      activeDbConnections.set(resolved);
      return resolved;
    }
  } catch {
    // Fallback cleanly across driver / memory server builds
  }
  activeDbConnections.set(1);
  return 1;
};

const initBackendSentry = () => {
  if (sentryInitialized) return true;
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;

  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.25),
    integrations: [Sentry.httpIntegration(), Sentry.mongooseIntegration()],
  });
  sentryInitialized = true;
  return true;
};

const attachSentryErrorHandler = (app) => {
  if (sentryInitialized && typeof Sentry.setupExpressErrorHandler === 'function') {
    Sentry.setupExpressErrorHandler(app);
  }
};

const captureBackendException = (err, context = {}) => {
  const now = Date.now();
  errorTimestamps.push(now);
  totalErrorsCount += 1;
  while (errorTimestamps.length > 0 && now - errorTimestamps[0] > 60000) {
    errorTimestamps.shift();
  }
  if (sentryInitialized) {
    Sentry.captureException(err, { extra: context });
  }
};

const recordBookingCreated = (category = 'General', channel = 'standard') => {
  bookingsCreatedInProcess += 1;
  totalBookingsCreatedCounter.inc({
    category: String(category || 'General'),
    channel: String(channel || 'standard'),
  });
};

const setSocketClientCount = (count) => {
  currentSocketClients = Math.max(0, Number(count || 0));
  socketConnectedClients.set(currentSocketClients);
};

const buildTraceId = () =>
  Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

const telemetryMiddleware = (req, res, next) => {
  if (req.path === '/metrics' || req.path === '/api/metrics') {
    return next();
  }

  const startNs = process.hrtime.bigint();
  const activeSpan = tracer.startSpan(`HTTP ${req.method} ${req.path}`);
  const traceId =
    activeSpan?.spanContext?.().traceId &&
    activeSpan.spanContext().traceId !== '00000000000000000000000000000000'
      ? activeSpan.spanContext().traceId
      : buildTraceId();

  req.traceId = traceId;
  res.setHeader('X-Trace-Id', traceId);

  res.on('finish', () => {
    const durationNs = process.hrtime.bigint() - startNs;
    const durationSec = Number(durationNs) / 1e9;
    const durationMs = Number((durationSec * 1000).toFixed(2));
    const routeLabel = req.route?.path
      ? `${req.baseUrl || ''}${req.route.path}`
      : req.path || req.originalUrl?.split('?')[0] || 'unknown';
    const statusCode = String(res.statusCode || 200);

    httpRequestDurationSeconds.observe(
      { method: req.method, route: routeLabel, status_code: statusCode },
      durationSec
    );

    totalRequestsCount += 1;
    const now = Date.now();
    latencySamples.push({ durationMs, timestamp: now });
    if (latencySamples.length > 200) {
      latencySamples.shift();
    }

    if (res.statusCode >= 500) {
      errorTimestamps.push(now);
      totalErrorsCount += 1;
      while (errorTimestamps.length > 0 && now - errorTimestamps[0] > 60000) {
        errorTimestamps.shift();
      }
      activeSpan.setStatus({ code: SpanStatusCode.ERROR });
    } else {
      activeSpan.setStatus({ code: SpanStatusCode.OK });
    }
    activeSpan.end();

    recentSpans.unshift({
      traceId,
      method: req.method,
      route: routeLabel,
      statusCode: res.statusCode,
      durationMs,
      timestamp: new Date().toISOString(),
    });
    if (recentSpans.length > 8) {
      recentSpans.pop();
    }
  });

  return next();
};

const livenessHandler = (req, res) => {
  const mem = process.memoryUsage();
  return res.status(200).json({
    status: 'alive',
    uptimeSeconds: Math.round(process.uptime()),
    pid: process.pid,
    memoryRssMb: Math.round(mem.rss / 1024 / 1024),
    heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
    traceEngine: 'OpenTelemetry',
    timestamp: new Date().toISOString(),
  });
};

const readinessHandler = async (req, res) => {
  const dbState = mongoose.connection.readyState;
  if (dbState !== 1) {
    activeDbConnections.set(0);
    return res.status(503).json({
      status: 'not_ready',
      mongoConnected: false,
      dbState,
      activeDbConnections: 0,
      timestamp: new Date().toISOString(),
    });
  }

  try {
    await mongoose.connection.db.admin().ping();
    const poolCount = getMongoPoolCount();
    return res.status(200).json({
      status: 'ready',
      mongoConnected: true,
      dbState,
      activeDbConnections: poolCount,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(503).json({
      status: 'not_ready',
      mongoConnected: false,
      dbState,
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
};

const prometheusMetricsHandler = async (req, res) => {
  getMongoPoolCount();
  res.setHeader('Content-Type', register.contentType);
  return res.status(200).send(await register.metrics());
};

const getTelemetrySnapshot = async ({ totalBookingsInDb = 0 } = {}) => {
  const now = Date.now();
  while (errorTimestamps.length > 0 && now - errorTimestamps[0] > 60000) {
    errorTimestamps.shift();
  }

  const durations = latencySamples.map((s) => s.durationMs).sort((a, b) => a - b);
  const avgLatencyMs = durations.length
    ? Number((durations.reduce((sum, v) => sum + v, 0) / durations.length).toFixed(1))
    : 0;
  const p95Index = durations.length ? Math.min(durations.length - 1, Math.floor(durations.length * 0.95)) : 0;
  const p95LatencyMs = durations.length ? Number(durations[p95Index].toFixed(1)) : 0;

  const mem = process.memoryUsage();
  const rssMb = Math.round(mem.rss / 1024 / 1024);
  const heapUsedMb = Math.round(mem.heapUsed / 1024 / 1024);
  const heapTotalMb = Math.round(mem.heapTotal / 1024 / 1024);
  const totalSysMemMb = Math.round(os.totalmem() / 1024 / 1024);
  const freeSysMemMb = Math.round(os.freemem() / 1024 / 1024);

  const poolCount = getMongoPoolCount();
  const mongoStateMap = {
    0: 'Disconnected',
    1: 'Connected',
    2: 'Connecting',
    3: 'Disconnecting',
  };

  const prometheusSample = await register.metrics();

  return {
    generatedAt: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    latency: {
      avgMs: avgLatencyMs,
      p95Ms: p95LatencyMs,
      sampleCount: durations.length,
      totalRequests: totalRequestsCount,
    },
    errors: {
      errorsPerMinute: errorTimestamps.length,
      totalErrors: totalErrorsCount,
      errorRatePercent:
        totalRequestsCount > 0
          ? Number(((totalErrorsCount / totalRequestsCount) * 100).toFixed(2))
          : 0,
    },
    resources: {
      cpuUsagePercent: sampleCpuPercent(),
      cpuCores: os.cpus()?.length || 1,
      rssMb,
      heapUsedMb,
      heapTotalMb,
      systemTotalMb: totalSysMemMb,
      systemUsedMb: Math.max(0, totalSysMemMb - freeSysMemMb),
    },
    database: {
      status: mongoStateMap[mongoose.connection.readyState] || 'Unknown',
      readyState: mongoose.connection.readyState,
      activeConnections: poolCount,
      host: mongoose.connection.host || 'mongodb-cluster',
    },
    realtimeAndBusiness: {
      socketConnectedClients: currentSocketClients,
      bookingsCreatedCounter: Math.max(bookingsCreatedInProcess, Number(totalBookingsInDb || 0)),
      bookingsCreatedSession: bookingsCreatedInProcess,
    },
    integrations: {
      sentryConfigured: sentryInitialized,
      openTelemetryActive: true,
      prometheusEndpoint: '/api/metrics',
      healthProbes: ['/healthz', '/readyz', '/api/healthz', '/api/readyz'],
      grafanaEmbedUrl: process.env.GRAFANA_EMBED_URL || '',
    },
    recentSpans: recentSpans.slice(0, 6),
    prometheusSnippet: prometheusSample.split('\n').slice(0, 32).join('\n'),
  };
};

module.exports = {
  register,
  httpRequestDurationSeconds,
  activeDbConnections,
  totalBookingsCreatedCounter,
  socketConnectedClients,
  initBackendSentry,
  attachSentryErrorHandler,
  captureBackendException,
  recordBookingCreated,
  setSocketClientCount,
  telemetryMiddleware,
  livenessHandler,
  readinessHandler,
  prometheusMetricsHandler,
  getTelemetrySnapshot,
};
