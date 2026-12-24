import { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Flame,
  ArrowRight,
  Star,
  Gift,
  MapPin,
  Loader2,
  Database,
} from 'lucide-react';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';

export default function SmartSuggestionsSection({
  onSelectCategory,
  onSelectProvider,
  refreshTrigger = 0,
}) {
  const { user } = useAuth();
  const [feed, setFeed] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadRecommendations = useCallback(async () => {
    try {
      const { data } = await api.get('/recommendations/for-you', {
        params: { address: user?.addressText || '' },
      });
      setFeed(data);
    } catch {
      // keep existing state cleanly
    } finally {
      setLoading(false);
    }
  }, [user?.addressText]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations, refreshTrigger]);

  const handleAction = (item) => {
    if (item.matchedProvider && onSelectProvider) {
      onSelectProvider({
        _id: item.matchedProvider._id,
        name: item.matchedProvider.name,
        category: item.matchedProvider.serviceCategory || item.category,
        price: item.matchedProvider.price || 499,
        averageRating: item.matchedProvider.averageRating || 0,
      });
      return;
    }
    if (onSelectCategory) {
      onSelectCategory(item.category);
    }
  };

  return (
    <section
      data-testid="smart-suggestions-section"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
              <span>Smart Suggestions — Recommended for You</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                AI Affinity Rules
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {feed?.hasPriorHistory
                ? `Based on your last booking (${feed.basedOnCategory}), you might need these related services next:`
                : `Popular cross-service bundles starting with ${feed?.basedOnCategory || 'Electrician'}:`}
            </p>
          </div>
        </div>

        {/* Redis 24h Area Trending Pill */}
        {feed?.trendingInArea && (
          <div
            data-testid="redis-area-trending"
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-semibold shrink-0"
          >
            <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>
              Trending in <strong className="font-bold">{feed.trendingInArea.areaKey}</strong> (24h):{' '}
              <strong>{feed.trendingInArea.items?.[0]?.category || 'Electrician'}</strong>
            </span>
            <Database className="w-3 h-3 opacity-70" title={feed.trendingInArea.backend} />
          </div>
        )}
      </div>

      {/* Dormant User 15% Re-engagement Offer Banner */}
      {feed?.reengagementPromo?.active && (
        <div
          data-testid="reengagement-promo-banner"
          className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <Gift className="w-5 h-5 shrink-0" />
            <span>
              <strong>We missed you!</strong> Enjoy <strong>15% discount</strong> on your next{' '}
              <strong>{feed.reengagementPromo.targetCategory}</strong> booking (auto-applied at checkout).
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectCategory?.(feed.reengagementPromo.targetCategory)}
            className="px-3.5 py-1.5 rounded-xl bg-white text-emerald-700 text-xs font-bold hover:bg-emerald-50 transition shrink-0"
          >
            Book {feed.reengagementPromo.targetCategory} (-15%)
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-slate-400 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" />
          Personalizing recommendations from booking history &amp; Redis 24h trends...
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-2 snap-x">
          {(feed?.suggestions || []).map((item) => (
            <div
              key={item.category}
              data-testid="smart-suggestion-card"
              className="min-w-[260px] max-w-[290px] shrink-0 snap-start rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between gap-3 hover:border-indigo-300 dark:hover:border-indigo-700 transition"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                    {item.category}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    {item.confidencePercent}% Match
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.reason}
                </p>
                {item.matchedProvider && (
                  <div className="pt-1 flex items-center justify-between text-xs border-t border-slate-200/70 dark:border-slate-800">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {item.matchedProvider.name}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-amber-600 shrink-0">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {item.matchedProvider.averageRating?.toFixed(1) || '5.0'} • ₹{item.matchedProvider.price}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleAction(item)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition"
              >
                <span>{item.matchedProvider ? 'Quick Book Match' : `Explore ${item.category}`}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}

          {/* 24h Local Area Trending Summary Card inside Horizontal Scroll */}
          <div className="min-w-[240px] max-w-[260px] shrink-0 snap-start rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/30 p-4 flex flex-col justify-between gap-2">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                <MapPin className="w-3.5 h-3.5" />
                Top in {feed?.trendingInArea?.areaKey || 'Your Area'} (24h)
              </div>
              <div className="space-y-1.5">
                {(feed?.trendingInArea?.items || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Fresh local trends populate as bookings arrive.</p>
                ) : (
                  feed.trendingInArea.items.map((trend, idx) => (
                    <button
                      key={trend.category}
                      type="button"
                      onClick={() => onSelectCategory?.(trend.category)}
                      className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-800/60 hover:border-indigo-400 transition"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        #{idx + 1} {trend.category}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        {trend.count} booked
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
