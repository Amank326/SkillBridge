import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  CalendarClock,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import toast from 'react-hot-toast';
import api from '../../api/axios';

const LINE_COLORS = {
  RO: '#ef4444',
  AC: '#6366f1',
  Plumbing: '#0ea5e9',
  Electrical: '#f59e0b',
};

export default function HomeHealthWidget({ onPreventiveBook }) {
  const [usageMap, setUsageMap] = useState({
    RO: 'Normal',
    AC: 'Normal',
    Plumbing: 'Normal',
    Electrical: 'Normal',
  });
  const [healthData, setHealthData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingReminders, setSendingReminders] = useState(false);

  const loadHealth = useCallback(async (overrides = usageMap) => {
    setLoading(true);
    try {
      const { data } = await api.get('/ai/home-health', { params: overrides });
      setHealthData(data);
    } catch {
      // Non-fatal UI state if offline
    } finally {
      setLoading(false);
    }
  }, [usageMap]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const handleUsageChange = (key, level) => {
    const next = { ...usageMap, [key]: level };
    setUsageMap(next);
  };

  const handleCheckReminders = async () => {
    setSendingReminders(true);
    try {
      const { data } = await api.post('/ai/predictive-reminders');
      toast.success(data.message || 'Checked predictive maintenance reminders!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to check reminders.');
    } finally {
      setSendingReminders(false);
    }
  };

  const appliances = healthData?.appliances || [];
  const combinedTrend = healthData?.combinedTrend || [];

  return (
    <section
      data-testid="home-health-widget"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-rose-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                My Home Health (AI Lifecycle Monitor)
              </h2>
              {healthData?.criticalCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  <AlertTriangle className="w-3 h-3" />
                  {healthData.criticalCount} Critical (&lt;30%)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Linear Regression model predicts Next Service Date from past jobs, part lifespan &amp; usage frequency. Preventive bookings unlock <strong>10% Early Bird</strong> off!
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="check-reminders-btn"
          onClick={handleCheckReminders}
          disabled={sendingReminders}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition shrink-0"
        >
          <BellRing className="w-3.5 h-3.5" />
          {sendingReminders ? 'Checking...' : 'Check Smart Reminders'}
        </button>
      </div>

      {loading && !healthData ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          Running Linear Regression health forecast...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: 4 Appliance Health Meters */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {appliances.map((app) => {
              const isCritical = app.healthPercent < 30;
              const isWarning = app.healthPercent >= 30 && app.healthPercent < 60;
              const barColor = isCritical
                ? 'bg-rose-600'
                : isWarning
                ? 'bg-amber-500'
                : 'bg-emerald-500';
              const badgeStyle = isCritical
                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                : isWarning
                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';

              return (
                <div
                  key={app.key}
                  data-testid={`health-card-${app.key}`}
                  className={`rounded-2xl border p-4 space-y-3 transition ${
                    isCritical
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {app.label}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {app.componentName}
                      </p>
                    </div>
                    <span
                      data-testid={`health-percent-${app.key}`}
                      className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${badgeStyle}`}
                    >
                      {app.healthPercent}%
                    </span>
                  </div>

                  {/* Health Meter Bar */}
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      data-testid={`health-bar-${app.key}`}
                      style={{ width: `${app.healthPercent}%` }}
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                      Next Service: <strong>{app.nextServiceDateFormatted}</strong>
                    </span>
                    <select
                      aria-label={`${app.label} usage frequency`}
                      value={usageMap[app.key] || 'Normal'}
                      onChange={(e) => handleUsageChange(app.key, e.target.value)}
                      className="px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold"
                    >
                      <option value="Low">Low Use</option>
                      <option value="Normal">Normal Use</option>
                      <option value="Heavy">Heavy Use</option>
                    </select>
                  </div>

                  {isCritical ? (
                    <button
                      type="button"
                      data-testid="preventive-action-btn"
                      onClick={() => onPreventiveBook?.(app)}
                      className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Preventive Action Required (10% Off)
                    </button>
                  ) : app.earlyBirdEligible ? (
                    <button
                      type="button"
                      onClick={() => onPreventiveBook?.(app)}
                      className="w-full py-1.5 px-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Early Bird Service (10% Off)
                    </button>
                  ) : (
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <Wrench className="w-3 h-3" />
                      Healthy (~{app.daysRemaining} days left)
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right: Recharts Linear Regression Health Trend Chart */}
          <div
            data-testid="home-health-chart"
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between"
          >
            <div className="mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Health Trend &amp; Regression Forecast
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Projected degradation curve over 6 months (Red line = 30% Critical Threshold)
              </p>
            </div>

            <div className="w-full h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={combinedTrend} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    y={30}
                    stroke="#ef4444"
                    strokeDasharray="4 4"
                    label={{ value: '30% Alert', fill: '#ef4444', fontSize: 10, position: 'insideBottomRight' }}
                  />
                  <Line type="monotone" dataKey="RO" name="RO Filter" stroke={LINE_COLORS.RO} strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="AC" name="AC" stroke={LINE_COLORS.AC} strokeWidth={2} dot={{ r: 2.5 }} />
                  <Line type="monotone" dataKey="Plumbing" name="Plumbing" stroke={LINE_COLORS.Plumbing} strokeWidth={2} dot={{ r: 2.5 }} />
                  <Line type="monotone" dataKey="Electrical" name="Electrical" stroke={LINE_COLORS.Electrical} strokeWidth={2} dot={{ r: 2.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
