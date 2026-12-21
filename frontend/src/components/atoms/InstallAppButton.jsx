import { Download, CheckCircle2 } from 'lucide-react';
import { usePwa } from '../../context/PwaContext';

export default function InstallAppButton({ compact = false, className = '' }) {
  const { isInstalled, canInstall, triggerInstall } = usePwa();

  if (isInstalled) {
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 ${className}`}
        title="SkillBridge App Installed"
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Installed</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={triggerInstall}
      data-testid="install-app-btn"
      title={canInstall ? 'Install SkillBridge App on your device' : 'Install SkillBridge as PWA'}
      className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-xl border transition focus:outline-none focus:ring-2 focus:ring-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 ${
        compact ? 'px-2.5 py-1.5 rounded-lg' : 'px-3 py-2'
      } ${className}`}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
    </button>
  );
}
