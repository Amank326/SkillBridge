import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Briefcase,
  CheckCircle2,
  IndianRupee,
  Check,
  X,
  Calendar,
  MapPin,
  UserCheck,
  Settings,
  LayoutDashboard,
  Clock,
  Navigation,
  Crown,
  Trash2,
  ShieldCheck,
  Power,
  KeyRound,
  Banknote,
  Wallet,
  FileText,
  Zap,
  CalendarClock,
  MessageSquare,
  BadgeCheck,
  Upload,
  AlertTriangle,
  FileCheck2,
  Video,
  Route,
  Bot,
} from 'lucide-react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import DashboardLayout from '../components/organisms/DashboardLayout';
import StatusTimeline from '../components/molecules/StatusTimeline';
import TransactionsSection from '../components/organisms/TransactionsSection';
import ChatWindow from '../components/organisms/ChatWindow';
import VideoCall from '../components/organisms/VideoCall';
import TrustScoreBadge from '../components/atoms/TrustScoreBadge';
import RewardLevelCard from '../components/molecules/RewardLevelCard';
import PointsCelebration from '../components/atoms/PointsCelebration';
import SparePartsForecastWidget from '../components/organisms/SparePartsForecastWidget';
import ProviderRouteMap from '../components/organisms/ProviderRouteMap';
import ProviderMegaBookings from '../components/organisms/ProviderMegaBookings';
import ProviderCopilotWidget from '../components/organisms/ProviderCopilotWidget';
import ServerDownFallback from '../components/ServerDownFallback';
import {
  PROVIDER_CATEGORY_OPTIONS,
  STATUS_STYLES,
  ESCROW_STYLES,
  TIME_SLOT_DETAILS,
  formatHourLabel,
} from '../constants/categories';
import { validateServiceForm, isBackendUnavailableError } from '../utils/validators';
import {
  generateInvoicePdf,
  isInvoiceDownloadable,
} from '../utils/invoiceGenerator';

