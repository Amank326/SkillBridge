import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sparkles, RefreshCw, Loader2, BellRing, ArrowRight } from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import toast from 'react-hot-toast';
import api from '../../api/axios';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

export default function ServiceCorrelationMatrix() {
  const [matrix, setMatrix] = useState(null);
  const [loading, setLoading] = useState(true);
  const [runningDormant, setRunningDormant] = useState(false);

  const fetchMatrix = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/recommendations/correlation-matrix');
      setMatrix(data);
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMatrix();
  }, [fetchMatrix]);

  const handleRunDormantRecovery = async () => {
    setRunningDormant(true);
    try {
      const { data } = await api.post('/recommendations/dormant-recovery', { dormantDays: 30 });
      toast.success(data.message || '30-day dormant re-engagement sweep finished!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to run dormant user recovery.');
    } finally {
      setRunningDormant(false);
    }
  };

  const chartData = useMemo(() => {
    const drivers = matrix?.topDrivers || [];
    return {
      labels: drivers.map((d) => d.primaryService),
      datasets: [
        {
          label: 'Association Affinity Score',
          data: drivers.map((d) => d.totalCorrelationScore),
          backgroundColor: 'rgba(99, 102, 241, 0.78)',
          borderRadius: 6,
        },
        {
          label: 'Observed Secondary Bookings',
          data: drivers.map((d) => d.empiricalSecondaryBookings),
          backgroundColor: 'rgba(16, 185, 129, 0.85)',
          borderRadius: 6,
        },
      ],
    };
  }, [matrix]);

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { boxWidth: 12, usePointStyle: true } },
      },
      scales: {
        y: { beginAtZero: true },
      },
    }),
    []
  );

  return (
    <section
      data-testid="service-correlation-matrix"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-600" />
            AI Service Correlation Matrix (Secondary Bookings)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Visualizes which primary services drive the most cross-service &amp; quick add-on secondary bookings (Chart.js) plus 30-day Dormant Recovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="run-dormant-recovery-btn"
            onClick={handleRunDormantRecovery}
            disabled={runningDormant}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition"
          >
            <BellRing className="w-3.5 h-3.5" />
            {runningDormant ? 'Scanning Dormant Users...' : 'Run 30-Day Re-engagement'}
          </button>
          <button
            type="button"
            onClick={fetchMatrix}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading && !matrix ? (
        <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          Computing Service Correlation Matrix...
        </div>
      ) : (
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Chart.js Correlation Bar Chart */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Primary Drivers of Secondary Bookings
              </span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400">
                {matrix?.totalObservedSecondaryLinks ?? 0} Observed Links
              </span>
            </div>
            <div data-testid="correlation-chart-canvas" className="h-64 w-full bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200 dark:border-slate-800">
              <Bar data={chartData} options={chartOptions} />
            </div>
          </div>

          {/* Right: Association Rule Matrix Table */}
          <div className="lg:col-span-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Top Association Paths (Primary &rarr; Recommended Secondary)
            </h3>
            <div className="space-y-2.5">
              {(matrix?.topDrivers || []).map((driver) => (
                <div
                  key={driver.primaryService}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {driver.primaryService}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    <div className="flex flex-wrap gap-1.5">
                      {driver.topDrivenServices.map((sec) => (
                        <span
                          key={sec.category}
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800"
                        >
                          {sec.category} ({sec.confidence}%)
                        </span>
                      ))}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    Score: {driver.totalCorrelationScore}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
