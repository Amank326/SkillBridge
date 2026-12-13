import { Link } from 'react-router-dom';
import { FileQuestion, Home } from 'lucide-react';
import Navbar from '../components/organisms/Navbar';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-4">
            <FileQuestion className="w-7 h-7" />
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
            Error 404
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            Page Not Found
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
            The page you are looking for doesn&apos;t exist or may have been moved.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition"
          >
            <Home className="w-4 h-4" />
            Return Home
          </Link>
        </div>
      </main>
    </div>
  );
}
