import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Search,
  Calendar,
  MapPin,
  Clock,
  BadgeCheck,
  CalendarCheck,
  XCircle,
  LayoutDashboard,
  Star,
  Loader2,
  CheckCircle2,
  Crosshair,
  Map as MapIcon,
  Crown,
  ShieldCheck,
  KeyRound,
  X,
  Wallet,
  FileText,
  Zap,
  Sparkles,
  CalendarClock,
  MessageSquare,
  Video,
  Mic,
  Volume2,
  ShieldAlert,
  Activity,
  Users,
  Cpu,
  Bot,
} from 'lucide-react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import DashboardLayout from '../components/organisms/DashboardLayout';
import BookingModal from '../components/organisms/BookingModal';
import ReviewModal from '../components/organisms/ReviewModal';
import ProviderMap from '../components/organisms/ProviderMap';
import StatusTimeline from '../components/molecules/StatusTimeline';
import TransactionsSection from '../components/organisms/TransactionsSection';
import ChatWindow from '../components/organisms/ChatWindow';
import AiSmartCheck from '../components/organisms/AiSmartCheck';
import VideoCall from '../components/organisms/VideoCall';
import VoiceAssistantModal from '../components/organisms/VoiceAssistantModal';
import DisputeModal from '../components/organisms/DisputeModal';
import TrustScoreBadge from '../components/atoms/TrustScoreBadge';
import TierBadge from '../components/atoms/TierBadge';
import { BlockchainVerifiedBadge } from '../components/molecules/DidBadgeModal';
import RewardLevelCard from '../components/molecules/RewardLevelCard';
import PointsCelebration from '../components/atoms/PointsCelebration';
import HomeHealthWidget from '../components/organisms/HomeHealthWidget';
import CommunityDealsSection from '../components/organisms/CommunityDealsSection';
import CommunityDealModal from '../components/organisms/CommunityDealModal';
import SmartHomeSection from '../components/organisms/SmartHomeSection';
import SmartSuggestionsSection from '../components/organisms/SmartSuggestionsSection';
import AutopilotWidget from '../components/organisms/AutopilotWidget';
import ServerDownFallback from '../components/ServerDownFallback';
import { speakVoiceFeedback } from '../utils/voiceSpeech';
import {
  SERVICE_CATEGORIES,
  STATUS_STYLES,
  ESCROW_STYLES,
  formatHourLabel,
} from '../constants/categories';
import { isBackendUnavailableError } from '../utils/validators';
import {
  generateInvoicePdf,
  isInvoiceDownloadable,
} from '../utils/invoiceGenerator';

