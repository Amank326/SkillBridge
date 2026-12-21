import { WifiOff } from 'lucide-react';
import { usePwa } from '../../context/PwaContext';

export default function OfflineBanner() {
  const { isOnline } = usePwa();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="bg-amber-500 dark:bg-amber-600 text-slate-950 px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 sticky top-0 z-50 shadow-sm"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        You are currently offline — viewing cached SkillBridge pages. Reconnect to send new requests.
      </span>
    </div>
  );
}