export default function ProviderDashboard() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const { socket } = useSocket();

  const [activeSection, setActiveSection] = useState('all');
  const [bookings, setBookings] = useState([]);
  const [myServices, setMyServices] = useState([]);
  const [requireKycForServices, setRequireKycForServices] = useState(true);
  const [kycDocType, setKycDocType] = useState(user?.idProofType || 'Aadhar Card');
  const [kycImageData, setKycImageData] = useState(user?.idProofImage || user?.govtIdImage || '');
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [togglingAvailability, setTogglingAvailability] = useState(false);
  const [togglingEmergency, setTogglingEmergency] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleStartHour, setScheduleStartHour] = useState(
    user?.availabilityStartHour ?? 9
  );
  const [scheduleEndHour, setScheduleEndHour] = useState(
    user?.availabilityEndHour ?? 18
  );
  const [selectedSlots, setSelectedSlots] = useState(
    Array.isArray(user?.availableTimeSlots) && user.availableTimeSlots.length > 0
      ? user.availableTimeSlots
      : TIME_SLOT_DETAILS.slice(0, 4).map((s) => s.label)
  );
  const [upgradingPro, setUpgradingPro] = useState(false);

  // Per-booking start code inputs for Accepted -> In Progress
  const [startCodes, setStartCodes] = useState({});
  // Rejection modal state for Pending -> Rejected with reason
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [chatTarget, setChatTarget] = useState(null);
  const [videoCallTarget, setVideoCallTarget] = useState(null);
  const [celebrationEvent, setCelebrationEvent] = useState(null);
  const [unreadByBooking, setUnreadByBooking] = useState({});

  const [profileForm, setProfileForm] = useState({
    category: 'Plumber',
    price: '',
    experience: '2',
    description: '',
  });
  const [serviceErrors, setServiceErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [error, setError] = useState('');

  const loadProviderDashboard = useCallback(async () => {
    setLoadingBookings(true);
    setError('');
    setServerDown(false);
    try {
      const [bookingsRes, profileRes, unreadRes] = await Promise.all([
        api.get('/bookings/my-bookings'),
        api.get('/services/my-profile'),
        api.get('/chat/unread-counts').catch(() => ({ data: { unreadByBooking: {} } })),
      ]);
      setBookings(bookingsRes.data.bookings || []);
      setMyServices(profileRes.data.services || []);
      if (typeof profileRes.data.requireKycForServices === 'boolean') {
        setRequireKycForServices(profileRes.data.requireKycForServices);
      }
      setUnreadByBooking(unreadRes.data?.unreadByBooking || {});

      if (profileRes.data.service) {
        const svc = profileRes.data.service;
        setProfileForm({
          category: svc.category || 'Plumber',
          price: String(svc.price ?? ''),
          experience: String(svc.experience ?? 1),
          description: svc.description || '',
        });
      }
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setServerDown(true);
      } else {
        setError(err.response?.data?.message || 'Failed to load provider dashboard.');
      }
    } finally {
      setLoadingBookings(false);
    }
  }, []);

  useEffect(() => {
    loadProviderDashboard();
  }, [loadProviderDashboard]);

  useEffect(() => {
    if (user?.availabilityStartHour !== undefined) {
      setScheduleStartHour(user.availabilityStartHour);
    }
    if (user?.availabilityEndHour !== undefined) {
      setScheduleEndHour(user.availabilityEndHour);
    }
    if (Array.isArray(user?.availableTimeSlots) && user.availableTimeSlots.length > 0) {
      setSelectedSlots(user.availableTimeSlots);
    }
  }, [user?.availabilityStartHour, user?.availabilityEndHour, user?.availableTimeSlots]);

  const clearUnreadForBooking = useCallback((bookingId) => {
    setUnreadByBooking((prev) => {
      if (!prev[bookingId]) return prev;
      const next = { ...prev };
      delete next[bookingId];
      return next;
    });
  }, []);

  useEffect(() => {
    if (!socket) return;

    const handleNewBooking = (payload) => {
      if (!payload?.booking) return;
      setBookings((prev) => [
        payload.booking,
        ...prev.filter((b) => b._id !== payload.booking._id),
      ]);
    };

    const handleStatusUpdate = (payload) => {
      if (!payload?.booking) return;
      setBookings((prev) =>
        prev.map((b) => (b._id === payload.booking._id ? payload.booking : b))
      );
    };

    const handleIncomingChat = (incoming) => {
      if (!incoming?.bookingId) return;
      const myId = String(user?.id || user?._id || '');
      const senderId = String(incoming.senderId?._id || incoming.senderId || '');
      const bookingId = String(incoming.bookingId);
      if (senderId === myId) return;

      if (String(chatTarget?._id || '') !== bookingId) {
        setUnreadByBooking((prev) => ({
          ...prev,
          [bookingId]: (prev[bookingId] || 0) + 1,
        }));
        const senderName = incoming.senderId?.name || 'Customer';
        toast(`New message from ${senderName}`, { icon: '💬' });
      }
    };

    const handleMilestone = (payload) => {
      if (!payload?.badge) return;
      const msg = `Congratulations! You've been promoted to ${payload.badge} Provider!`;
      setCelebrationEvent({ id: Date.now(), label: msg, type: 'milestone' });
      setTimeout(() => setCelebrationEvent(null), 3200);
      toast.success(msg);
      if (user && updateUser) {
        updateUser({
          ...user,
          badge: payload.badge,
          xp: payload.xp ?? user.xp,
          ...(payload.badge === 'Gold' ? { subscriptionTier: 'Pro' } : {}),
        });
      }
    };

    socket.on('new_booking', handleNewBooking);
    socket.on('status_update', handleStatusUpdate);
    socket.on('receive_message', handleIncomingChat);
    socket.on('milestone_promoted', handleMilestone);

    return () => {
      socket.off('new_booking', handleNewBooking);
      socket.off('status_update', handleStatusUpdate);
      socket.off('receive_message', handleIncomingChat);
      socket.off('milestone_promoted', handleMilestone);
    };
  }, [socket, user, updateUser, chatTarget?._id]);

  const pendingRequests = bookings.filter((b) => b.status === 'Pending');
  const activeJobs = bookings.filter((b) =>
    ['Accepted', 'In Progress'].includes(b.status)
  );
  const completedJobs = bookings.filter((b) => b.status === 'Completed');
  const activeRequestsCount = pendingRequests.length + activeJobs.length;
  const releasedEarnings = bookings
    .filter((b) => b.paymentStatus === 'Released' || b.paymentStatus === 'Paid')
    .reduce((sum, b) => sum + (b.totalPrice || 0), 0);
  const escrowHeldTotal = bookings
    .filter((b) => b.paymentStatus === 'Held_in_Escrow')
    .reduce((sum, b) => sum + (b.totalPrice || 0), 0);

  const handleToggleAvailability = async () => {
    setTogglingAvailability(true);
    try {
      const { data } = await api.patch('/auth/availability', {
        isAvailable: !(user?.isAvailable !== false),
      });
      updateUser(data.user);
      toast.success(data.message);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update availability.');
    } finally {
      setTogglingAvailability(false);
    }
  };

  const handleToggleEmergency = async () => {
    setTogglingEmergency(true);
    try {
      const { data } = await api.patch('/auth/availability', {
        isEmergencyAvailable: !user?.isEmergencyAvailable,
      });
      updateUser(data.user);
      toast.success(data.message);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update emergency service status.');
    } finally {
      setTogglingEmergency(false);
    }
  };

  const handleWindowChange = (nextStart, nextEnd) => {
    const start = Number(nextStart);
    const end = Number(nextEnd);
    setScheduleStartHour(start);
    setScheduleEndHour(end);
    const matchingSlots = TIME_SLOT_DETAILS.filter(
      (s) => s.startHour >= start && s.endHour <= end
    ).map((s) => s.label);
    setSelectedSlots(matchingSlots);
  };

  const toggleSlotSelection = (slotLabel) => {
    setSelectedSlots((prev) =>
      prev.includes(slotLabel)
        ? prev.filter((item) => item !== slotLabel)
        : [...prev, slotLabel]
    );
  };

  const handleSaveSchedule = async () => {
    if (Number(scheduleStartHour) >= Number(scheduleEndHour)) {
      toast.error('Start time must be earlier than end time.');
      return;
    }
    if (selectedSlots.length === 0) {
      toast.error('Please select at least one available time slot.');
      return;
    }

    setSavingSchedule(true);
    try {
      const { data } = await api.patch('/auth/availability', {
        availabilityStartHour: Number(scheduleStartHour),
        availabilityEndHour: Number(scheduleEndHour),
        availableTimeSlots: selectedSlots,
      });
      updateUser(data.user);
      toast.success(data.message || 'Availability schedule saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save schedule.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleStatusUpdate = async (bookingId, nextStatus, extra = {}) => {
    setUpdatingId(bookingId);
    setError('');
    try {
      const { data } = await api.put(`/bookings/update-status/${bookingId}`, {
        status: nextStatus,
        ...extra,
      });
      setBookings((prev) =>
        prev.map((b) => (b._id === bookingId ? data.booking : b))
      );

      if (nextStatus === 'Accepted') {
        toast.success('Booking Accepted! Ask the customer for their 4-digit start code on arrival.');
      } else if (nextStatus === 'In Progress') {
        toast.success('Start Code Verified — Service In Progress!');
      } else if (nextStatus === 'Completed') {
        toast.success('Service Completed!');
      } else if (nextStatus === 'Rejected') {
        toast('Booking Rejected (Escrow refunded)');
      }
      return true;
    } catch (err) {
      const msg = err.response?.data?.message || 'Unable to update booking status.';
      setError(msg);
      toast.error(msg);
      return false;
    } finally {
      setUpdatingId(null);
    }
  };

  const handleMarkCashReceived = async (bookingId) => {
    setUpdatingId(bookingId);
    setError('');
    try {
      const { data } = await api.put(`/bookings/mark-cash-received/${bookingId}`);
      setBookings((prev) =>
        prev.map((b) => (b._id === bookingId ? data.booking : b))
      );
      toast.success('Cash payment marked as Paid!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to mark cash as received.';
      setError(msg);
      toast.error(msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim() || rejectReason.trim().length < 3) {
      toast.error('Please enter a rejection reason (min 3 characters).');
      return;
    }
    const ok = await handleStatusUpdate(rejectTarget._id, 'Rejected', {
      reason: rejectReason.trim(),
    });
    if (ok) {
      setRejectTarget(null);
      setRejectReason('');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError('');

    const errors = validateServiceForm(profileForm);
    if (Object.keys(errors).length > 0) {
      setServiceErrors(errors);
      return;
    }

    setSavingProfile(true);
    try {
      const { data } = await api.post('/services/profile', {
        category: profileForm.category,
        price: Number(profileForm.price),
        experience: Number(profileForm.experience),
        description: profileForm.description.trim(),
      });
      setMyServices(data.services || []);
      toast.success(`Service Saved: ${data.service.category} (₹${data.service.price}/hr)`);
      setServiceErrors({});
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to save service profile.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteService = async (serviceId) => {
    try {
      const { data } = await api.delete(`/services/${serviceId}`);
      setMyServices(data.services || []);
      toast('Service removed');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not remove service.');
    }
  };

  const handleUpgradePro = async () => {
    setUpgradingPro(true);
    try {
      const { data } = await api.post('/auth/upgrade-pro');
      updateUser(data.user);
      toast.success('Welcome to SkillBridge Pro!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upgrade.');
    } finally {
      setUpgradingPro(false);
    }
  };

  const getGoogleMapsUrl = (booking) => {
    const coords =
      booking.customerCoordinates ||
      booking.customer?.location?.coordinates || [81.3414, 21.22636];
    const [lng, lat] = coords;
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  };

  const handleKycFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file (JPG, PNG, or WebP) of your ID.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('ID proof image must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setKycImageData(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitKyc = async (e) => {
    e.preventDefault();
    if (!kycImageData) {
      toast.error('Please upload your Aadhar, PAN, or Voter ID image first.');
      return;
    }
    setSubmittingKyc(true);
    try {
      const { data } = await api.post('/auth/kyc/submit', {
        idProofImage: kycImageData,
        idProofType: kycDocType,
      });
      updateUser(data.user);
      toast.success('KYC submitted! Status is now Pending Admin verification.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit KYC document.');
    } finally {
      setSubmittingKyc(false);
    }
  };

  const navItems = [
    { id: 'all', label: t('navOverview'), icon: LayoutDashboard },
    { id: 'copilot', label: 'AI Copilot', icon: Bot },
    { id: 'route-plan', label: 'Daily Route Plan', icon: Route },
    { id: 'requests', label: `${t('navRequests')} (${pendingRequests.length})`, icon: Clock },
    { id: 'profile', label: `${t('navServices')} (${myServices.length})`, icon: Settings },
    { id: 'kyc', label: t('navIdentityVerification'), icon: BadgeCheck },
    { id: 'transactions', label: t('navTransactions'), icon: Wallet },
  ];

  const showCopilot = activeSection === 'all' || activeSection === 'copilot';
  const showRoutePlan = activeSection === 'all' || activeSection === 'route-plan';
  const showRequests = activeSection === 'all' || activeSection === 'requests';
  const showProfile = activeSection === 'all' || activeSection === 'profile';
  const showKyc = activeSection === 'kyc' || (activeSection === 'all' && user?.kycStatus !== 'Verified');
  const showTransactions = activeSection === 'transactions';

  const currentKycStatus =
    user?.kycStatus || (user?.isIdentityVerified ? 'Verified' : 'Not_Submitted');
  const isKycVerified = currentKycStatus === 'Verified' || Boolean(user?.isIdentityVerified);
  const kycBadgeStyles = {
    Not_Submitted:
      'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    Pending:
      'bg-yellow-100 dark:bg-amber-950/70 text-yellow-800 dark:text-amber-300 border-yellow-200 dark:border-amber-800/70',
    Verified:
      'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    Rejected:
      'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70',
  };

  const isAvailable = user?.isAvailable !== false;

  return (
    <DashboardLayout
      title={t('providerDashboardTitle')}
      subtitle={t('providerDashboardSubtitle')}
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
        {serverDown && <ServerDownFallback onRetry={loadProviderDashboard} />}

        {/* Provider Trust Score Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-5 py-3 shadow-sm">
          <div className="flex items-center gap-2.5">
            <TrustScoreBadge score={user?.trustScore ?? 80} />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              AI Fraud Guard monitors chat integrity, job completion duration &amp; dispute history.
            </span>
          </div>
          {Number(user?.fraudFlagsCount || 0) > 0 && (
            <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
              {user.fraudFlagsCount} active Fraud Guard flag(s)
            </span>
          )}
        </div>

        <PointsCelebration event={celebrationEvent} />
        <RewardLevelCard user={user} />

        {showCopilot && !showTransactions && (
          <ProviderCopilotWidget onPriceUpdated={loadProviderDashboard} />
        )}

        {showRoutePlan && !showTransactions && (
          <ProviderRouteMap bookingsRefreshKey={bookings.length} />
        )}

        {showRequests && !showTransactions && (
          <ProviderMegaBookings onStatusUpdated={loadProviderDashboard} />
        )}

        {!showTransactions && <SparePartsForecastWidget />}

        {/* Identity Verification (KYC) Submission Card */}
        {showKyc && !showTransactions && (
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BadgeCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    Identity Verification (KYC)
                    {isKycVerified && (
                      <BadgeCheck className="w-5 h-5 text-sky-500" title="Blue Tick Active" />
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Upload Aadhar Card, PAN Card, or Voter ID to unlock services, bookings & the customer-facing Blue Tick.
                  </p>
                </div>
              </div>

              <span
                data-testid="provider-kyc-status"
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border self-start sm:self-center ${
                  kycBadgeStyles[currentKycStatus] || kycBadgeStyles.Not_Submitted
                }`}
              >
                {currentKycStatus === 'Verified' && <CheckCircle2 className="w-3.5 h-3.5" />}
                {currentKycStatus === 'Pending' && <Clock className="w-3.5 h-3.5" />}
                {currentKycStatus === 'Rejected' && <AlertTriangle className="w-3.5 h-3.5" />}
                {currentKycStatus.replace('_', ' ')}
              </span>
            </div>

            {currentKycStatus === 'Rejected' && user?.kycFeedback && (
              <div className="mb-4 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-sm flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Admin Rejection Feedback:</p>
                  <p className="text-xs mt-0.5">{user.kycFeedback}</p>
                </div>
              </div>
            )}

            {isKycVerified ? (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <FileCheck2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      Identity Verified — Blue Tick Active
                    </p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                      Document: {user?.idProofType || 'Government ID'}
                      {user?.kycVerifiedAt
                        ? ` • Verified on ${new Date(user.kycVerifiedAt).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>
                </div>
                {(user?.idProofImage || user?.govtIdImage) && (
                  <img
                    src={user.idProofImage || user.govtIdImage}
                    alt="Verified ID Proof"
                    className="w-28 h-16 object-cover rounded-lg border border-emerald-300 dark:border-emerald-700"
                  />
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitKyc} className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                <div className="md:col-span-7 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      ID Proof Document Type
                    </label>
                    <select
                      value={kycDocType}
                      onChange={(e) => setKycDocType(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                    >
                      <option value="Aadhar Card">Aadhar Card</option>
                      <option value="PAN Card">PAN Card</option>
                      <option value="Voter ID">Voter ID</option>
                      <option value="Driving License">Driving License</option>
                    </select>
                  </div>

                  <label className="block border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-2xl p-5 text-center cursor-pointer bg-slate-50/70 dark:bg-slate-800/40 transition">
                    <Upload className="w-7 h-7 text-indigo-600 dark:text-indigo-400 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Click to upload Aadhar / PAN / Voter ID image
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      PNG, JPG, or WebP up to 4 MB (ensure photo and ID number are clearly legible)
                    </p>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleKycFileChange}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submittingKyc || !kycImageData}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60"
                  >
                    <BadgeCheck className="w-4 h-4" />
                    {submittingKyc
                      ? 'Submitting ID...'
                      : currentKycStatus === 'Pending'
                      ? 'Resubmit for Verification'
                      : 'Submit for Verification'}
                  </button>
                </div>

                <div className="md:col-span-5">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4 text-center">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      ID Proof Preview
                    </p>
                    {kycImageData ? (
                      <img
                        src={kycImageData}
                        alt="KYC Document Preview"
                        className="w-full h-40 object-contain rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div className="h-40 flex items-center justify-center text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                        No document selected yet
                      </div>
                    )}
                  </div>
                </div>
              </form>
            )}
          </section>
        )}

        {/* Availability Toggle, Emergency Service Toggle & Time-Slot Scheduler */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Live Search Visibility:{' '}
                <span className={isAvailable ? 'text-emerald-600' : 'text-slate-500 dark:text-slate-400'}>
                  {isAvailable ? 'Online & Accepting Bookings' : 'Offline (Hidden from Search)'}
                </span>
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {user?.isVerified
                  ? `Active Window: Available between ${formatHourLabel(
                      user?.availabilityStartHour ?? scheduleStartHour
                    )} - ${formatHourLabel(user?.availabilityEndHour ?? scheduleEndHour)} (${
                      (user?.availableTimeSlots || selectedSlots).length
                    } slots)`
                  : 'Pending Admin verification — you will appear in search once approved.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Emergency Service Toggle */}
              <button
                type="button"
                onClick={handleToggleEmergency}
                disabled={togglingEmergency}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition shadow-sm border ${
                  user?.isEmergencyAvailable
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                    : 'bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                }`}
              >
                <Zap className="w-4 h-4" />
                {user?.isEmergencyAvailable
                  ? 'Emergency Service: ON'
                  : 'Emergency Service: OFF'}
              </button>

              {/* Online/Offline Toggle */}
              <button
                type="button"
                onClick={handleToggleAvailability}
                disabled={togglingAvailability}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition shadow-sm ${
                  isAvailable
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Power className="w-4 h-4" />
                {isAvailable ? 'Available (Online)' : 'Offline'}
              </button>
            </div>
          </div>

          {/* Availability Calendar / Time-Slot Scheduler */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Availability Time-Slot Scheduler
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Available between</span>
                <select
                  value={scheduleStartHour}
                  onChange={(e) => handleWindowChange(e.target.value, scheduleEndHour)}
                  aria-label="Available Start Hour"
                  className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 font-semibold text-slate-700 dark:text-slate-300"
                >
                  <option value={9}>9 AM</option>
                  <option value={11}>11 AM</option>
                  <option value={14}>2 PM</option>
                  <option value={16}>4 PM</option>
                  <option value={18}>6 PM</option>
                </select>
                <span className="text-slate-400 dark:text-slate-500">-</span>
                <select
                  value={scheduleEndHour}
                  onChange={(e) => handleWindowChange(scheduleStartHour, e.target.value)}
                  aria-label="Available End Hour"
                  className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 font-semibold text-slate-700 dark:text-slate-300"
                >
                  <option value={13}>1 PM</option>
                  <option value={16}>4 PM</option>
                  <option value={18}>6 PM</option>
                  <option value={20}>8 PM</option>
                  <option value={24}>12 AM</option>
                </select>
                <button
                  type="button"
                  onClick={handleSaveSchedule}
                  disabled={savingSchedule}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition disabled:opacity-60"
                >
                  {savingSchedule ? 'Saving...' : 'Save Schedule'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {TIME_SLOT_DETAILS.map((slot) => {
                const active = selectedSlots.includes(slot.label);
                return (
                  <button
                    key={slot.label}
                    type="button"
                    onClick={() => toggleSlotSelection(slot.label)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Pro SaaS Upgrade Banner */}
        {user?.subscriptionTier !== 'Pro' ? (
          <div className="bg-gradient-to-r from-indigo-600 to-blue-600 rounded-2xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Crown className="w-4 h-4" />
                SkillBridge Pro Membership
              </div>
              <p className="text-sm mt-1 text-indigo-50">
                Free tier allows up to 3 services ({myServices.length}/3 used). Upgrade to{' '}
                <strong>Pro</strong> to rank #1 in search and list unlimited services!
              </p>
            </div>
            <button
              onClick={handleUpgradePro}
              disabled={upgradingPro}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold text-xs shadow-sm transition shrink-0"
            >
              {upgradingPro ? 'Upgrading...' : 'Upgrade to Pro'}
            </button>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs font-semibold flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-600" />
            SkillBridge Pro Active — Priority Search Ranking & Unlimited Services Enabled
          </div>
        )}

        {error && !serverDown && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
            {error}
          </div>
        )}

        {/* Stats Cards Row */}
        {!showTransactions && (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Briefcase className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Active Requests
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {activeRequestsCount}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-green-50 dark:bg-emerald-950/50 text-green-600 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Completed Jobs
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {completedJobs.length}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <IndianRupee className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Total Earnings
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                ₹{releasedEarnings}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Held in Escrow
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                ₹{escrowHeldTotal}
              </p>
            </div>
          </div>
        </section>
        )}

        {showTransactions && (
          <TransactionsSection role="provider" refreshTrigger={bookings} />
        )}

        {/* Main Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {showRequests && (
            <div className={`${showProfile ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-6`}>
              {/* Incoming Pending Requests */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Incoming Requests ({pendingRequests.length})
                  </h2>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-yellow-100 dark:bg-amber-950/70 text-yellow-800 dark:text-amber-300 border border-yellow-200 dark:border-amber-800/70">
                    Pending
                  </span>
                </div>

                {loadingBookings ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">Loading requests...</p>
                ) : pendingRequests.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                    No pending booking requests right now.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {pendingRequests.map((req) => (
                      <div
                        key={req._id}
                        className="p-5 rounded-xl border border-yellow-200 dark:border-amber-800/70 bg-yellow-50/40 dark:bg-amber-950/30 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                                  STATUS_STYLES[req.status]
                                }`}
                              >
                                {req.status}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                  ESCROW_STYLES[req.paymentStatus || 'Held_in_Escrow']
                                }`}
                              >
                                {req.paymentMethod || 'Online'} •{' '}
                                {(req.paymentStatus || 'Held_in_Escrow').replace(/_/g, ' ')}
                              </span>
                              <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                                {req.serviceCategory}
                              </span>
                              {(req.serviceType === 'Remote Support' ||
                                req.serviceCategory === 'Remote Support') && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                  <Video className="w-3 h-3" />
                                  Remote Video
                                </span>
                              )}
                              {req.customer?.trustScore !== undefined && (
                                <TrustScoreBadge score={req.customer.trustScore} compact />
                              )}
                            </div>
                            <h3 className="font-bold text-slate-900 dark:text-slate-100 mt-2 flex items-center gap-1.5">
                              <UserCheck className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                              {req.customer?.name || 'Customer'}
                            </h3>
                          </div>
                          <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                            ₹{req.totalPrice}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            {req.bookingDateKey || new Date(req.date).toLocaleDateString()} •{' '}
                            {req.timeSlot}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            {req.address}
                          </span>
                        </div>

                        {req.problemDescription && (
                          <p className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 rounded-lg p-2.5 border border-yellow-200/70 dark:border-amber-800/60">
                            <strong>Problem:</strong> {req.problemDescription}
                          </p>
                        )}

                        <div className="grid grid-cols-2 gap-3 pt-1">
                          <button
                            onClick={() => handleStatusUpdate(req._id, 'Accepted')}
                            disabled={updatingId === req._id}
                            className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-60"
                          >
                            <Check className="w-4 h-4" />
                            Accept
                          </button>
                          <button
                            onClick={() => {
                              setRejectTarget(req);
                              setRejectReason('');
                            }}
                            disabled={updatingId === req._id}
                            className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-60"
                          >
                            <X className="w-4 h-4" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active & Service History Jobs */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-4">
                  Active Jobs & Service History
                </h2>

                {bookings.filter((b) => b.status !== 'Pending').length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Accepted, in-progress, completed, or rejected jobs will appear here.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {bookings
                      .filter((b) => b.status !== 'Pending')
                      .map((job) => (
                        <div
                          key={job._id}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                                    STATUS_STYLES[job.status] || STATUS_STYLES.Pending
                                  }`}
                                >
                                  {job.status}
                                </span>
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                    ESCROW_STYLES[job.paymentStatus || 'Held_in_Escrow']
                                  }`}
                                >
                                  {job.paymentMethod || 'Online'} •{' '}
                                  {(job.paymentStatus || 'Held_in_Escrow').replace(/_/g, ' ')}
                                </span>
                                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  {job.serviceCategory}
                                </span>
                                {(job.serviceType === 'Remote Support' ||
                                  job.serviceCategory === 'Remote Support') && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                    <Video className="w-3 h-3" />
                                    Remote Video
                                  </span>
                                )}
                              </div>
                              <p className="font-semibold text-slate-900 dark:text-slate-100 mt-1.5">
                                {job.customer?.name} • ₹{job.totalPrice}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {job.bookingDateKey || new Date(job.date).toLocaleDateString()} •{' '}
                                {job.timeSlot} — {job.address}
                              </p>
                              {job.problemDescription && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                                  Problem: {job.problemDescription}
                                </p>
                              )}
                            </div>

                            {/* Actions by Status */}
                            <div className="flex flex-col sm:items-end gap-2 shrink-0">
                              {job.status === 'Accepted' && (
                                <>
                                  <a
                                    href={getGoogleMapsUrl(job)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition"
                                  >
                                    <Navigation className="w-3.5 h-3.5" />
                                    {t('getDirections')}
                                  </a>

                                  <div className="flex items-center gap-2">
                                    <div className="relative">
                                      <KeyRound className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-2.5" />
                                      <input
                                        type="text"
                                        maxLength={4}
                                        placeholder="4-digit code"
                                        value={startCodes[job._id] || ''}
                                        onChange={(e) =>
                                          setStartCodes((prev) => ({
                                            ...prev,
                                            [job._id]: e.target.value,
                                          }))
                                        }
                                        className="w-28 pl-8 pr-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                      />
                                    </div>
                                    <button
                                      onClick={() =>
                                        handleStatusUpdate(job._id, 'In Progress', {
                                          startCode: startCodes[job._id] || '',
                                        })
                                      }
                                      disabled={updatingId === job._id}
                                      className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shadow-sm transition"
                                    >
                                      Start Job
                                    </button>
                                  </div>
                                </>
                              )}

                              {job.status === 'In Progress' && (
                                <button
                                  onClick={() => handleStatusUpdate(job._id, 'Completed')}
                                  disabled={updatingId === job._id}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-semibold shadow-sm transition"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                  Mark Completed
                                </button>
                              )}

                              {job.status === 'Completed' &&
                                job.paymentMethod === 'Cash' &&
                                job.paymentStatus !== 'Paid' && (
                                  <button
                                    onClick={() => handleMarkCashReceived(job._id)}
                                    disabled={updatingId === job._id}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-60"
                                  >
                                    <Banknote className="w-4 h-4" />
                                    Mark as Cash Received
                                  </button>
                                )}

                              {(job.serviceType === 'Remote Support' ||
                                job.serviceCategory === 'Remote Support') &&
                                ['Accepted', 'In Progress'].includes(job.status) && (
                                  <button
                                    type="button"
                                    onClick={() => setVideoCallTarget(job)}
                                    data-testid="provider-start-video-btn"
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shadow-sm transition"
                                  >
                                    <Video className="w-4 h-4" />
                                    Start Video Call
                                  </button>
                                )}

                              {['Accepted', 'In Progress', 'Completed', 'Cancelled'].includes(
                                job.status
                              ) && (
                                <button
                                  type="button"
                                  onClick={() => setChatTarget(job)}
                                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
                                    ['Accepted', 'In Progress'].includes(job.status)
                                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 shadow-sm'
                                      : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                                  }`}
                                >
                                  <MessageSquare className="w-4 h-4" />
                                  <span>
                                    {['Accepted', 'In Progress'].includes(job.status)
                                      ? 'Message Customer'
                                      : 'Chat History'}
                                  </span>
                                  {unreadByBooking[job._id] > 0 && (
                                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                                      {unreadByBooking[job._id]}
                                    </span>
                                  )}
                                </button>
                              )}

                              {isInvoiceDownloadable(job) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    try {
                                      const fileName = generateInvoicePdf(job);
                                      toast.success(`Invoice downloaded: ${fileName}`);
                                    } catch (err) {
                                      toast.error(err.message || 'Unable to generate invoice.');
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold transition"
                                >
                                  <FileText className="w-4 h-4" />
                                  Download Invoice
                                </button>
                              )}
                            </div>
                          </div>

                          <StatusTimeline history={job.statusHistory} />
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Service Profile Form + Listed Services */}
          {showProfile && (
            <div className={`${showRequests ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-6`}>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">
                  Add / Update Service
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
                  {user?.subscriptionTier === 'Pro'
                    ? 'Pro Plan: List unlimited services.'
                    : `Free Plan: ${myServices.length}/3 services used.`}
                </p>

                {requireKycForServices && !isKycVerified && (
                  <div className="mb-4 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 space-y-2">
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      KYC Verification Required to List Services
                    </p>
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                      {currentKycStatus === 'Pending'
                        ? 'Your ID is awaiting Admin approval. Service creation unlocks right after KYC approval.'
                        : 'Submit your Aadhar/PAN/Voter ID in Identity Verification before adding services.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveSection('kyc')}
                      className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                    >
                      Open Identity Verification →
                    </button>
                  </div>
                )}

                <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Service Category
                    </label>
                    <select
                      value={profileForm.category}
                      onChange={(e) => {
                        setProfileForm((prev) => ({
                          ...prev,
                          category: e.target.value,
                        }));
                        setServiceErrors((prev) => ({ ...prev, category: '' }));
                      }}
                      className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                    >
                      {PROVIDER_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Price per Hour (₹)
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={profileForm.price}
                        onChange={(e) => {
                          setProfileForm((prev) => ({ ...prev, price: e.target.value }));
                          setServiceErrors((prev) => ({ ...prev, price: '' }));
                        }}
                        placeholder="499"
                        className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                      />
                      {serviceErrors.price && (
                        <p className="text-xs text-red-600 dark:text-rose-400 mt-1">{serviceErrors.price}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Experience (Yrs)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="60"
                        required
                        value={profileForm.experience}
                        onChange={(e) => {
                          setProfileForm((prev) => ({
                            ...prev,
                            experience: e.target.value,
                          }));
                          setServiceErrors((prev) => ({ ...prev, experience: '' }));
                        }}
                        placeholder="5"
                        className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                      />
                      {serviceErrors.experience && (
                        <p className="text-xs text-red-600 dark:text-rose-400 mt-1">
                          {serviceErrors.experience}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Service Description (Required)
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={profileForm.description}
                      onChange={(e) => {
                        setProfileForm((prev) => ({
                          ...prev,
                          description: e.target.value,
                        }));
                        setServiceErrors((prev) => ({ ...prev, description: '' }));
                      }}
                      placeholder="Describe your tools, certifications, and specialties (min 10 chars)..."
                      className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                    />
                    {serviceErrors.description && (
                      <p className="text-xs text-red-600 dark:text-rose-400 mt-1">
                        {serviceErrors.description}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-60"
                  >
                    {savingProfile ? 'Saving Service...' : 'Save Service Profile'}
                  </button>
                </form>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-3">
                <h3 className="font-bold text-slate-900 dark:text-slate-100">
                  Your Services ({myServices.length})
                </h3>
                {myServices.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No services listed yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {myServices.map((svc) => (
                      <div
                        key={svc._id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-start justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {svc.category} • ₹{svc.price}/hr
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                            {svc.description}
                          </p>
                        </div>
                        <button
                          onClick={() => handleDeleteService(svc._id)}
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 rounded-lg"
                          title="Delete service"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>

      <ChatWindow
        isOpen={Boolean(chatTarget)}
        onClose={() => setChatTarget(null)}
        booking={chatTarget}
        onMessagesRead={clearUnreadForBooking}
      />

      <VideoCall
        isOpen={Boolean(videoCallTarget)}
        onClose={() => setVideoCallTarget(null)}
        booking={videoCallTarget}
        onConsultationCompleted={(updatedBooking) => {
          setBookings((prev) =>
            prev.map((b) => (b._id === updatedBooking._id ? updatedBooking : b))
          );
        }}
      />

      {/* Reject Booking Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Reject Booking Request</h3>
              <button
                onClick={() => setRejectTarget(null)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Reason for Rejection (Required)
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g., Currently committed on another site at that time slot..."
                  className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={updatingId === rejectTarget._id}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60"
                >
                  {updatingId === rejectTarget._id ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
