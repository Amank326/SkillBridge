import { useCallback, useEffect, useState } from 'react';
import { Bot, TrendingUp, CalendarClock, Handshake, CheckCircle2, RefreshCw, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';

export default function ProviderCopilotWidget({ onPriceUpdated }) {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [allowAutoNegotiation, setAllowAutoNegotiation] = useState(true);
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(15);

  const loadCopilot = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/agent/provider-copilot');
      setInsights(data);
      setAllowAutoNegotiation(data.agentPolicy?.allowAutoNegotiation !== false);
      setMaxDiscountPercent(Number(data.agentPolicy?.maxDiscountPercent ?? 15));
    } catch {
      // Ignore quietly if provider has not set up a service yet
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCopilot();
  }, [loadCopilot]);

  const handleApply = async (applySuggestedPrice = false) => {
    setApplying(true);
    try {
      const { data } = await api.post('/agent/provider-copilot/apply', {
        applySuggestedPrice,
        suggestedPrice: insights?.suggestedPrice,
        allowAutoNegotiation,
        maxDiscountPercent: Number(maxDiscountPercent),
      });
      if (data.copilot) setInsights(data.copilot);
      toast.success(data.message || 'Provider AI Copilot policy updated!');
      if (applySuggestedPrice && onPriceUpdated) {
        onPriceUpdated();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to apply Copilot suggestion.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <section
      data-testid="provider-ai-agent"
      className="bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white rounded-2xl border border-indigo-700/50 p-5 shadow-md space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold flex flex-wrap items-center gap-2">
              <span>Provider-Side AI Agent Copilot</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                Multi-Agent Schedule &amp; Pricing
              </span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Collaborates with Customer Autopilot Agents on Early Bird / Group negotiations and suggests dynamic rate updates based on local demand.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadCopilot}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold shrink-0 self-start sm:self-center"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Sync Agent
        </button>
      </div>

      {loading && !insights ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin" />
          Analyzing schedule load &amp; market demand...
        </div>
      ) : insights ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Schedule & Demand Suggestion */}
          <div className="lg:col-span-7 rounded-2xl bg-slate-950/70 border border-white/10 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-indigo-300">
                  <TrendingUp className="w-4 h-4" />
                  {insights.pricingAction} ({insights.primaryCategory})
                </span>
                <span className="inline-flex items-center gap-1 text-slate-300">
                  <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
                  {insights.scheduleSummary?.tomorrowOpenSlots ?? 0} open slots tomorrow
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{insights.pricingRationale}</p>
              <div className="flex flex-wrap gap-3 text-xs pt-1">
                <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
                  Listed: <strong>₹{insights.currentPrice}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-200">
                  AI Suggested: <strong>₹{insights.suggestedPrice}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
                  7d Market Searches: <strong>{insights.scheduleSummary?.recentMarketSearches ?? 0}</strong>
                </span>
              </div>
            </div>

            {insights.suggestedPrice !== insights.currentPrice && insights.primaryServiceId && (
              <button
                type="button"
                data-testid="apply-copilot-price-btn"
                disabled={applying}
                onClick={() => handleApply(true)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition self-start"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Apply Suggested Rate (₹{insights.suggestedPrice})
              </button>
            )}
          </div>

          {/* Autonomous Negotiation Policy */}
          <div className="lg:col-span-5 rounded-2xl bg-slate-950/70 border border-white/10 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <Handshake className="w-4 h-4" />
                Auto-Negotiation Policy (Customer Agents)
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAutoNegotiation}
                  onChange={(e) => setAllowAutoNegotiation(e.target.checked)}
                  className="mt-0.5 accent-emerald-500 rounded"
                />
                <span>Allow Customer Autopilot Agents to negotiate Early Bird / Group discounts cleanly.</span>
              </label>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Max Autonomous Discount Cap ({maxDiscountPercent}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={5}
                  value={maxDiscountPercent}
                  onChange={(e) => setMaxDiscountPercent(Number(e.target.value))}
                  className="w-full accent-indigo-400"
                />
              </div>
            </div>

            <button
              type="button"
              data-testid="save-copilot-policy-btn"
              disabled={applying}
              onClick={() => handleApply(false)}
              className="w-full px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold transition disabled:opacity-60"
            >
              {applying ? 'Saving Policy...' : 'Save Negotiation Policy'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
