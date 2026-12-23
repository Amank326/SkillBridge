import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, Crosshair, Fingerprint, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import Navbar from '../components/organisms/Navbar';
import FormField from '../components/molecules/FormField';
import Button from '../components/atoms/Button';
import { useAuth } from '../context/AuthContext';
import { getDashboardByRole } from '../components/ProtectedRoute';
import { validateSignupForm, isBackendUnavailableError } from '../utils/validators';

export default function SignupPage() {
  const { signup, registerPasskey } = useAuth();
  const navigate = useNavigate();

  const [createdUser, setCreatedUser] = useState(null);
  const [enrollingPasskey, setEnrollingPasskey] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'customer',
    addressText: '',
    lat: 21.22636,
    lng: 81.3414,
  });
  const [detecting, setDetecting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setFieldErrors((prev) => ({ ...prev, [e.target.name]: '' }));
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }

    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setFormData((prev) => ({
          ...prev,
          lat: Number(latitude.toFixed(5)),
          lng: Number(longitude.toFixed(5)),
          addressText:
            prev.addressText || `Lat ${latitude.toFixed(3)}, Lng ${longitude.toFixed(3)}`,
        }));
        setDetecting(false);
        toast.success('GPS location detected!');
      },
      () => {
        setDetecting(false);
        toast.error('Unable to read GPS location. Using default city coordinates.');
      },
      { timeout: 6000 }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');

    const errors = validateSignupForm(formData);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const user = await signup({
        name: formData.name,
        email: formData.email,
        password: formData.password,
        role: formData.role,
        addressText: formData.addressText || 'New Delhi, India',
        location: {
          type: 'Point',
          coordinates: [Number(formData.lng), Number(formData.lat)],
        },
      });
      toast.success('Account created successfully!');
      setCreatedUser(user);
    } catch (err) {
      const msg = isBackendUnavailableError(err)
        ? 'Backend server is unreachable. Please start the server and try again.'
        : err.response?.data?.message || 'Signup failed. Please try again.';
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnrollPasskey = async () => {
    if (!createdUser) return;
    setEnrollingPasskey(true);
    try {
      await registerPasskey(`${createdUser.name}'s Biometric Passkey`);
      toast.success('Fingerprint / FaceID Passkey enabled!');
      navigate(getDashboardByRole(createdUser.role), { replace: true });
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Biometric setup cancelled or unavailable — you can add it later in Security.'
      );
    } finally {
      setEnrollingPasskey(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8">
          <div className="text-center mb-6">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-3">
              <UserPlus className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Create your account</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Join SkillBridge as a Customer or Service Provider
            </p>
          </div>

          {serverError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
              {serverError}
            </div>
          )}

          {createdUser ? (
            <div data-testid="signup-passkey-prompt" className="space-y-4 text-center py-2">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 flex items-center justify-center mx-auto">
                <Fingerprint className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  Want to enable Fingerprint / FaceID login?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Replace passwords on this device with hardware-backed WebAuthn biometric security.
                </p>
              </div>
              <button
                type="button"
                data-testid="enable-passkey-btn"
                disabled={enrollingPasskey}
                onClick={handleEnrollPasskey}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition"
              >
                <ShieldCheck className="w-4 h-4" />
                {enrollingPasskey ? 'Waiting for Biometric Scanner...' : 'Enable Biometric Passkey'}
              </button>
              <button
                type="button"
                data-testid="skip-passkey-btn"
                onClick={() => navigate(getDashboardByRole(createdUser.role), { replace: true })}
                className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                Skip for Now & Continue to Dashboard
              </button>
            </div>
          ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <FormField
                label="Full Name"
                name="name"
                required
                value={formData.name}
                onChange={handleChange}
                placeholder="Aarav Sharma"
              />
              {fieldErrors.name && (
                <p className="text-xs text-red-600 dark:text-rose-400 mt-1">{fieldErrors.name}</p>
              )}
            </div>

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
                minLength={6}
                value={formData.password}
                onChange={handleChange}
                placeholder="Minimum 6 characters"
              />
              {fieldErrors.password && (
                <p className="text-xs text-red-600 dark:text-rose-400 mt-1">{fieldErrors.password}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="role"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Account Role
              </label>
              <select
                id="role"
                name="role"
                value={formData.role}
                onChange={handleChange}
                className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
              >
                <option value="customer">Customer (Find & Book Services)</option>
                <option value="provider">Service Provider (Offer Services)</option>
              </select>
              {formData.role === 'provider' && (
                <p className="text-xs text-amber-600 mt-1">
                  Provider accounts start with verification pending until admin approval.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Address & GPS Location
                </label>
                <button
                  type="button"
                  onClick={handleDetectLocation}
                  disabled={detecting}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {detecting ? 'Detecting...' : 'Detect My Location'}
                </button>
              </div>
              <input
                type="text"
                name="addressText"
                value={formData.addressText}
                onChange={handleChange}
                placeholder="Connaught Place, New Delhi"
                className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
              />
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                GeoJSON Coordinates: [{formData.lng}, {formData.lat}]
              </p>
            </div>

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? 'Creating account...' : 'Sign Up'}
            </Button>
          </form>
          )}

          <p className="text-center text-sm text-slate-600 dark:text-slate-300 mt-6">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              Login
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
