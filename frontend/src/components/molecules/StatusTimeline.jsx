import { CheckCircle2, Clock } from 'lucide-react';

export default function StatusTimeline({ history = [] }) {
  if (!Array.isArray(history) || history.length === 0) return null;

  return (
    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
        Status Timeline
      </p>
      <div className="space-y-2">
        {history.map((entry, idx) => (
          <div key={`${entry.status}-${idx}`} className="flex items-start gap-2.5 text-xs">
            <div className="mt-0.5 text-indigo-600 dark:text-indigo-400 shrink-0">
              {idx === history.length - 1 ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <span className="font-semibold text-slate-800 dark:text-slate-200">{entry.status}</span>
              {entry.note && (
                <span className="text-slate-600 dark:text-slate-400"> — {entry.note}</span>
              )}
              {entry.timestamp && (
                <span className="block text-[10px] text-slate-400">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
