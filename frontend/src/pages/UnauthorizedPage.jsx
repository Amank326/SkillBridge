import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import Navbar from '../components/organisms/Navbar';

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Unauthorized Access</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
            You do not have permission to view this page with your current role.
          </p>
          <Link
            to="/"
            className="inline-block mt-6 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition"
          >
            Back to Home
          </Link>
        </div>
      </main>
    </div>
  );
}
