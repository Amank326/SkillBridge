import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogIn, Fingerprint, ShieldCheck, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import Navbar from '../components/organisms/Navbar';
import FormField from '../components/molecules/FormField';
import Button from '../components/atoms/Button';
import { useAuth } from '../context/AuthContext';
import { getDashboardByRole } from '../components/ProtectedRoute';
import { validateLoginForm, isBackendUnavailableError } from '../utils/validators';

export default function LoginPage() {
  const { login, completeTwoFactorLogin, loginWithPasskey } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [twoFactorState, setTwoFactorState] = useState(null);
  const [totpCode, setTotpCode] = useState('');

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
      const result = await login(formData.email, formData.password);
      if (result?.requiresTwoFactor) {
        setTwoFactorState({ tempToken: result.tempToken, message: result.message });
        toast('Admin 2FA required — enter your 6-digit Authenticator code.');
        return;
      }
      toast.success(`Welcome back, ${result.name}!`);
      navigate(getDashboardByRole(result.role), { replace: true });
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

  const handlePasskeyLogin = async () => {
    setServerError('');
    setPasskeyLoading(true);
    try {
      const user = await loginWithPasskey(formData.email);
      toast.success(`Verified via Biometrics! Welcome, ${user.name}!`);
      navigate(getDashboardByRole(user.role), { replace: true });
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Passkey prompt cancelled or not registered. Use Email & Password fallback below.';
      setServerError(msg);
      toast.error(msg);
    } finally {
      setPasskeyLoading(false);
    }
  };

  const handleVerifyTwoFactor = async (e) => {
    e.preventDefault();
    if (!twoFactorState?.tempToken) return;
    setServerError('');
    setSubmitting(true);
    try {
      const user = await completeTwoFactorLogin(twoFactorState.tempToken, totpCode.trim());
      toast.success(`2FA verified! Welcome back, ${user.name}!`);
      navigate(getDashboardByRole(user.role), { replace: true });
    } catch (err) {
      const msg = err.response?.data?.message || 'Invalid 6-digit Authenticator code.';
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

          {twoFactorState ? (
            <form data-testid="admin-2fa-step" onSubmit={handleVerifyTwoFactor} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>{twoFactorState.message}</span>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  6-Digit Authenticator Code
                </label>
                <input
                  type="text"
                  maxLength={6}
                  required
                  data-testid="login-2fa-code-input"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000000"
                  className="w-full px-3.5 py-2.5 text-center font-mono text-lg tracking-widest rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTwoFactorState(null);
                    setTotpCode('');
                  }}
                  className="px-4 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  Back
                </button>
                <Button type="submit" disabled={submitting} className="flex-1">
                  {submitting ? 'Verifying 2FA...' : 'Verify & Sign In'}
                </Button>
              </div>
            </form>
          ) : (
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

            <div className="relative py-1 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Or Passwordless
              </span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <button
              type="button"
              data-testid="passkey-login-btn"
              onClick={handlePasskeyLogin}
              disabled={passkeyLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-sm font-bold transition disabled:opacity-60"
            >
              <Fingerprint className="w-4 h-4" />
              <span>{passkeyLoading ? 'Scanning Biometrics...' : 'Login with Passkey'}</span>
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            </button>
          </form>
          )}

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
