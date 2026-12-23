import { motion } from 'framer-motion';
import { Gift, Sparkles, Trophy } from 'lucide-react';
import TierBadge from '../atoms/TierBadge';

function getProviderTierMetrics(xp = 0) {
  const numericXp = Math.max(0, Number(xp) || 0);
  if (numericXp >= 2001) {
    return {
      currentTier: 'Gold',
      nextTier: null,
      floor: 2001,
      ceil: 2001,
      remaining: 0,
      percent: 100,
    };
  }
  if (numericXp >= 501) {
    const percent = Math.min(100, Math.round(((numericXp - 501) / (2001 - 501)) * 100));
    return {
      currentTier: 'Silver',
      nextTier: 'Gold (Pro)',
      floor: 501,
      ceil: 2001,
      remaining: 2001 - numericXp,
      percent,
    };
  }
  const percent = Math.min(100, Math.round((numericXp / 501) * 100));
  return {
    currentTier: 'Bronze',
    nextTier: 'Silver',
    floor: 0,
    ceil: 501,
    remaining: 501 - numericXp,
    percent,
  };
}

function getCustomerPointsMetrics(points = 0, xp = 0) {
  const activeXp = Math.max(Number(xp) || 0, Number(points) || 0);
  const nextMilestone = activeXp >= 500 ? 1000 : activeXp >= 200 ? 500 : 200;
  const percent = Math.min(100, Math.round((activeXp / nextMilestone) * 100));
  const tier = activeXp >= 500 ? 'Gold' : activeXp >= 200 ? 'Silver' : 'Bronze';
  return {
    activeXp,
    nextMilestone,
    remaining: Math.max(0, nextMilestone - activeXp),
    percent,
    tier,
  };
}

export default function RewardLevelCard({ user }) {
  if (!user) return null;

  const isProvider = user.role === 'provider';
  const points = Number(user.points ?? 0);
  const xp = Number(user.xp ?? 0);
  const totalSaved = Number(user.totalPointsSavedInr ?? 0);

  const providerTier = getProviderTierMetrics(xp);
  const customerTier = getCustomerPointsMetrics(points, xp);

  const displayBadge = isProvider ? user.badge || providerTier.currentTier : customerTier.tier;
  const progressPercent = isProvider ? providerTier.percent : customerTier.percent;

  return (
    <div
      data-testid="reward-level-card"
      className="bg-gradient-to-r from-indigo-50/90 via-white to-amber-50/80 dark:from-indigo-950/40 dark:via-slate-900 dark:to-amber-950/30 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 p-5 shadow-sm space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            {isProvider ? <Trophy className="w-5 h-5" /> : <Gift className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isProvider ? 'Provider Level & Tier Ranking' : 'SkillPoints Rewards & Level'}
              </h3>
              <TierBadge badge={displayBadge} />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {isProvider
                ? `${xp} XP earned • +50 XP per 5★ review • Silver/Gold pros rank higher in search`
                : `${points} SkillPoints available (10 pts = ₹1 off at checkout • Earn 5 pts per ₹100)`}
            </p>
          </div>
        </div>

        {!isProvider && (
          <div
            data-testid="reward-saved-banner"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-100/80 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs font-bold shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>You saved ₹{totalSaved} using SkillPoints so far!</span>
          </div>
        )}
      </div>

      {/* XP / Level Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <span>
            {isProvider
              ? providerTier.nextTier
                ? `Progress to ${providerTier.nextTier}`
                : 'Maximum Provider Tier Unlocked!'
              : `Loyalty Progress (${customerTier.activeXp} / ${customerTier.nextMilestone} XP)`}
          </span>
          <span className="text-indigo-700 dark:text-indigo-300 font-bold">
            {isProvider
              ? providerTier.nextTier
                ? `${providerTier.remaining} XP needed for ${providerTier.nextTier}`
                : `${xp} XP (Gold Pro)`
              : `${customerTier.remaining} XP to next milestone`}
          </span>
        </div>

        <div className="w-full h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(4, progressPercent)}%` }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className={`h-full rounded-full ${
              displayBadge === 'Gold'
                ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                : displayBadge === 'Silver'
                ? 'bg-gradient-to-r from-slate-500 to-indigo-500'
                : 'bg-gradient-to-r from-indigo-600 to-violet-500'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
