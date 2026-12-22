import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function TrustScoreBadge({ score = 80, compact = false }) {
  const { t } = useTranslation();
  const numericScore = Math.max(0, Math.min(100, Math.round(Number(score ?? 80))));

  const toneClass =
    numericScore >= 80
      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
      : numericScore >= 60
      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
      : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70';

  const Icon = numericScore >= 60 ? ShieldCheck : ShieldAlert;

  return (
    <span
      data-testid="trust-score-badge"
      title={`AI Fraud Guard Trust Score: ${numericScore}/100`}
      className={`inline-flex items-center gap-1 rounded-full border font-semibold ${toneClass} ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <Icon className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>{t('trustLabel', { defaultValue: 'Trust' })}: {numericScore}/100</span>
    </span>
  );
}
