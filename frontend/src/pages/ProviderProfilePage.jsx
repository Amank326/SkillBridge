import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  MapPin,
  Star,
  Clock,
  CalendarPlus,
  MessageSquare,
  Loader2,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/organisms/Navbar';
import BookingModal from '../components/organisms/BookingModal';
import TierBadge from '../components/atoms/TierBadge';
import TrustScoreBadge from '../components/atoms/TrustScoreBadge';
import { BlockchainVerifiedBadge } from '../components/molecules/DidBadgeModal';

export default function ProviderProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

  const [provider, setProvider] = useState(null);
  const [services, setServices] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [distanceKm, setDistanceKm] = useState(null);
  const [startingPrice, setStartingPrice] = useState(null);
  const [maxExperience, setMaxExperience] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedService, setSelectedService] = useState(null);

  const userCoords = user?.location?.coordinates || [81.3414, 21.22636];

  useEffect(() => {
    const fetchProfile = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get(`/bookings/provider-profile/${id}`, {
          params: { lat: userCoords[1], lng: userCoords[0] },
        });
        setProvider(data.provider);
        setServices(data.services || []);
        setReviews(data.reviews || []);
        setDistanceKm(data.distanceKm);
        setStartingPrice(data.startingPrice);
        setMaxExperience(data.maxExperience || 0);
      } catch (err) {
        setError(err.response?.data?.message || 'Unable to load provider profile.');
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [id]);

  const handleBookNow = (svc) => {
    if (!isAuthenticated) {
      toast('Please log in as a Customer to book this service.');
      navigate('/login');
      return;
    }
    if (user?.role !== 'customer') {
      toast.error('Only Customer accounts can book services.');
      return;
    }
    setSelectedService(svc);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-8 w-full">
        <Link
          to={user?.role === 'customer' ? '/customer/dashboard' : '/'}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Providers
        </Link>

        {loading ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 flex flex-col items-center justify-center gap-3 shadow-sm">
            <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Loading provider profile...</p>
          </div>
        ) : error ? (
          <div className="bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 rounded-2xl p-6 text-sm">
            {error}
          </div>
        ) : (
          provider && (
            <div className="space-y-6">
              {/* Profile Header Card */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-start gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-indigo-600 text-white font-bold text-2xl flex items-center justify-center shrink-0 overflow-hidden">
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
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                        {provider.name}
                      </h1>
                      {provider.isIdentityVerified && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70">
                          <BadgeCheck className="w-3.5 h-3.5 text-sky-500" />
                          ID Verified
                        </span>
                      )}
                      <BlockchainVerifiedBadge provider={provider} />
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                        {provider.isAvailable !== false ? 'Available' : 'Offline'}
                      </span>
                      {provider.isEmergencyAvailable && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70">
                          <Zap className="w-3 h-3" />
                          Emergency Ready
                        </span>
                      )}
                      <TrustScoreBadge score={provider.trustScore ?? 80} />
                      <TierBadge badge={provider.badge || 'Bronze'} />
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                        <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                        {provider.totalReviews > 0
                          ? `${provider.averageRating.toFixed(1)} (${provider.totalReviews} reviews)`
                          : 'No reviews yet'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                        {maxExperience} yrs experience
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                        {provider.addressText}
                        {distanceKm !== null && ` (${distanceKm} km away)`}
                      </span>
                    </div>

                    {provider.bio && (
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 max-w-2xl leading-relaxed">
                        {provider.bio}
                      </p>
                    )}
                  </div>
                </div>

                {startingPrice !== null && (
                  <div className="bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 rounded-2xl p-4 text-center md:text-right shrink-0">
                    <span className="text-[11px] uppercase tracking-wider font-semibold text-indigo-600 dark:text-indigo-400 block">
                      Starting Price
                    </span>
                    <span className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                      ₹{startingPrice}
                    </span>
                    {services[0] && (
                      <button
                        onClick={() => handleBookNow(services[0])}
                        className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        Book Now
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Services Offered */}
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Services Offered ({services.length})
                </h2>

                {services.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No services listed by this provider yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {services.map((svc) => (
                      <div
                        key={svc._id}
                        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 rounded-md">
                              {svc.category}
                            </span>
                            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                              ₹{svc.price}
                            </span>
                          </div>
                          <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                            {svc.description}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                            {svc.experience ?? 1} yrs experience
                          </p>
                        </div>

                        <button
                          onClick={() => handleBookNow(svc)}
                          className="mt-4 w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center justify-center gap-1.5"
                        >
                          <CalendarPlus className="w-4 h-4" />
                          Book Now
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Customer Reviews */}
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  Customer Reviews ({reviews.length})
                </h2>

                {reviews.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No reviews yet. Complete a booking to be the first to rate!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {reviews.map((rev) => (
                      <div
                        key={rev._id}
                        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                            {rev.customer?.name || 'Customer'}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {Array.from({ length: rev.rating }).map((_, idx) => (
                              <Star
                                key={idx}
                                className="w-3.5 h-3.5 fill-amber-400 text-amber-400"
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                          {rev.comment}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-3">
                          {new Date(rev.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </main>

      <BookingModal
        isOpen={Boolean(selectedService)}
        onClose={() => setSelectedService(null)}
        provider={provider}
        selectedService={selectedService}
        onBooked={() => navigate('/customer/dashboard')}
      />
    </div>
  );
}
