import { useEffect, useState } from 'react';
import { Flame, Loader2, PackageCheck, TrendingUp } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../../api/axios';

export default function SparePartsForecastWidget() {
  const [forecastData, setForecastData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadForecast = async () => {
      try {
        const { data } = await api.get('/ai/spare-parts-forecast');
        setForecastData(data);
      } catch {
        // Non-fatal fallback
      } finally {
        setLoading(false);
      }
    };
    loadForecast();
  }, []);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
        Loading AI spare parts demand forecast...
      </div>
    );
  }

  if (!forecastData) return null;

  const topForecast = forecastData.forecasts?.[0];

  return (
    <section
      data-testid="provider-spare-parts-widget"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
            <PackageCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              AI Spare Parts &amp; Area Demand Forecast ({forecastData.areaName})
            </h2>
            {topForecast && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mt-0.5 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span>{topForecast.headline}</span>
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Recommended Parts Stock-Up List */}
        <div className="lg:col-span-6 space-y-3">
          {(forecastData.forecasts || []).map((item) => (
            <div
              key={item.key}
              className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${
                item.urgency === 'High'
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50'
              }`}
            >
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {item.sparePart}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                  {item.headline}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-xs font-extrabold px-2.5 py-1 rounded-full shrink-0 ${
                  item.urgency === 'High'
                    ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                }`}
              >
                <TrendingUp className="w-3 h-3" />+{item.expectedRisePercent}%
              </span>
            </div>
          ))}
        </div>

        {/* Right: Recharts Weekly Area Demand Trajectory */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">
            Weekly Regional Service Demand Projection
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
            Combined customer lifecycle predictions &amp; local search signals
          </p>
          <div className="w-full h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={forecastData.demandTrend || []} margin={{ top: 5, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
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
                <Line type="monotone" dataKey="AC" name="AC Gas Refill" stroke="#6366f1" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="RO" name="RO Filter" stroke="#ef4444" strokeWidth={2} dot={{ r: 2.5 }} />
                <Line type="monotone" dataKey="Plumbing" name="Plumbing" stroke="#0ea5e9" strokeWidth={2} dot={{ r: 2.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}
