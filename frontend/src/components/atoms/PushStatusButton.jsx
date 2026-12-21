import { BellRing, BellOff } from 'lucide-react';
import { usePwa } from '../../context/PwaContext';

export default function PushStatusButton({ compact = false, className = '' }) {
  const {
    pushSupported,
    isPushSubscribed,
    pushBusy,
    enablePushNotifications,
    disablePushNotifications,
  } = usePwa();

  if (!pushSupported) return null;

  const handleClick = () => {
    if (isPushSubscribed) {
      disablePushNotifications();
    } else {
      enablePushNotifications({ silent: false });
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pushBusy}
      data-testid="push-toggle-btn"
      title={
        isPushSubscribed
          ? 'Web Push Alerts Active (Click to pause)'
          : 'Enable Web Push Alerts even when browser is closed'
      }
      className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-xl border transition disabled:opacity-60 ${
        isPushSubscribed
          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
      } ${compact ? 'px-2.5 py-1.5 rounded-lg' : 'px-3 py-2'} ${className}`}
    >
      {isPushSubscribed ? (
        <BellRing className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
      ) : (
        <BellOff className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
      )}
      <span className={compact ? 'hidden sm:inline' : 'hidden lg:inline'}>
        {isPushSubscribed ? 'Push ON' : 'Push Alerts'}
      </span>
    </button>
  );
}
