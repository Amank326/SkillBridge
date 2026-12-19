import { useCallback, useEffect, useState } from 'react';
import {
  Users,
  ShieldCheck,
  Clock,
  CalendarCheck,
  CheckCircle2,
  Trash2,
  LayoutDashboard,
  Loader2,
  Calendar,
  BadgeCheck,
  Wallet,
  TrendingUp,
  Flame,
  MessageSquare,
  Eye,
  XCircle,
  X,
  ShieldAlert,
} from 'lucide-react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import api from '../api/axios';
import DashboardLayout from '../components/organisms/DashboardLayout';
import TransactionsSection from '../components/organisms/TransactionsSection';
import ChatWindow from '../components/organisms/ChatWindow';
import ServerDownFallback from '../components/ServerDownFallback';
import { STATUS_STYLES, ESCROW_STYLES } from '../constants/categories';
import { isBackendUnavailableError } from '../utils/validators';

export default function AdminDashboard() {
  const [activeSection, setActiveSection] = useState('all');
  const [stats, setStats] = useState({
    totalUsers: 0,
    verifiedProviders: 0,
    pendingVerifications: 0,
    totalBookings: 0,
  });
  const [risingDemand, setRisingDemand] = useState({
    topCategory: null,
    topCount: 0,
    headline: 'Search activity will appear here as customers explore services.',
    breakdown: [],
  });
  const [pendingProviders, setPendingProviders] = useState([]);
  const [pendingIdentityProviders, setPendingIdentityProviders] = useState([]);
  const [requireKycForServices, setRequireKycForServices] = useState(true);
  const [togglingGuardrail, setTogglingGuardrail] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [rejectFeedback, setRejectFeedback] = useState('');
  const [processingKyc, setProcessingKyc] = useState(false);
  const [users, setUsers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [bookingStatusFilter, setBookingStatusFilter] = useState('All');
  const [chatTarget, setChatTarget] = useState(null);
  const [loading, setLoading] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [error, setError] = useState('');

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    setServerDown(false);
    try {
      const { data } = await api.get('/admin/overview');
      setStats(data.stats);
      if (data.risingDemand) {
        setRisingDemand(data.risingDemand);
      }
      setPendingProviders(data.pendingProviders || []);
      setPendingIdentityProviders(data.pendingIdentityProviders || []);
      if (typeof data.requireKycForServices === 'boolean') {
        setRequireKycForServices(data.requireKycForServices);
      }
      setUsers(data.users || []);
      setBookings(data.bookings || []);
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setServerDown(true);
      } else {
        setError(err.response?.data?.message || 'Failed to load admin console.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleApproveProvider = async (providerId) => {
    setError('');
    try {
      await api.put(`/admin/approve-provider/${providerId}`);
      setPendingProviders((prev) => prev.filter((p) => p._id !== providerId));
      setUsers((prev) =>
        prev.map((u) => (u._id === providerId ? { ...u, isVerified: true } : u))
      );
      setStats((prev) => ({
        ...prev,
        verifiedProviders: prev.verifiedProviders + 1,
        pendingVerifications: Math.max(0, prev.pendingVerifications - 1),
      }));
      toast.success('Provider Approved!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to approve provider.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleApproveIdentity = async (providerId) => {
    setError('');
    setProcessingKyc(true);
    try {
      const { data } = await api.put(`/admin/kyc/approve/${providerId}`);
      setPendingIdentityProviders((prev) => prev.filter((p) => p._id !== providerId));
      setPendingProviders((prev) => prev.filter((p) => p._id !== providerId));
      setUsers((prev) =>
        prev.map((u) =>
          u._id === providerId
            ? {
                ...u,
                isVerified: true,
                isIdentityVerified: true,
                identityStatus: 'verified',
                kycStatus: 'Verified',
                kycFeedback: '',
                kycVerifiedAt: data.provider?.kycVerifiedAt || new Date().toISOString(),
              }
            : u
        )
      );
      setReviewTarget(null);
      setRejectFeedback('');
      toast.success('KYC Verified & Blue Tick Granted!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to approve KYC.';
      setError(msg);
      toast.error(msg);
    } finally {
      setProcessingKyc(false);
    }
  };

  const handleRejectIdentity = async (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    if (rejectFeedback.trim().length < 3) {
      toast.error('Please enter a rejection reason (e.g., "Image blurry").');
      return;
    }
    setProcessingKyc(true);
    try {
      await api.put(`/admin/kyc/reject/${reviewTarget._id}`, {
        reason: rejectFeedback.trim(),
      });
      setPendingIdentityProviders((prev) =>
        prev.filter((p) => p._id !== reviewTarget._id)
      );
      setUsers((prev) =>
        prev.map((u) =>
          u._id === reviewTarget._id
            ? {
                ...u,
                isVerified: false,
                isIdentityVerified: false,
                identityStatus: 'rejected',
                kycStatus: 'Rejected',
                kycFeedback: rejectFeedback.trim(),
              }
            : u
        )
      );
      setReviewTarget(null);
      setRejectFeedback('');
      toast.success('KYC Rejected with feedback sent to provider.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reject KYC.');
    } finally {
      setProcessingKyc(false);
    }
  };

  const handleToggleGuardrail = async () => {
    setTogglingGuardrail(true);
    try {
      const { data } = await api.put('/admin/kyc-guardrail', {
        requireKycForServices: !requireKycForServices,
      });
      setRequireKycForServices(Boolean(data.requireKycForServices));
      toast.success(data.message);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update KYC guardrail.');
    } finally {
      setTogglingGuardrail(false);
    }
  };

  const handleDeleteUser = async (userObj) => {
    setError('');
    try {
      const { data } = await api.delete(`/admin/users/${userObj._id}`);
      setUsers((prev) => prev.filter((u) => u._id !== userObj._id));
      setPendingProviders((prev) => prev.filter((p) => p._id !== userObj._id));
      setPendingIdentityProviders((prev) => prev.filter((p) => p._id !== userObj._id));
      setStats((prev) => ({
        ...prev,
        totalUsers: Math.max(0, prev.totalUsers - 1),
        verifiedProviders:
          userObj.role === 'provider' && userObj.isVerified
            ? Math.max(0, prev.verifiedProviders - 1)
            : prev.verifiedProviders,
        pendingVerifications:
          userObj.role === 'provider' && !userObj.isVerified
            ? Math.max(0, prev.pendingVerifications - 1)
            : prev.pendingVerifications,
      }));
      toast.success(data.message);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to delete user.';
      setError(msg);
      toast.error(msg);
    }
  };

  const navItems = [
    { id: 'all', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'audit',
      label: `Audit & Verifications (${pendingIdentityProviders.length})`,
      icon: BadgeCheck,
    },
    {
      id: 'approvals',
      label: `Approvals (${pendingProviders.length})`,
      icon: ShieldCheck,
    },
    { id: 'users', label: `Users (${users.length})`, icon: Users },
    { id: 'bookings', label: `Bookings (${bookings.length})`, icon: CalendarCheck },
    { id: 'transactions', label: 'Transactions', icon: Wallet },
  ];

  const showAudit = activeSection === 'all' || activeSection === 'audit';
  const showApprovals = activeSection === 'all' || activeSection === 'approvals';
  const showUsers = activeSection === 'all' || activeSection === 'users';
  const showBookings = activeSection === 'all' || activeSection === 'bookings';
  const showTransactions = activeSection === 'transactions';

  return (
    <DashboardLayout
      title="Admin Dashboard"
      subtitle="Approve providers, award Blue Tick IDs, manage users, and monitor Escrow bookings."
      navItems={navItems}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    >
      <motion.div
        key={activeSection}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="space-y-8"
      >
        {serverDown && <ServerDownFallback onRetry={loadAdminData} />}

        {error && !serverDown && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
            {error}
          </div>
        )}

        {/* Stats Overview: 4 Cards */}
        {!showTransactions && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Total Users
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {stats.totalUsers}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-green-50 dark:bg-emerald-950/50 text-green-600 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Verified Providers
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {stats.verifiedProviders}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-yellow-50 dark:bg-amber-950/40 text-yellow-600 dark:text-amber-400 flex items-center justify-center">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Pending Verifications
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {stats.pendingVerifications}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <CalendarCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Total Bookings
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {stats.totalBookings}
              </p>
            </div>
          </div>
        </section>
        )}

        {/* Rising Demand (7-Day Smart Search Trend Insights) */}
        {!showTransactions && (
          <section className="bg-gradient-to-r from-indigo-50 dark:from-indigo-950/50 via-white dark:via-slate-900 to-amber-50 dark:to-amber-950/40 rounded-2xl border border-indigo-200 dark:border-indigo-800 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  Rising Demand (Last 7 Days)
                </div>
                <p className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {risingDemand.headline}
                </p>
              </div>
            </div>

            {risingDemand.breakdown?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {risingDemand.breakdown.map((item, idx) => (
                  <span
                    key={item.category}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                      idx === 0
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span>{item.category}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                        idx === 0
                          ? 'bg-indigo-500 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {item.searches}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {loading ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 flex flex-col items-center justify-center gap-3 shadow-sm">
            <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Loading admin management tables...</p>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Table 1A: Provider Account Approvals */}
            {showApprovals && (
              <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      Provider Approval Queue
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Providers with <code>isVerified: false</code> stay hidden until approved.
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-yellow-100 dark:bg-amber-950/70 text-yellow-800 dark:text-amber-300 border border-yellow-200 dark:border-amber-800/70">
                    {pendingProviders.length} Pending
                  </span>
                </div>

                {pendingProviders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    All registered providers are verified.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {pendingProviders.map((provider) => (
                        <div
                          key={provider._id}
                          className="p-4 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                              {provider.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{provider.email}</p>
                            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                              {provider.addressText || 'Location not set'}
                            </p>
                          </div>
                          <button
                            onClick={() => handleApproveProvider(provider._id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-green-600 text-white text-xs font-semibold shrink-0"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="px-6 py-3.5">Provider</th>
                            <th className="px-6 py-3.5">Email</th>
                            <th className="px-6 py-3.5">Location</th>
                            <th className="px-6 py-3.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {pendingProviders.map((provider) => (
                            <tr key={provider._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/60">
                              <td className="px-6 py-4 font-semibold text-slate-900 dark:text-slate-100">
                                {provider.name}
                              </td>
                              <td className="px-6 py-4 text-slate-600 dark:text-slate-300">{provider.email}</td>
                              <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                                {provider.addressText || 'Not set'}
                              </td>
                              <td className="px-6 py-4 text-right">
                                <button
                                  onClick={() => handleApproveProvider(provider._id)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-semibold shadow-sm transition"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            )}

            {/* Audit & Verifications: Pending KYC Table + Guardrail Toggle */}
            {showAudit && (
              <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <BadgeCheck className="w-5 h-5 text-sky-500" />
                      Audit &amp; Verifications (Provider KYC Queue)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click any pending provider to inspect Aadhar/PAN/Voter ID proof, approve Blue Tick, or reject with reason.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleToggleGuardrail}
                      disabled={togglingGuardrail}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                        requireKycForServices
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {requireKycForServices
                        ? 'KYC Guardrail: STRICT (Required)'
                        : 'KYC Guardrail: RELAXED (Optional)'}
                    </button>

                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70">
                      {pendingIdentityProviders.length} Pending KYC
                    </span>
                  </div>
                </div>

                {pendingIdentityProviders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No providers with KYC Status &quot;Pending&quot; awaiting review.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-xs uppercase text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-6 py-3">Provider</th>
                          <th className="px-6 py-3">ID Type</th>
                          <th className="px-6 py-3">ID Preview</th>
                          <th className="px-6 py-3">KYC Status</th>
                          <th className="px-6 py-3 text-right">Audit Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {pendingIdentityProviders.map((prov) => (
                          <tr
                            key={prov._id}
                            onClick={() => {
                              setReviewTarget(prov);
                              setRejectFeedback('');
                            }}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/60 cursor-pointer transition"
                          >
                            <td className="px-6 py-4">
                              <p className="font-bold text-slate-900 dark:text-slate-100">
                                {prov.name}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {prov.email}
                              </p>
                            </td>
                            <td className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
                              {prov.idProofType || 'Government ID'}
                            </td>
                            <td className="px-6 py-4">
                              {(prov.idProofImage || prov.govtIdImage) ? (
                                <img
                                  src={prov.idProofImage || prov.govtIdImage}
                                  alt={`${prov.name} ID`}
                                  className="w-24 h-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                                />
                              ) : (
                                <span className="text-xs text-slate-400">No preview</span>
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-yellow-100 dark:bg-amber-950/70 text-yellow-800 dark:text-amber-300 border border-yellow-200 dark:border-amber-800/70">
                                Pending
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReviewTarget(prov);
                                  setRejectFeedback('');
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Review ID
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* Table 2: User Management */}
            {showUsers && (
              <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    User Management ({users.length})
                  </h2>
                </div>

                {users.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No customers or providers registered yet.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {users.map((u) => (
                        <div
                          key={u._id}
                          className="p-4 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">{u.name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[11px] font-semibold capitalize px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                                {u.role}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                  u.isVerified
                                    ? 'bg-green-100 dark:bg-emerald-950/70 text-green-800 dark:text-emerald-300'
                                    : 'bg-yellow-100 dark:bg-amber-950/70 text-yellow-800 dark:text-amber-300'
                                }`}
                              >
                                {u.isVerified ? 'Verified' : 'Unverified'}
                              </span>
                            </div>
                          </div>
                          <button
                            onClick={() => handleDeleteUser(u)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-50 dark:bg-rose-950/50 text-red-600 dark:text-rose-400 text-xs font-semibold shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="px-6 py-3.5">Name</th>
                            <th className="px-6 py-3.5">Email</th>
                            <th className="px-6 py-3.5">Role</th>
                            <th className="px-6 py-3.5">Status</th>
                            <th className="px-6 py-3.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {users.map((u) => (
                            <tr key={u._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/60">
                              <td className="px-6 py-4 font-semibold text-slate-900 dark:text-slate-100">
                                <span className="inline-flex items-center gap-1">
                                  {u.name}
                                  {u.isIdentityVerified && (
                                    <BadgeCheck className="w-4 h-4 text-sky-500" />
                                  )}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-slate-600 dark:text-slate-300">{u.email}</td>
                              <td className="px-6 py-4 capitalize">
                                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                                  {u.role}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                <span
                                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                                    u.isVerified
                                      ? 'bg-green-100 dark:bg-emerald-950/70 text-green-800 dark:text-emerald-300'
                                      : 'bg-yellow-100 dark:bg-amber-950/70 text-yellow-800 dark:text-amber-300'
                                  }`}
                                >
                                  {u.isVerified ? 'Verified' : 'Unverified'}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right">
                                <button
                                  onClick={() => handleDeleteUser(u)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-50 dark:bg-rose-950/50 hover:bg-red-100 dark:hover:bg-rose-900/50 text-red-600 dark:text-rose-400 text-xs font-semibold transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            )}

            {/* Table 3: Booking Monitor (with Status Filter & Escrow Status) */}
            {showBookings && (
              <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Booking & Escrow Monitor ({bookings.filter((b) => bookingStatusFilter === 'All' || b.status === bookingStatusFilter).length})
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'All',
                      'Pending',
                      'Accepted',
                      'In Progress',
                      'Completed',
                      'Rejected',
                      'Cancelled',
                    ].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setBookingStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                          bookingStatusFilter === st
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {bookings.filter((b) => bookingStatusFilter === 'All' || b.status === bookingStatusFilter).length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No bookings match the selected status filter.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {bookings
                        .filter((b) => bookingStatusFilter === 'All' || b.status === bookingStatusFilter)
                        .map((b) => (
                        <div key={b._id} className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                              {b.serviceCategory} • ₹{b.totalPrice}
                            </span>
                            <span
                              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                                STATUS_STYLES[b.status] || STATUS_STYLES.Pending
                              }`}
                            >
                              {b.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Customer: {b.customer?.name || 'Customer'} → Provider:{' '}
                            {b.provider?.name || 'Provider'}
                          </p>
                          <span
                            className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              ESCROW_STYLES[b.paymentStatus || 'Held_in_Escrow']
                            }`}
                          >
                            {b.paymentMethod || 'Online'} •{' '}
                            {(b.paymentStatus || 'Held_in_Escrow').replace(/_/g, ' ')}
                          </span>
                          {['Accepted', 'In Progress', 'Completed', 'Cancelled'].includes(b.status) && (
                            <button
                              type="button"
                              onClick={() => setChatTarget(b)}
                              className="ml-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold"
                            >
                              <MessageSquare className="w-3 h-3" />
                              Chat Log
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="px-6 py-3.5">Category</th>
                            <th className="px-6 py-3.5">Customer</th>
                            <th className="px-6 py-3.5">Provider</th>
                            <th className="px-6 py-3.5">Date & Slot</th>
                            <th className="px-6 py-3.5">Price & Escrow</th>
                            <th className="px-6 py-3.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {bookings
                            .filter((b) => bookingStatusFilter === 'All' || b.status === bookingStatusFilter)
                            .map((b) => (
                            <tr key={b._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/60">
                              <td className="px-6 py-4 font-semibold text-slate-900 dark:text-slate-100">
                                {b.serviceCategory}
                              </td>
                              <td className="px-6 py-4 text-slate-700 dark:text-slate-300">
                                {b.customer?.name || 'Customer'}
                              </td>
                              <td className="px-6 py-4 text-slate-700 dark:text-slate-300">
                                {b.provider?.name || 'Provider'}
                              </td>
                              <td className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5" />
                                  {b.bookingDateKey || new Date(b.date).toLocaleDateString()} • {b.timeSlot}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                <p className="font-bold text-slate-900 dark:text-slate-100">
                                  ₹{b.totalPrice}
                                </p>
                                <span
                                  className={`inline-block mt-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                    ESCROW_STYLES[b.paymentStatus || 'Held_in_Escrow']
                                  }`}
                                >
                                  {b.paymentMethod || 'Online'} •{' '}
                                  {(b.paymentStatus || 'Held_in_Escrow').replace(
                                    /_/g,
                                    ' '
                                  )}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                                      STATUS_STYLES[b.status] || STATUS_STYLES.Pending
                                    }`}
                                  >
                                    {b.status}
                                  </span>
                                  {['Accepted', 'In Progress', 'Completed', 'Cancelled'].includes(
                                    b.status
                                  ) && (
                                    <button
                                      type="button"
                                      onClick={() => setChatTarget(b)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold transition"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                      Chat Log
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            )}

            {/* Financial Overview & Transactions Table */}
            {showTransactions && (
              <TransactionsSection role="admin" refreshTrigger={bookings} />
            )}
          </div>
        )}
      </motion.div>
      <ChatWindow
        isOpen={Boolean(chatTarget)}
        onClose={() => setChatTarget(null)}
        booking={chatTarget}
      />

      {/* Admin KYC Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 p-6 max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <BadgeCheck className="w-5 h-5 text-sky-500" />
                  KYC Verification Audit — {reviewTarget.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {reviewTarget.email} • {reviewTarget.idProofType || 'Government ID'}
                  {reviewTarget.kycSubmittedAt
                    ? ` • Submitted ${new Date(reviewTarget.kycSubmittedAt).toLocaleString()}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Close Review Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                Uploaded ID Proof Document
              </p>
              {(reviewTarget.idProofImage || reviewTarget.govtIdImage) ? (
                <img
                  src={reviewTarget.idProofImage || reviewTarget.govtIdImage}
                  alt={`${reviewTarget.name} ID Proof`}
                  className="w-full max-h-72 object-contain rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                />
              ) : (
                <div className="h-44 flex items-center justify-center text-sm text-slate-500">
                  No document image attached.
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleApproveIdentity(reviewTarget._id)}
                disabled={processingKyc}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                {processingKyc ? 'Approving...' : 'Approve KYC & Grant Blue Tick'}
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Or reject below with feedback reason
              </span>
            </div>

            <form
              onSubmit={handleRejectIdentity}
              className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3"
            >
              <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-500" />
                Reject Reason (Sent to Provider)
              </label>

              <div className="flex flex-wrap gap-2">
                {['Image blurry', 'Invalid ID', 'Name mismatch', 'Expired document'].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectFeedback(preset)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition"
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>

              <textarea
                rows={2}
                value={rejectFeedback}
                onChange={(e) => setRejectFeedback(e.target.value)}
                placeholder="e.g., Image blurry — please upload a clear Aadhar or PAN card photo..."
                className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-500"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingKyc}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 transition disabled:opacity-60"
                >
                  <XCircle className="w-4 h-4" />
                  Reject KYC
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
