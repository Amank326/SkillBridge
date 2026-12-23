import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Fingerprint,
  ShieldCheck,
  Smartphone,
  Laptop,
  Trash2,
  Plus,
  KeyRound,
  CheckCircle2,
  Loader2,
  Copy,
  ShieldAlert,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { getDashboardByRole } from '../components/ProtectedRoute';
import Navbar from '../components/organisms/Navbar';

export default function SecurityDashboard() {
  const { user, role, updateUser, registerPasskey } = useAuth();
  const webauthnSupported = browserSupportsWebAuthn();

  const [loading, setLoading] = useState(true);
  const [passkeys, setPasskeys] = useState([]);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(user?.twoFactorEnabled));
  const [deviceName, setDeviceName] = useState('Primary Biometric Device');
  const [registeringPasskey, setRegisteringPasskey] = useState(false);

  // TOTP 2FA setup state
  const [setupData, setSetupData] = useState(null);
  const [totpCode, setTotpCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [processing2FA, setProcessing2FA] = useState(false);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/auth/security');
      setPasskeys(data.passkeys || []);
      setTwoFactorEnabled(Boolean(data.twoFactorEnabled));
    } catch {
      toast.error('Could not load security settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurity();
  }, [loadSecurity]);

  const handleAddPasskey = async (e) => {
    e.preventDefault();
    if (!webauthnSupported) {
      toast.error('Your browser does not support WebAuthn biometrics.');
      return;
    }
    setRegisteringPasskey(true);
    try {
      const data = await registerPasskey(deviceName.trim() || 'Trusted Biometric Device');
      setPasskeys(data.passkeys || []);
      toast.success('Biometric Passkey added to Trusted Devices!');
      setDeviceName('');
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Biometric prompt was cancelled or unavailable on this device.'
      );
    } finally {
      setRegisteringPasskey(false);
    }
  };

  const handleRevokePasskey = async (credentialID) => {
    try {
      const { data } = await api.delete(`/auth/passkeys/${encodeURIComponent(credentialID)}`);
      setPasskeys(data.passkeys || []);
      if (data.user) updateUser(data.user);
      toast.success('Trusted device passkey removed.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to revoke passkey.');
    }
  };

  const handleStart2FASetup = async () => {
    setProcessing2FA(true);
    try {
      const { data } = await api.post('/auth/2fa/setup');
      setSetupData(data);
      setTotpCode('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate 2FA QR code.');
    } finally {
      setProcessing2FA(false);
    }
  };

  const handleConfirm2FASetup = async (e) => {
    e.preventDefault();
    setProcessing2FA(true);
    try {
      const { data } = await api.post('/auth/2fa/verify-setup', { code: totpCode.trim() });
      setTwoFactorEnabled(true);
      setSetupData(null);
      setTotpCode('');
      if (data.user) updateUser(data.user);
      toast.success('Authenticator App 2FA activated!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid 6-digit code.');
    } finally {
      setProcessing2FA(false);
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    setProcessing2FA(true);
    try {
      const { data } = await api.post('/auth/2fa/disable', { code: disableCode.trim() });
      setTwoFactorEnabled(false);
      setDisableCode('');
      if (data.user) updateUser(data.user);
      toast.success('Two-Factor Authentication disabled.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid 6-digit Authenticator code.');
    } finally {
      setProcessing2FA(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-8 w-full space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={getDashboardByRole(role)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </Link>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              webauthnSupported
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5" />
            {webauthnSupported ? 'WebAuthn Biometrics Ready' : 'Password Fallback Active'}
          </span>
        </div>

        {/* Header Hero */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                Security Dashboard & Biometric Passkeys
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Manage passwordless Fingerprint / FaceID credentials, inspect Trusted Devices, and configure Authenticator App 2FA. Only public keys are stored cleanly on our servers.
              </p>
            </div>
          </div>
        </section>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            Loading security profile...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Trusted Devices & Passkeys */}
            <section
              data-testid="trusted-devices-section"
              className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Fingerprint className="w-5 h-5 text-indigo-600" />
                  Trusted Devices ({passkeys.length})
                </h2>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  Public-Key Crypto
                </span>
              </div>

              <form onSubmit={handleAddPasskey} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="Device label (e.g., Pixel Fingerprint / Mac TouchID)"
                  className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  data-testid="add-passkey-btn"
                  disabled={registeringPasskey}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  {registeringPasskey ? 'Waiting for Biometrics...' : 'Add Biometric Passkey'}
                </button>
              </form>

              {passkeys.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
                  <Fingerprint className="w-8 h-8 text-indigo-500 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No Trusted Passkey Devices Yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Click &ldquo;Add Biometric Passkey&rdquo; above to sign in with Fingerprint, FaceID, or Windows Hello instead of typing a password.
                  </p>
                </div>
              ) : (
                <div data-testid="trusted-devices-list" className="space-y-3">
                  {passkeys.map((pk) => (
                    <div
                      key={pk.credentialID}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-3 bg-slate-50/60 dark:bg-slate-950/50"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                          {pk.deviceType === 'multiDevice' ? (
                            <Smartphone className="w-4 h-4" />
                          ) : (
                            <Laptop className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {pk.deviceName}
                            </p>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              {pk.backedUp ? 'Synced Passkey' : 'Device-Bound'}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            Credential ID: {pk.credentialID.slice(0, 26)}...
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            Added: {pk.createdAt ? new Date(pk.createdAt).toLocaleDateString() : 'Today'} • Last used:{' '}
                            {pk.lastUsedAt ? new Date(pk.lastUsedAt).toLocaleString() : 'Not used yet'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRevokePasskey(pk.credentialID)}
                        className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition shrink-0"
                        title="Revoke Trusted Device"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Authenticator App 2FA (TOTP) */}
            <section
              data-testid="admin-2fa-section"
              className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-emerald-600" />
                    Authenticator App (2FA TOTP)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {role === 'admin'
                      ? 'Required Admin security fallback alongside email/password.'
                      : 'Optional second-factor protection via Google Authenticator or Authy.'}
                  </p>
                </div>
                <span
                  data-testid="twofa-status-pill"
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                    twoFactorEnabled
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                  }`}
                >
                  {twoFactorEnabled ? 'Enabled' : 'Off'}
                </span>
              </div>

              {twoFactorEnabled ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Authenticator 2FA is active. Admin password sign-ins verify a 6-digit TOTP token before issuing access.
                    </span>
                  </div>

                  <form onSubmit={handleDisable2FA} className="space-y-2.5 pt-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Enter 6-digit code to turn off 2FA
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        required
                        value={disableCode}
                        onChange={(e) => setDisableCode(e.target.value)}
                        placeholder="123456"
                        className="flex-1 px-3 py-2 text-sm font-mono tracking-widest rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                      <button
                        type="submit"
                        disabled={processing2FA}
                        className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                      >
                        Disable
                      </button>
                    </div>
                  </form>
                </div>
              ) : !setupData ? (
                <div className="space-y-3">
                  {role === 'admin' && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>Enable Authenticator 2FA to harden your Admin account against credential phishing.</span>
                    </div>
                  )}
                  <button
                    type="button"
                    data-testid="setup-2fa-btn"
                    disabled={processing2FA}
                    onClick={handleStart2FASetup}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs font-bold transition"
                  >
                    <KeyRound className="w-4 h-4" />
                    {processing2FA ? 'Generating QR Code...' : 'Configure Authenticator 2FA'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleConfirm2FASetup} className="space-y-3">
                  {setupData.qrCodeDataUrl && (
                    <div className="flex justify-center p-3 rounded-xl bg-white border border-slate-200">
                      <img
                        data-testid="totp-qr-image"
                        src={setupData.qrCodeDataUrl}
                        alt="TOTP QR Code"
                        className="w-40 h-40"
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-xs">
                    <code
                      data-testid="totp-manual-secret"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] break-all"
                    >
                      {setupData.manualKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(setupData.manualKey);
                        toast.success('2FA secret copied!');
                      }}
                      className="p-2 rounded-lg bg-indigo-50 text-indigo-600"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      required
                      data-testid="verify-2fa-code-input"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="6-digit code"
                      className="flex-1 px-3 py-2 text-sm font-mono tracking-widest rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      data-testid="confirm-2fa-btn"
                      disabled={processing2FA}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      Activate
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
