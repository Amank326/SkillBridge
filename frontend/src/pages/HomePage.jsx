import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  Search,
  CalendarCheck,
  ArrowRight,
  Star,
  MapPin,
  Clock,
  BadgeCheck,
  Loader2,
  CheckCircle2,
  Sparkles,
  Crown,
  Zap,
  Mic,
  Volume2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import Navbar from '../components/organisms/Navbar';
import ServerDownFallback from '../components/ServerDownFallback';
import VoiceAssistantModal from '../components/organisms/VoiceAssistantModal';
import TierBadge from '../components/atoms/TierBadge';
import { speakVoiceFeedback } from '../utils/voiceSpeech';
import { useAuth } from '../context/AuthContext';
import { getDashboardByRole } from '../components/ProtectedRoute';
import { SERVICE_CATEGORIES } from '../constants/categories';
import { isBackendUnavailableError } from '../utils/validators';
import api from '../api/axios';

export default function HomePage() {
  const { t } = useTranslation();
  const { isAuthenticated, role, user } = useAuth();
  const navigate = useNavigate();

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [timeFilter, setTimeFilter] = useState('Any');
  const [emergencyOnly, setEmergencyOnly] = useState(false);
  const [mappedCategory, setMappedCategory] = useState(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceSummary, setVoiceSummary] = useState(null);
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serverDown, setServerDown] = useState(false);

  const userCoords = user?.location?.coordinates || [81.3414, 21.22636];

  const fetchProviders = useCallback(async () => {
    setLoading(true);
    setServerDown(false);
    try {
      const { data } = await api.get(
        `/bookings/providers/${encodeURIComponent(selectedCategory)}`,
        {
          params: {
            lat: userCoords[1],
            lng: userCoords[0],
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(emergencyOnly ? { emergency: 'true' } : {}),
            ...(timeFilter !== 'Any' ? { time: timeFilter } : {}),
          },
        }
      );
      setProviders(data.providers || []);
      setMappedCategory(data.mappedCategory || null);
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setServerDown(true);
      }
      setProviders([]);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, searchTerm, emergencyOnly, timeFilter, userCoords[0], userCoords[1]]);

  useEffect(() => {
    const timer = setTimeout(fetchProviders, 200);
    return () => clearTimeout(timer);
  }, [fetchProviders]);

  const handleCategorySelect = (categoryName) => {
    setSelectedCategory(categoryName);
    document
      .getElementById('verified-providers')
      ?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleBookNow = () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    navigate(getDashboardByRole(role));
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1">
        {/* SECTION 1: Hero (Welcome + Real-Time Search) */}
        <section className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 text-center"
          >
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900 mb-5">
              <ShieldCheck className="w-3.5 h-3.5" />
              {t('brandTagline')}
            </span>
            <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight max-w-3xl mx-auto leading-tight">
              {t('heroTitleStart')}{' '}
              <span className="text-indigo-600 dark:text-indigo-400">SkillBridge</span>
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
              {t('heroSubtitle')}
            </p>

            {/* Real-Time Smart Search Bar + AI Voice Mic + Emergency Toggle */}
            <div className="mt-8 max-w-xl mx-auto space-y-3">
              <div className="relative">
                <Search className="w-5 h-5 text-slate-400 dark:text-slate-500 absolute start-4 top-3.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="w-full ps-12 pe-14 py-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-sm text-slate-900 dark:text-slate-100 shadow-sm focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500 transition"
                />
                <button
                  type="button"
                  data-testid="home-voice-mic-btn"
                  onClick={() => setVoiceModalOpen(true)}
                  title="Search by Voice (Hindi / English)"
                  className="absolute end-2.5 top-2 p-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition"
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setEmergencyOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full border transition ${
                    emergencyOnly
                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                      : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  {emergencyOnly ? 'Emergency Service Only: ON' : 'Urgent / Emergency Filter'}
                </button>

                {timeFilter !== 'Any' && (
                  <button
                    type="button"
                    onClick={() => setTimeFilter('Any')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 px-3 py-1.5 rounded-full"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Time: {timeFilter} ×
                  </button>
                )}

                {searchTerm.trim() && mappedCategory && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-3 py-1.5 rounded-full">
                    <Sparkles className="w-3.5 h-3.5" />
                    Smart Match: &ldquo;{searchTerm.trim()}&rdquo; &rarr; {mappedCategory}
                  </span>
                )}
              </div>

              {voiceSummary && (
                <div className="flex items-center justify-between gap-2 text-left text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-4 py-2.5 rounded-xl">
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{voiceSummary.replyText}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      speakVoiceFeedback(voiceSummary.replyText, {
                        lang: voiceSummary.speechLang || 'en-IN',
                      })
                    }
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
                  >
                    Replay
                  </button>
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {isAuthenticated ? (
                <Link
                  to={getDashboardByRole(role)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 shadow-sm transition"
                >
                  {t('goToDashboard')}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/signup"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 shadow-sm transition"
                  >
                    {t('getStarted')}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-sm hover:bg-slate-50 dark:hover:bg-slate-800/70 transition"
                  >
                    {t('loginAccount')}
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        </section>

        {/* SECTION 2: Categories Grid + Verified Provider Results */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-10">
          <div>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {t('exploreCategories')}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {t('exploreCategoriesSub')}
                </p>
              </div>
              {selectedCategory !== 'All' && (
                <button
                  onClick={() => setSelectedCategory('All')}
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  {t('showAllCategories')}
                </button>
              )}
            </div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.05 }}
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-9 gap-3"
            >
              {SERVICE_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = selectedCategory === cat.name;
                return (
                  <button
                    key={cat.name}
                    onClick={() => handleCategorySelect(cat.name)}
                    className={`p-4 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-2 shadow-sm ${
                      active
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-300 hover:text-indigo-600 dark:hover:text-indigo-400'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-semibold leading-tight">
                      {t(`categories.${cat.name}`, { defaultValue: cat.name })}
                    </span>
                  </button>
                );
              })}
            </motion.div>
          </div>

          {/* Verified Providers Grid */}
          <div id="verified-providers">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {selectedCategory === 'All'
                  ? t('verifiedProviders')
                  : `${t('verifiedProviders')} — ${t(`categories.${selectedCategory}`, {
                      defaultValue: selectedCategory,
                    })}`}
              </h3>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {providers.length} verified result{providers.length === 1 ? '' : 's'}
              </span>
            </div>

            {serverDown ? (
              <ServerDownFallback onRetry={fetchProviders} />
            ) : loading ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 flex flex-col items-center justify-center gap-3 shadow-sm">
                <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin" />
                <p className="text-sm text-slate-500 dark:text-slate-400">Loading verified providers...</p>
              </div>
            ) : providers.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-sm">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  No providers found in this category
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Try another search keyword or wait for new providers to be approved by Admin.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {providers.map((provider) => (
                  <div
                    key={provider.serviceId || provider._id}
                    className={`bg-white dark:bg-slate-900 rounded-2xl border p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between ${
                      provider.isTopMatch
                        ? 'border-indigo-300 ring-1 ring-indigo-100'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      {/* Verified & Pro Badges (Only real DB-backed badges) */}
                      <div className="flex flex-wrap items-center gap-1.5 mb-3">
                        {provider.isEmergencyAvailable && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 px-2.5 py-0.5 rounded-full">
                            <Zap className="w-3 h-3" />
                            {t('emergencyTag')}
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
                        <TierBadge badge={provider.badge || 'Bronze'} compact />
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
                                className="font-bold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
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
                        {provider.distanceKm !== null &&
                          provider.distanceKm !== undefined && (
                            <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400">
                              <MapPin className="w-3.5 h-3.5" />
                              {provider.distanceKm} {t('away')}
                            </span>
                          )}
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-2.5">
                      <Link
                        to={`/providers/${provider._id}`}
                        className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300 text-sm font-semibold text-center transition"
                      >
                        {t('viewProfile')}
                      </Link>
                      <button
                        onClick={handleBookNow}
                        className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition"
                      >
                        {t('bookNow')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 3: How It Works / Why Choose Us */}
        <section className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
                {t('howItWorksTitle')}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
                {t('howItWorksSub')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-slate-50 dark:bg-slate-950 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-sm">
                <Search className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mb-3" />
                <h3 className="font-bold text-slate-900 dark:text-slate-100">1. AI Nearby Matching</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                  Find verified specialists within your radius ranked by proximity and AI
                  Success Score.
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-950 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-sm">
                <CalendarCheck className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mb-3" />
                <h3 className="font-bold text-slate-900 dark:text-slate-100">2. Escrow-Safe Booking</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                  Funds stay safely locked in Escrow until you confirm satisfaction upon job
                  completion.
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-950 p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-sm">
                <CheckCircle2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mb-3" />
                <h3 className="font-bold text-slate-900 dark:text-slate-100">3. Rate & Verify Quality</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                  Blue-tick ID verification and authentic post-job reviews protect both sides.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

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
        }}
      />
    </div>
  );
}
