import { ServerCrash, RefreshCw } from 'lucide-react';

export default function ServerDownFallback({ onRetry }) {
  return (
    <div className="bg-white rounded-2xl border border-red-200 p-8 text-center shadow-sm">
      <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
        <ServerCrash className="w-6 h-6" />
      </div>
      <h3 className="text-lg font-bold text-slate-900">
        Unable to Connect to Server
      </h3>
      <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
        The SkillBridge backend API appears offline or unreachable. Please ensure the
        backend server is running and try again.
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition"
        >
          <RefreshCw className="w-4 h-4" />
          Retry Connection
        </button>
      )}
    </div>
  );
}