export default function CustomerDashboard() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const { socket } = useSocket();

  const initialCoords = user?.location?.coordinates || [81.3414, 21.22636];

  const [activeSection, setActiveSection] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [timeFilter, setTimeFilter] = useState('Any');
  const [emergencyOnly, setEmergencyOnly] = useState(false);
  const [mappedCategory, setMappedCategory] = useState(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceSummary, setVoiceSummary] = useState(null);
  const [quickBookingId, setQuickBookingId] = useState(null);
  const [radiusKm, setRadiusKm] = useState(25);
  const [useNearbyFilter, setUseNearbyFilter] = useState(true);
  const [centerCoords, setCenterCoords] = useState({
    lat: initialCoords[1],
    lng: initialCoords[0],
  });
  const [showMap, setShowMap] = useState(true);

  const [providers, setProviders] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loadingProviders, setLoadingProviders] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [error, setError] = useState('');

  const [bookingTarget, setBookingTarget] = useState(null);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [chatTarget, setChatTarget] = useState(null);
  const [videoCallTarget, setVideoCallTarget] = useState(null);
  const [disputeTarget, setDisputeTarget] = useState(null);
  const [groupDealTarget, setGroupDealTarget] = useState(null);
  const [dealsRefreshTrigger, setDealsRefreshTrigger] = useState(0);
  const [iotRefreshTrigger, setIotRefreshTrigger] = useState(0);
  const [earlyBirdCategory, setEarlyBirdCategory] = useState('');
  const [celebrationEvent, setCelebrationEvent] = useState(null);
  const [unreadByBooking, setUnreadByBooking] = useState({});

  const triggerPointsCelebration = useCallback((label, type = 'points') => {
    setCelebrationEvent({ id: Date.now(), label, type });
    setTimeout(() => setCelebrationEvent(null), 2600);
  }, []);

  const fetchProviders = useCallback(async () => {
    setLoadingProviders(true);
    setError('');
    setServerDown(false);
    try {
      const endpoint = useNearbyFilter
        ? '/bookings/providers/nearby'
        : `/bookings/providers/${encodeURIComponent(selectedCategory)}`;

      const { data } = await api.get(endpoint, {
        params: {
          lat: centerCoords.lat,
          lng: centerCoords.lng,
          ...(useNearbyFilter ? { radius: radiusKm, category: selectedCategory } : {}),
          ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
          ...(emergencyOnly ? { emergency: 'true' } : {}),
          ...(timeFilter !== 'Any' ? { time: timeFilter } : {}),
        },
      });
      setProviders(data.providers || []);
      setMappedCategory(data.mappedCategory || null);
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setServerDown(true);
      } else {
        setError(err.response?.data?.message || 'Unable to load verified providers.');
      }
    } finally {
      setLoadingProviders(false);
    }
  }, [
    useNearbyFilter,
    selectedCategory,
    searchTerm,
    emergencyOnly,
    timeFilter,
    radiusKm,
    centerCoords.lat,
    centerCoords.lng,
  ]);

  const fetchMyBookings = useCallback(async () => {
    setLoadingBookings(true);
    try {
      const [bookingsRes, unreadRes, profileRes] = await Promise.all([
        api.get('/bookings/my-bookings'),
        api.get('/chat/unread-counts').catch(() => ({ data: { unreadByBooking: {} } })),
        api.get('/auth/me').catch(() => null),
      ]);
      setBookings(bookingsRes.data.bookings || []);
      setUnreadByBooking(unreadRes.data?.unreadByBooking || {});
      if (profileRes?.data?.user && updateUser) {
        updateUser(profileRes.data.user);
      }
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setServerDown(true);
      } else {
        setError(err.response?.data?.message || 'Unable to load your bookings.');
      }
    } finally {
      setLoadingBookings(false);
    }
  }, [updateUser]);

  useEffect(() => {
    const timer = setTimeout(fetchProviders, 200);
    return () => clearTimeout(timer);
  }, [fetchProviders]);

  useEffect(() => {
    fetchMyBookings();
  }, [fetchMyBookings]);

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
        const senderName = incoming.senderId?.name || 'Provider';
        toast(`New message from ${senderName}`, { icon: '💬' });
      }
    };

    const handlePointsEarned = (payload) => {
      if (!payload?.pointsEarned) return;
      triggerPointsCelebration(`+${payload.pointsEarned} SkillPoints Earned!`, 'points');
      if (user && updateUser && typeof payload.totalPoints === 'number') {
        updateUser({ ...user, points: payload.totalPoints });
      }
    };

    const handleRouteRerouted = (payload) => {
      if (!payload?.bookingId) return;
      setBookings((prev) =>
        prev.map((b) =>
          b._id === payload.bookingId
            ? {
                ...b,
                estimatedArrivalAt: payload.estimatedArrivalAt,
                routeStopOrder: payload.routeStopOrder,
              }
            : b
        )
      );
      toast(`Route updated! New ETA: ${payload.etaFormatted || 'Soon'}`, { icon: '🚗' });
    };

    const handleIoTCriticalAlert = (payload) => {
      if (payload?.booking) {
        setBookings((prev) => {
          const exists = prev.some((b) => b._id === payload.booking._id);
          return exists ? prev : [payload.booking, ...prev];
        });
      }
      setIotRefreshTrigger((prev) => prev + 1);
      toast.error(payload?.message || 'Smart appliance critical alert received!', {
        duration: 6000,
      });
    };

    socket.on('status_update', handleStatusUpdate);
    socket.on('receive_message', handleIncomingChat);
    socket.on('points_earned', handlePointsEarned);
    socket.on('route_rerouted', handleRouteRerouted);
    socket.on('iot_critical_alert', handleIoTCriticalAlert);
    return () => {
      socket.off('status_update', handleStatusUpdate);
      socket.off('receive_message', handleIncomingChat);
      socket.off('points_earned', handlePointsEarned);
      socket.off('route_rerouted', handleRouteRerouted);
      socket.off('iot_critical_alert', handleIoTCriticalAlert);
    };
  }, [socket, user, updateUser, chatTarget?._id, triggerPointsCelebration]);

  const handleDetectMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCenterCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setUseNearbyFilter(true);
        toast.success('Updated map & nearby search to your GPS location!');
      },
      () => {
        toast.error('Unable to read GPS location. Using default city coordinates.');
      },
      { timeout: 6000 }
    );
  };

  const handleBookingCreated = (newBooking) => {
    setBookings((prev) => [newBooking, ...prev]);
  };

  const handleQuickBook = async (provider) => {
    setQuickBookingId(provider.serviceId || provider._id);
    try {
      const { data } = await api.post('/bookings/quick-book', {
        providerId: provider._id,
        serviceCategory: provider.category,
      });
      if (data.booking) {
        setBookings((prev) => [data.booking, ...prev]);
      }
      toast.success(data.message || 'Quick Book Confirmed!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Quick Book failed.';
      toast.error(msg);
      if (msg.toLowerCase().includes('profile')) {
        setBookingTarget(provider);
      }
    } finally {
      setQuickBookingId(null);
    }
  };

  const handleCancelSubmit = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (!cancelReason.trim() || cancelReason.trim().length < 3) {
      toast.error('Please enter a cancellation reason (min 3 chars).');
      return;
    }

    setCancelling(true);
    try {
      const { data } = await api.put(`/bookings/update-status/${cancelTarget._id}`, {
        status: 'Cancelled',
        reason: cancelReason.trim(),
      });
      setBookings((prev) =>
        prev.map((b) => (b._id === cancelTarget._id ? data.booking : b))
      );
      toast('Booking cancelled & Escrow refunded');
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not cancel booking.');
    } finally {
      setCancelling(false);
    }
  };

  const handleReleaseEscrow = async (bookingId) => {
    try {
      const { data } = await api.put(`/bookings/release-escrow/${bookingId}`);
      setBookings((prev) =>
        prev.map((b) => (b._id === bookingId ? data.booking : b))
      );
      if (data.pointsEarned > 0) {
        triggerPointsCelebration(`+${data.pointsEarned} SkillPoints Earned!`, 'points');
        if (user && updateUser) {
          updateUser({
            ...user,
            points: Number(user.points || 0) + Number(data.pointsEarned),
            xp: Number(user.xp || 0) + Number(data.pointsEarned),
          });
        }
      }
      toast.success(data.message || 'Escrow released to provider!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not release escrow.');
    }
  };

  const handleReviewed = (bookingId, reviewResponse) => {
    setBookings((prev) =>
      prev.map((b) => (b._id === bookingId ? { ...b, isReviewed: true } : b))
    );
    if (reviewResponse?.providerRating) {
      setProviders((prev) =>
        prev.map((p) =>
          p._id === reviewResponse.review.provider
            ? {
                ...p,
                averageRating: reviewResponse.providerRating.averageRating,
                totalReviews: reviewResponse.providerRating.totalReviews,
              }
            : p
        )
      );
    }
  };

  const navItems = [
    { id: 'all', label: t('navOverview'), icon: LayoutDashboard },
    { id: 'autopilot', label: 'SkillBridge Autopilot', icon: Bot },
    { id: 'smart-suggestions', label: 'Smart Suggestions', icon: Sparkles },
    { id: 'smart-home', label: 'My Smart Home', icon: Cpu },
    { id: 'community', label: 'Colony Deals', icon: Users },
    { id: 'home-health', label: 'My Home Health', icon: Activity },
    { id: 'ai-check', label: t('navAiCheck'), icon: Sparkles },
    { id: 'find', label: t('navMapProviders'), icon: Search },
    { id: 'bookings', label: `${t('myBookingsTitle')} (${bookings.length})`, icon: CalendarCheck },
    { id: 'transactions', label: t('navTransactions'), icon: Wallet },
  ];

  const showAutopilot = activeSection === 'all' || activeSection === 'autopilot';
  const showSmartSuggestions =
    activeSection === 'all' || activeSection === 'smart-suggestions';
  const showSmartHome = activeSection === 'all' || activeSection === 'smart-home';
  const showCommunity = activeSection === 'all' || activeSection === 'community';
  const showHomeHealth = activeSection === 'all' || activeSection === 'home-health';
  const showAiCheck = activeSection === 'all' || activeSection === 'ai-check';
  const showFind = activeSection === 'all' || activeSection === 'find';
  const showBookings = activeSection === 'all' || activeSection === 'bookings';
  const showTransactions = activeSection === 'transactions';

  const handleBookRecommendedPro = (category) => {
    setSelectedCategory(category || 'All');
    setSearchTerm('');
    setActiveSection('find');
    toast.success(`Filtered verified ${category} experts near you!`);
  };

  const handlePreventiveBook = async (appliance) => {
    const targetCategory = appliance?.category || 'Appliance Repair';
    setEarlyBirdCategory(targetCategory);
    setSelectedCategory(targetCategory);
    setSearchTerm('');

    const inListMatch = providers.find(
      (p) => p.category?.toLowerCase() === targetCategory.toLowerCase()
    );
    if (inListMatch) {
      setBookingTarget(inListMatch);
      toast.success(`10% Early Bird discount applied for ${appliance.label}!`);
      return;
    }

    try {
      const { data } = await api.get(`/bookings/providers/${encodeURIComponent(targetCategory)}`, {
        params: { lat: centerCoords.lat, lng: centerCoords.lng },
      });
      if (data.providers?.length > 0) {
        setBookingTarget(data.providers[0]);
        toast.success(`10% Early Bird discount applied for ${appliance.label}!`);
        return;
      }
    } catch {
      // Fallback to showing category list
    }

    setActiveSection('find');
    toast.success(`10% Early Bird discount active! Choose a ${targetCategory} expert below.`);
  };

  return (
    <DashboardLayout
      title={t('customerDashboardTitle')}
      subtitle={t('customerDashboardSubtitle')}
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
        {serverDown && (
          <ServerDownFallback
            onRetry={() => {
              fetchProviders();
              fetchMyBookings();
            }}
          />
        )}

        {error && !serverDown && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
            {error}
          </div>
        )}

        {/* Account Trust & SkillBridge Wallet Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-5 py-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <TrustScoreBadge score={user?.trustScore ?? 80} />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Completed jobs boost your Trust Score; Fraud Guard monitors bookings &amp; chats.
            </span>
          </div>
          <div
            data-testid="customer-wallet-pill"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs font-bold"
          >
            <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t('walletBalance')}: ₹{user?.walletBalance ?? 0}</span>
          </div>
        </div>

        <PointsCelebration event={celebrationEvent} />
        <RewardLevelCard user={user} />

        {/* Agentic AI Orchestrator: SkillBridge Autopilot */}
        {showAutopilot && !showTransactions && (
          <AutopilotWidget
            onBooked={() => {
              fetchMyBookings();
            }}
          />
        )}

        {/* AI/ML Recommendation Engine: Personalized Smart Suggestions & Redis 24h Trends */}
        {showSmartSuggestions && !showTransactions && (
          <SmartSuggestionsSection
            refreshTrigger={bookings.length}
            onSelectCategory={(cat) => {
              setSelectedCategory(cat);
              setActiveSection('find');
            }}
            onSelectProvider={(matched) =>
              setBookingTarget(providers.find((p) => p._id === matched._id) || matched)
            }
          />
        )}

        {/* IoT Smart Home Integration: My Smart Home + Chart.js Usage vs Health */}
        {showSmartHome && !showTransactions && (
          <SmartHomeSection
            refreshTrigger={iotRefreshTrigger}
            onZeroClickBooking={() => {
              fetchMyBookings();
            }}
          />
        )}

        {/* Predictive Maintenance: My Home Health Widget */}
        {showHomeHealth && !showTransactions && (
          <HomeHealthWidget onPreventiveBook={handlePreventiveBook} />
        )}

        {/* Group Booking & Neighborhood Discount: Happening in Your Colony */}
        {showCommunity && !showTransactions && (
          <CommunityDealsSection
            centerCoords={centerCoords}
            refreshTrigger={dealsRefreshTrigger}
            onJoinedDeal={() => {
              fetchMyBookings();
              triggerPointsCelebration('+5 SkillPoints Joined Deal!', 'points');
            }}
          />
        )}

        {/* Section 0: AI Photo Diagnosis Hub ("AI Smart Check") */}
        {showAiCheck && !showTransactions && (
          <AiSmartCheck onBookRecommended={handleBookRecommendedPro} />
        )}

        {/* Section 1: Search, Radius, Map & Providers */}
        {showFind && (
          <section className="space-y-5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 me-2">
                    {t('findNearbyTitle')}
                  </h2>
                  <button
                    type="button"
                    onClick={handleDetectMyLocation}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 px-3 py-1.5 rounded-xl transition"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    {t('detectLocation')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMap((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-1.5 rounded-xl transition"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    {showMap ? t('hideMap') : t('showMap')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmergencyOnly((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition ${
                      emergencyOnly
                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                        : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {emergencyOnly ? t('emergencyFilterOn') : t('emergencyFilter')}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <select
                    data-testid="time-window-filter"
                    value={timeFilter}
                    onChange={(e) => setTimeFilter(e.target.value)}
                    className="px-3 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                  >
                    <option value="Any">{t('anyTime')}</option>
                    <option value="Morning">{t('morning')}</option>
                    <option value="Afternoon">{t('afternoon')}</option>
                    <option value="Evening">{t('evening')}</option>
                    <option value="Night">{t('nightAvailable')}</option>
                  </select>

                  <select
                    value={useNearbyFilter ? String(radiusKm) : 'all'}
                    onChange={(e) => {
                      if (e.target.value === 'all') {
                        setUseNearbyFilter(false);
                      } else {
                        setRadiusKm(Number(e.target.value));
                        setUseNearbyFilter(true);
                      }
                    }}
                    className="px-3 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                  >
                    <option value="5">Within 5 km</option>
                    <option value="10">Within 10 km</option>
                    <option value="25">Within 25 km</option>
                    <option value="50">Within 50 km</option>
                    <option value="all">All Distances</option>
                  </select>

                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute start-3.5 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder={t('smartSearchPlaceholder')}
                      className="w-full ps-10 pe-11 py-2 text-sm border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500 transition"
                    />
                    <button
                      type="button"
                      data-testid="voice-mic-btn"
                      onClick={() => setVoiceModalOpen(true)}
                      title="AI Voice Search (Hindi / English)"
                      className="absolute end-2 top-1.5 p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white transition"
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {voiceSummary && (
                <div
                  data-testid="customer-voice-banner"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2.5 rounded-xl"
                >
                  <div className="flex items-start gap-2">
                    <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">AI Voice:</span> &ldquo;{voiceSummary.replyText}&rdquo;
                      <span className="ml-2 text-[11px] opacity-80">
                        ({voiceSummary.intent?.category || 'All'}
                        {voiceSummary.intent?.time && voiceSummary.intent.time !== 'Any'
                          ? ` • ${voiceSummary.intent.time}`
                          : ''}
                        )
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        speakVoiceFeedback(voiceSummary.replyText, {
                          lang: voiceSummary.speechLang || 'en-IN',
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition"
                    >
                      Speak
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceSummary(null);
                        setSelectedCategory('All');
                        setTimeFilter('Any');
                        setEmergencyOnly(false);
                        setSearchTerm('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {searchTerm.trim() && mappedCategory && (
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-3.5 py-2 rounded-xl">
                  <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>
                    Smart Category Match: &ldquo;{searchTerm.trim()}&rdquo; &rarr;{' '}
                    <strong>{mappedCategory}</strong>
                  </span>
                </div>
              )}

              {/* Horizontal Category Filter */}
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {SERVICE_CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const active = selectedCategory === cat.name;
                  return (
                    <button
                      key={cat.name}
                      onClick={() => setSelectedCategory(cat.name)}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition shrink-0 ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:border-indigo-200 hover:text-indigo-700 dark:hover:text-indigo-300'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{t(`categories.${cat.name}`, { defaultValue: cat.name })}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Leaflet Map */}
            {showMap && !serverDown && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    {t('nearbyMap')}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Click a pin to view profile or book
                  </span>
                </div>
                <ProviderMap
                  center={centerCoords}
                  providers={providers}
                  onSelectProvider={(prov) => setBookingTarget(prov)}
                />
              </div>
            )}

            {/* Provider List */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {selectedCategory === 'All'
                    ? t('verifiedProviders')
                    : `${t('verifiedProviders')} — ${t(`categories.${selectedCategory}`, {
                        defaultValue: selectedCategory,
                      })}`}
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {providers.length} {t('available')}
                </span>
              </div>

              {loadingProviders ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 flex flex-col items-center justify-center gap-3 shadow-sm">
                  <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin" />
                  <p className="text-sm text-slate-500 dark:text-slate-400">Searching nearby verified providers...</p>
                </div>
              ) : providers.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center shadow-sm">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    No available providers found in this category or radius
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Try expanding the radius filter or selecting another category.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {providers.map((provider) => (
                    <div
                      key={provider.serviceId || provider._id}
                      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 mb-3">
                          {provider.isEmergencyAvailable && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 px-2.5 py-0.5 rounded-full">
                              <Zap className="w-3 h-3" />
                              Emergency
                            </span>
                          )}
                          {provider.subscriptionTier === 'Pro' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-full">
                              <Crown className="w-3 h-3" />
                              {t('proMember')}
                            </span>
                          )}
                          {provider.isIdentityVerified && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70 px-2 py-0.5 rounded-full">
                              <BadgeCheck className="w-3 h-3 text-sky-500" />
                              {t('identityVerified')}
                            </span>
                          )}
                          <TrustScoreBadge score={provider.trustScore ?? 80} compact />
                          <TierBadge badge={provider.badge || 'Bronze'} compact />
                          <BlockchainVerifiedBadge provider={provider} compact />
                        </div>

                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0 overflow-hidden">
                              {provider.profileImage ? (
                                <img
                                  src={provider.profileImage}
                                  alt={provider.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                provider.name?.charAt(0)?.toUpperCase()
                              )}
                            </div>
                            <div>
                              <div className="flex items-center gap-1">
                                <Link
                                  to={`/providers/${provider._id}`}
                                  className="font-bold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 text-base transition"
                                >
                                  {provider.name}
                                </Link>
                                {provider.isIdentityVerified && (
                                  <BadgeCheck
                                    className="w-4 h-4 text-sky-500 shrink-0"
                                    title="Identity Verified (Blue Tick)"
                                  />
                                )}
                              </div>
                              <span className="inline-block text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded mt-0.5">
                                {t(`categories.${provider.category}`, {
                                  defaultValue: provider.category,
                                })}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="block text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-semibold">
                              {t('startingFrom')}
                            </span>
                            <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                              ₹{provider.price}
                            </p>
                          </div>
                        </div>

                        <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 line-clamp-2">
                          {provider.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-4">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {provider.totalReviews > 0
                              ? `${provider.averageRating.toFixed(1)} (${provider.totalReviews})`
                              : 'No reviews yet'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            {provider.experience} yrs exp
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            {formatHourLabel(provider.availabilityStartHour ?? 9)} -{' '}
                            {formatHourLabel(provider.availabilityEndHour ?? 18)}
                          </span>
                          {provider.distanceKm !== null &&
                            provider.distanceKm !== undefined && (
                              <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400">
                                <MapPin className="w-3.5 h-3.5" />
                                {provider.distanceKm} {t('away')}
                              </span>
                            )}
                        </div>
                      </div>

                      <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2">
                        <Link
                          to={`/providers/${provider._id}`}
                          className="py-2 px-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center justify-center transition"
                        >
                          {t('viewProfile')}
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleQuickBook(provider)}
                          disabled={quickBookingId === (provider.serviceId || provider._id)}
                          title="Book in 1 click using your saved Profile address & phone"
                          className="py-2 px-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm flex items-center justify-center gap-1 transition disabled:opacity-60"
                        >
                          <Zap className="w-3.5 h-3.5 shrink-0" />
                          {quickBookingId === (provider.serviceId || provider._id)
                            ? 'Booking...'
                            : t('quickBook')}
                        </button>
                        <button
                          onClick={() => setBookingTarget(provider)}
                          className="py-2 px-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
                        >
                          {t('bookNow')}
                        </button>
                      </div>
                      <button
                        type="button"
                        data-testid="start-community-deal-btn"
                        onClick={() => setGroupDealTarget(provider)}
                        className="mt-2 w-full py-1.5 px-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Start Community Deal (Up to 30% Off)
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Section 2: My Bookings (4-Digit Start Code, Timeline, Cancel with Reason, Escrow, Review) */}
        {showBookings && (
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('myBookingsTitle')} ({bookings.length})
              </h2>
            </div>

            {loadingBookings ? (
              <div className="p-8 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400 animate-spin" />
                Loading your bookings...
              </div>
            ) : bookings.length === 0 ? (
              <div className="p-12 flex flex-col items-center justify-center text-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Calendar className="w-6 h-6" />
                </div>
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No bookings yet. Start by searching for a service!
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {bookings.map((booking) => (
                  <div key={booking._id} className="p-5 sm:p-6 space-y-3">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                              STATUS_STYLES[booking.status] || STATUS_STYLES.Pending
                            }`}
                          >
                            {t(`statuses.${booking.status}`, { defaultValue: booking.status })}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              ESCROW_STYLES[booking.paymentStatus || 'Held_in_Escrow']
                            }`}
                          >
                            {booking.paymentMethod || 'Online'} •{' '}
                            {(booking.paymentStatus || 'Held_in_Escrow').replace(/_/g, ' ')}
                          </span>
                          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                            {booking.serviceCategory} •{' '}
                            {booking.billingMode === 'Per_Minute' && booking.status !== 'Completed'
                              ? `₹${booking.ratePerMinute || 15}/min`
                              : `₹${booking.totalPrice}`}
                          </span>
                          {(booking.serviceType === 'Remote Support' ||
                            booking.serviceCategory === 'Remote Support') && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                              <Video className="w-3 h-3" />
                              Remote Video
                            </span>
                          )}
                          {booking.pointsEarned > 0 && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              +{booking.pointsEarned} SkillPoints
                            </span>
                          )}
                          {booking.pointsDiscountInr > 0 && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              Saved ₹{booking.pointsDiscountInr}
                            </span>
                          )}
                          {booking.status === 'Accepted' && booking.estimatedArrivalAt && (
                            <span
                              data-testid="booking-eta-pill"
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800"
                            >
                              <Clock className="w-3 h-3" />
                              ETA:{' '}
                              {new Date(booking.estimatedArrivalAt).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                                hour12: true,
                              })}
                              {booking.routeStopOrder ? ` (Stop #${booking.routeStopOrder})` : ''}
                            </span>
                          )}
                        </div>

                        <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">
                          Provider:{' '}
                          <Link
                            to={`/providers/${booking.provider?._id}`}
                            className="text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            {booking.provider?.name || 'Provider'}
                          </Link>
                        </h3>

                        <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            {booking.bookingDateKey || new Date(booking.date).toLocaleDateString()} •{' '}
                            {booking.timeSlot}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            {booking.address}
                          </span>
                        </div>

                        {booking.problemDescription && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 rounded-lg px-3 py-2">
                            <strong>Problem:</strong> {booking.problemDescription}
                          </p>
                        )}

                        {/* 4-Digit Start Code shown ONLY to Customer when Accepted */}
                        {booking.status === 'Accepted' && booking.startCode && (
                          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 text-xs font-semibold">
                            <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                            <span>
                              Start Code:{' '}
                              <strong className="text-base tracking-widest text-indigo-700 dark:text-indigo-300">
                                {booking.startCode}
                              </strong>{' '}
                              (Share with provider to begin work)
                            </span>
                          </div>
                        )}

                        {booking.status === 'Rejected' && booking.rejectionReason && (
                          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                            <strong>Rejection Reason:</strong> {booking.rejectionReason}
                          </p>
                        )}

                        {booking.status === 'Cancelled' && booking.cancellationReason && (
                          <p className="text-xs text-red-700 dark:text-rose-300 bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                            <strong>Cancellation Reason:</strong> {booking.cancellationReason}
                          </p>
                        )}

                        {booking.dispute?.isDisputed && (
                          <div
                            data-testid="booking-dispute-status"
                            className="text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 rounded-xl px-3.5 py-2.5 space-y-1"
                          >
                            <div className="flex flex-wrap items-center gap-2 font-bold">
                              <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                              <span>
                                Dispute Status:{' '}
                                {booking.dispute.status === 'Open'
                                  ? 'Under AI & Admin Review'
                                  : booking.dispute.status === 'Resolved_Customer'
                                  ? `Resolved in Your Favor (₹${booking.dispute.refundAmount || booking.totalPrice} Refunded to Wallet)`
                                  : booking.dispute.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                            {booking.dispute.aiSummary?.summary && (
                              <p className="text-[11px] opacity-90">
                                <strong>AI Case Summary:</strong> {booking.dispute.aiSummary.summary}
                              </p>
                            )}
                            {booking.dispute.resolutionNote && (
                              <p className="text-[11px] font-semibold">
                                <strong>Admin Decision:</strong> {booking.dispute.resolutionNote}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {['Pending', 'Accepted'].includes(booking.status) && (
                          <button
                            onClick={() => {
                              setCancelTarget(booking);
                              setCancelReason('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-rose-400 bg-red-50 dark:bg-rose-950/50 hover:bg-red-100 dark:hover:bg-rose-900/50 rounded-xl transition"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        )}

                        {booking.status === 'Completed' &&
                          booking.paymentMethod !== 'Cash' &&
                          booking.paymentStatus === 'Held_in_Escrow' && (
                            <button
                              onClick={() => handleReleaseEscrow(booking._id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm transition"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              {t('jobSatisfied')}
                            </button>
                          )}

                        {booking.smartContractPayout?.executed && (
                          <span
                            data-testid="smart-contract-payout-badge"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl"
                            title={`Tx: ${booking.smartContractPayout.txHash}`}
                          >
                            Smart Contract Settled • Block #{booking.smartContractPayout.blockIndex}
                          </span>
                        )}

                        {booking.status === 'Completed' && !booking.isReviewed && (
                          <button
                            onClick={() => setReviewTarget(booking)}
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition"
                          >
                            <Star className="w-3.5 h-3.5" />
                            {t('rateService')}
                          </button>
                        )}

                        {booking.status === 'Completed' && booking.isReviewed && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 dark:text-emerald-300 bg-green-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-xl">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Rated
                          </span>
                        )}

                        {['In Progress', 'Completed'].includes(booking.status) &&
                          !booking.dispute?.isDisputed && (
                            <button
                              type="button"
                              data-testid="dispute-job-btn"
                              onClick={() => setDisputeTarget(booking)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/70 rounded-xl transition"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              {t('disputeJob')}
                            </button>
                          )}

                        {(booking.serviceType === 'Remote Support' ||
                          booking.serviceCategory === 'Remote Support') &&
                          ['Accepted', 'In Progress'].includes(booking.status) && (
                            <button
                              type="button"
                              disabled={booking.provider?.isAvailable === false}
                              onClick={() => setVideoCallTarget(booking)}
                              data-testid="join-video-call-btn"
                              title={
                                booking.provider?.isAvailable === false
                                  ? 'Provider is currently offline'
                                  : 'Join live WebRTC consultation'
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-white bg-purple-600 hover:bg-purple-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed shadow-sm transition"
                            >
                              <Video className="w-3.5 h-3.5" />
                              {booking.provider?.isAvailable === false
                                ? `${t('joinVideoCall')} (Offline)`
                                : t('joinVideoCall')}
                            </button>
                          )}

                        {['Accepted', 'In Progress', 'Completed', 'Cancelled'].includes(
                          booking.status
                        ) && (
                          <button
                            type="button"
                            onClick={() => setChatTarget(booking)}
                            className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition ${
                              ['Accepted', 'In Progress'].includes(booking.status)
                                ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border-indigo-200 dark:border-indigo-800'
                                : 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>
                              {['Accepted', 'In Progress'].includes(booking.status)
                                ? t('messageProvider')
                                : t('chatHistory')}
                            </span>
                            {unreadByBooking[booking._id] > 0 && (
                              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                                {unreadByBooking[booking._id]}
                              </span>
                            )}
                          </button>
                        )}

                        {isInvoiceDownloadable(booking) && (
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                const fileName = generateInvoicePdf(booking);
                                toast.success(`Invoice downloaded: ${fileName}`);
                              } catch (err) {
                                toast.error(err.message || 'Unable to generate invoice.');
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-xl border border-indigo-200 dark:border-indigo-800 transition"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Download Invoice
                          </button>
                        )}
                      </div>
                    </div>

                    <StatusTimeline history={booking.statusHistory} />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Section 3: Transactions & PDF Invoices */}
        {showTransactions && (
          <TransactionsSection role="customer" refreshTrigger={bookings} />
        )}
      </motion.div>

      <BookingModal
        isOpen={Boolean(bookingTarget)}
        onClose={() => setBookingTarget(null)}
        provider={bookingTarget}
        isEarlyBirdEligible={
          Boolean(earlyBirdCategory) &&
          bookingTarget?.category?.toLowerCase() === earlyBirdCategory.toLowerCase()
        }
        onBooked={(newBooking) => {
          setEarlyBirdCategory('');
          handleBookingCreated(newBooking);
        }}
      />

      <ReviewModal
        isOpen={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        booking={reviewTarget}
        onReviewed={handleReviewed}
      />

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

      <DisputeModal
        isOpen={Boolean(disputeTarget)}
        onClose={() => setDisputeTarget(null)}
        booking={disputeTarget}
        onDisputeSubmitted={(updatedBooking) => {
          setBookings((prev) =>
            prev.map((b) => (b._id === updatedBooking._id ? updatedBooking : b))
          );
        }}
      />

      <CommunityDealModal
        isOpen={Boolean(groupDealTarget)}
        onClose={() => setGroupDealTarget(null)}
        provider={groupDealTarget}
        onDealCreated={(resData) => {
          setDealsRefreshTrigger((prev) => prev + 1);
          fetchMyBookings();
          if (resData?.leaderPointsEarned) {
            triggerPointsCelebration(
              `+${resData.leaderPointsEarned} Community Leader SkillPoints!`,
              'points'
            );
          }
        }}
      />

      {/* Cancel Booking Reason Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Cancel Booking</h3>
              <button
                onClick={() => setCancelTarget(null)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCancelSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Reason for Cancellation (Required)
                </label>
                <textarea
                  rows={3}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g., Need to reschedule to next weekend..."
                  className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800"
                >
                  Keep Booking
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60"
                >
                  {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* AI Voice Assistant Modal (Web Speech API + Waveform + TTS) */}
      <VoiceAssistantModal
        isOpen={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        onApplyVoiceResult={(data) => {
          const intent = data?.intent || {};
          if (intent.action === 'Clear') {
            setSelectedCategory('All');
            setTimeFilter('Any');
            setEmergencyOnly(false);
            setSearchTerm('');
            setVoiceSummary(null);
            return;
          }

          setActiveSection('all');
          setSelectedCategory(intent.category || 'All');
          setTimeFilter(intent.time || 'Any');
          setEmergencyOnly(Boolean(intent.emergency));
          setSearchTerm(intent.providerName ? intent.providerName : '');
          setVoiceSummary({
            command: data.command,
            replyText: data.replyText,
            speechLang: data.speechLang,
            intent,
          });

          if (intent.action === 'Book' && providers.length > 0) {
            const matchByName = intent.providerName
              ? providers.find((p) =>
                  p.name?.toLowerCase().includes(intent.providerName.toLowerCase())
                )
              : null;
            const matchByCategory =
              intent.category && intent.category !== 'All'
                ? providers.find(
                    (p) => p.category?.toLowerCase() === intent.category.toLowerCase()
                  )
                : providers[0];
            const target = matchByName || matchByCategory;
            if (target) {
              setBookingTarget(target);
              setVoiceModalOpen(false);
            }
          }
        }}
      />
    </DashboardLayout>
  );
}
