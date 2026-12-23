import { Award, Medal, Trophy } from 'lucide-react';

const TIER_CONFIG = {
  Bronze: {
    icon: Medal,
    label: 'Bronze',
    style:
      'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  Silver: {
    icon: Award,
    label: 'Silver',
    style:
      'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600',
    iconColor: 'text-slate-500 dark:text-slate-300',
  },
  Gold: {
    icon: Trophy,
    label: 'Gold Pro',
    style:
      'bg-gradient-to-r from-amber-100 to-yellow-100 dark:from-amber-950/80 dark:to-yellow-900/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700',
    iconColor: 'text-amber-500',
  },
  Platinum: {
    icon: Trophy,
    label: 'Platinum',
    style:
      'bg-gradient-to-r from-indigo-100 to-cyan-100 dark:from-indigo-950/80 dark:to-cyan-950/60 text-indigo-900 dark:text-cyan-200 border-indigo-300 dark:border-cyan-700',
    iconColor: 'text-cyan-500',
  },
};

export default function TierBadge({ badge = 'Bronze', compact = false }) {
  const cfg = TIER_CONFIG[badge] || TIER_CONFIG.Bronze;
  const Icon = cfg.icon;

  return (
    <span
      data-testid="tier-badge"
      title={`${cfg.label} Tier Provider`}
      className={`inline-flex items-center gap-1 rounded-full border font-bold ${cfg.style} ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <Icon className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${cfg.iconColor} shrink-0`} />
      <span>{cfg.label}</span>
    </span>
  );
}
