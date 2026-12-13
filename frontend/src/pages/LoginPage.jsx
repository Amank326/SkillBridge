import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import toast from 'react-hot-toast';
import Navbar from '../components/organisms/Navbar';
import FormField from '../components/molecules/FormField';
import Button from '../components/atoms/Button';
import { useAuth } from '../context/AuthContext';
import { getDashboardByRole } from '../components/ProtectedRoute';
import { validateLoginForm, isBackendUnavailableError } from '../utils/validators';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setFieldErrors((prev) => ({ ...prev, [e.target.name]: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    const errors = validateLoginForm(formData);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(formData.email, formData.password);
      toast.success(`Welcome back, ${user.name}!`);
      navigate(getDashboardByRole(user.role), { replace: true });
    } catch (err) {
      const msg = isBackendUnavailableError(err)
        ? 'Backend server is unreachable. Please start the server and try again.'
        : err.response?.data?.message || 'Login failed. Check your credentials.';
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (email, pwd = 'password123') => {
    setFormData({ email, password: pwd });
    setFieldErrors({});
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8">
          <div className="text-center mb-6">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-3">
              <LogIn className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Sign in to SkillBridge</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Enter your email and password to continue
            </p>
          </div>

          {serverError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <FormField
                label="Email Address"
                name="email"
                type="email"
                required
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
              />
              {fieldErrors.email && (
                <p className="text-xs text-red-600 dark:text-rose-400 mt-1">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <FormField
                label="Password"
                name="password"
                type="password"
                required
                value={formData.password}
                onChange={handleChange}
                placeholder="Minimum 6 characters"
              />
              {fieldErrors.password && (
                <p className="text-xs text-red-600 dark:text-rose-400 mt-1">{fieldErrors.password}</p>
              )}
            </div>

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? 'Logging in...' : 'Login'}
            </Button>
          </form>

          {/* Seeded Demo Quick Fill */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 text-center mb-2.5">
              Demo Credentials (Seeded)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('aarav@skillbridge.com')}
                className="px-2 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 rounded-xl transition"
              >
                Customer
              </button>
              <button
                type="button"
                onClick={() => fillDemo('ramesh@skillbridge.com')}
                className="px-2 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 rounded-xl transition"
              >
                Provider
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@skillbridge.com', 'adminpassword')}
                className="px-2 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 rounded-xl transition"
              >
                Admin
              </button>
            </div>
          </div>

          <p className="text-center text-sm text-slate-600 dark:text-slate-300 mt-6">
            New to SkillBridge?{' '}
            <Link to="/signup" className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
