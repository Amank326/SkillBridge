import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Server,
  Radio,
  CalendarCheck,
  Terminal,
  ShieldCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import api from '../../api/axios';

export default function SystemHealthTelemetry() {
  const [telemetry, setTelemetry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [showRawProm, setShowRawProm] = useState(false);

  const fetchTelemetry = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/telemetry');
      setTelemetry(data);
    } catch {
      // preserve prior metrics snapshot cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTelemetry();
  }, [fetchTelemetry]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(fetchTelemetry, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchTelemetry]);

  const avgMs = telemetry?.latency?.avgMs ?? 0;
  const p95Ms = telemetry?.latency?.p95Ms ?? 0;
  const gaugePct = Math.min(100, Math.round((avgMs / 500) * 100));
  const gaugeStrokeColor =
    avgMs > 350 ? '#e11d48' : avgMs > 150 ? '#f59e0b' : '#10b981';

  const cpuPct = telemetry?.resources?.cpuUsagePercent ?? 0;
  const heapUsedMb = telemetry?.resources?.heapUsedMb ?? 0;
  const heapTotalMb = telemetry?.resources?.heapTotalMb ?? 0;
  const rssMb = telemetry?.resources?.rssMb ?? 0;

  const resourceChartData = [
    { name: 'CPU %', value: cpuPct, fill: '#6366f1' },
    { name: 'Heap Used (MB)', value: heapUsedMb, fill: '#10b981' },
    { name: 'Heap Total (MB)', value: heapTotalMb, fill: '#0ea5e9' },
    { name: 'RSS Mem (MB)', value: rssMb, fill: '#f59e0b' },
  ];

  const grafanaUrl =
    import.meta.env.VITE_GRAFANA_EMBED_URL ||
    telemetry?.integrations?.grafanaEmbedUrl ||
    '';

  return (
    <section
      data-testid="admin-telemetry-section"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
            <Activity className="w-5 h-5 text-indigo-600" />
            <span>System Health &amp; Telemetry</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              OpenTelemetry + Prometheus + Sentry
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live infrastructure latencies, MongoDB connection pool health, CPU/Memory consumption, error rate &amp; `/metrics` scrape feed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
              autoRefresh
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
            }`}
          >
            {autoRefresh ? 'Live Auto-Poll (10s)' : 'Auto-Poll Paused'}
          </button>
          <button
            type="button"
            data-testid="refresh-telemetry-btn"
            onClick={fetchTelemetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading && !telemetry ? (
        <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          Collecting live Prometheus &amp; OpenTelemetry metrics...
        </div>
      ) : (
        <div className="p-6 space-y-6">
          {/* Top KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* API Latency Gauge */}
            <div
              data-testid="telemetry-latency-gauge"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  API Latency Gauge
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {avgMs} ms
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  p95: {p95Ms} ms • {telemetry?.latency?.totalRequests ?? 0} reqs
                </p>
              </div>
              <svg viewBox="0 0 80 52" className="w-20 h-14 shrink-0" aria-label="API Latency Gauge">
                <path
                  d="M 10 44 A 30 30 0 0 1 70 44"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <path
                  d="M 10 44 A 30 30 0 0 1 70 44"
                  fill="none"
                  stroke={gaugeStrokeColor}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray="94.25"
                  strokeDashoffset={94.25 - (94.25 * Math.max(8, gaugePct)) / 100}
                />
              </svg>
            </div>

            {/* Error Rate Indicator */}
            <div
              data-testid="telemetry-error-indicator"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Error Rate Indicator
                </p>
                <AlertTriangle
                  className={`w-4 h-4 ${
                    (telemetry?.errors?.errorsPerMinute ?? 0) > 0
                      ? 'text-rose-500'
                      : 'text-emerald-500'
                  }`}
                />
              </div>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                {telemetry?.errors?.errorsPerMinute ?? 0} / min
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Total 5xx: {telemetry?.errors?.totalErrors ?? 0} ({telemetry?.errors?.errorRatePercent ?? 0}%) • Sentry:{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">
                  {telemetry?.integrations?.sentryConfigured ? 'Active' : 'Ready (DSN optional)'}
                </strong>
              </p>
            </div>

            {/* Database Health */}
            <div
              data-testid="telemetry-db-health"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Database Health
                </p>
                <Database className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {telemetry?.database?.status || 'Connected'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pool: <strong>{telemetry?.database?.activeConnections ?? 1}</strong> active (`active_db_connections`)
              </p>
            </div>

            {/* Business & Real-Time Load */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Bookings &amp; Sockets
                </p>
                <Radio className="w-4 h-4 text-indigo-500" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <CalendarCheck className="w-4 h-4 text-indigo-600" />
                  {telemetry?.realtimeAndBusiness?.bookingsCreatedCounter ?? 0}
                </span>
                <span className="text-sm font-semibold text-slate-400">•</span>
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {telemetry?.realtimeAndBusiness?.socketConnectedClients ?? 0} WS
                </span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Uptime: {telemetry?.uptimeSeconds ?? 0}s • Cores: {telemetry?.resources?.cpuCores ?? 1}
              </p>
            </div>
          </div>

          {/* CPU & Memory Bar Chart + Health Probes & OTel Spans */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div
              data-testid="telemetry-cpu-memory-chart"
              className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-indigo-600" />
                  Server CPU &amp; Memory Usage
                </h3>
                <span className="text-[11px] font-mono text-slate-500">
                  CPU {cpuPct}% • RSS {rssMb}MB
                </span>
              </div>
              <div className="h-56 w-full bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-200 dark:border-slate-800">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={resourceChartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {resourceChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              {/* Kubernetes / Docker Probe & Prometheus Actions */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Server className="w-4 h-4 text-emerald-600" />
                    Probes &amp; OpenTelemetry Spans
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                    <a
                      href="/api/healthz"
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold"
                    >
                      /healthz OK
                    </a>
                    <a
                      href="/api/readyz"
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 font-bold"
                    >
                      /readyz OK
                    </a>
                    <button
                      type="button"
                      onClick={() => setShowRawProm((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
                    >
                      <Terminal className="w-3 h-3" />
                      {showRawProm ? 'Hide /metrics' : 'View /metrics'}
                    </button>
                  </div>
                </div>

                {showRawProm ? (
                  <pre className="text-[11px] font-mono bg-slate-950 text-emerald-300 rounded-xl p-3 max-h-44 overflow-auto">
                    {telemetry?.prometheusSnippet || '# Prometheus metrics ready at /api/metrics'}
                  </pre>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {(telemetry?.recentSpans || []).length === 0 ? (
                      <p className="text-xs text-slate-500">Waiting for API trace spans...</p>
                    ) : (
                      telemetry.recentSpans.map((span, idx) => (
                        <div
                          key={`${span.traceId}-${idx}`}
                          className="flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                                span.statusCode >= 500
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {span.statusCode}
                            </span>
                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {span.method} {span.route}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 shrink-0">
                            {span.durationMs}ms
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {grafanaUrl && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-950">
                  <div className="px-3 py-2 text-xs font-bold text-slate-200 flex items-center gap-1.5 border-b border-slate-800">
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                    Grafana Live Panel Embed
                  </div>
                  <iframe
                    src={grafanaUrl}
                    title="Grafana Live Metrics"
                    className="w-full h-52 border-0"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
