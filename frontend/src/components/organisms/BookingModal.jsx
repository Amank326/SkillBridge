import { useEffect, useState } from 'react';
import { X, Calendar, Clock, MapPin, FileText, ShieldCheck, Zap, Banknote, CreditCard, Video, Home, Gift, Plus, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import Button from '../atoms/Button';
import { useAuth } from '../../context/AuthContext';
import { TIME_SLOTS, formatHourLabel } from '../../constants/categories';
import { calculateSurgePreview } from '../../utils/validators';

export default function BookingModal({
  isOpen,
  onClose,
  provider,
  selectedService,
  isEarlyBirdEligible = false,
  onBooked,
}) {
  const { user, updateUser } = useAuth();
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowStr = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const rawProviderSlots =
    (Array.isArray(selectedService?.availableTimeSlots) &&
      selectedService.availableTimeSlots.length > 0 &&
      selectedService.availableTimeSlots) ||
    (Array.isArray(provider?.availableTimeSlots) &&
      provider.availableTimeSlots.length > 0 &&
      provider.availableTimeSlots) ||
    TIME_SLOTS;

  const availableSlots = TIME_SLOTS.filter((slot) => rawProviderSlots.includes(slot));
  const effectiveSlots = availableSlots.length > 0 ? availableSlots : TIME_SLOTS;

  const [date, setDate] = useState(tomorrowStr);
  const [timeSlot, setTimeSlot] = useState(effectiveSlots[0]);
  const [address, setAddress] = useState(user?.addressText || '');
  const [problemDescription, setProblemDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Online');
  const [serviceType, setServiceType] = useState('Physical');
  const [billingMode, setBillingMode] = useState('Fixed');
  const [useSkillPoints, setUseSkillPoints] = useState(false);
  const [availableAddOns, setAvailableAddOns] = useState([]);
  const [selectedAddOnIds, setSelectedAddOnIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!effectiveSlots.includes(timeSlot)) {
      setTimeSlot(effectiveSlots[0]);
    }
    const cat = selectedService?.category || provider?.category;
    if (cat === 'Remote Support') {
      setServiceType('Remote Support');
    } else {
      setServiceType('Physical');
    }
    setSelectedAddOnIds([]);
    if (!isOpen || !cat) return;
    api
      .get(`/recommendations/addons/${encodeURIComponent(cat)}`)
      .then(({ data }) => {
        setAvailableAddOns(data.addOns || []);
      })
      .catch(() => {
        setAvailableAddOns([
          { id: 'addon_fan_cleaning', title: '15-min Fan Cleaning', price: 99, durationMinutes: 15 },
        ]);
      });
  }, [isOpen, provider?._id, selectedService?._id]);

  if (!isOpen || !provider) return null;

  const activeCategory = selectedService?.category || provider.category;
  const activePrice = selectedService?.price ?? provider.price ?? 499;
  const isRemote = serviceType === 'Remote Support' || activeCategory === 'Remote Support';
  const remoteBasePrice =
    activeCategory === 'Remote Support'
      ? activePrice
      : Math.max(149, Math.round(activePrice * 0.45));
  const ratePerMin = Math.max(10, Math.round(remoteBasePrice / 15));
  const surgeInfo = isRemote
    ? { basePrice: remoteBasePrice, finalPrice: remoteBasePrice, isSurge: false, surgeLabel: '' }
    : calculateSurgePreview(activePrice, timeSlot);
  const startHour = selectedService?.availabilityStartHour ?? provider.availabilityStartHour ?? 9;
  const endHour = selectedService?.availabilityEndHour ?? provider.availabilityEndHour ?? 18;

  const earlyBirdDiscountInr =
    Boolean(isEarlyBirdEligible) && !(isRemote && billingMode === 'Per_Minute')
      ? Math.max(1, Math.round(surgeInfo.finalPrice * 0.1))
      : 0;
  const afterEarlyBirdPrice = Math.max(1, surgeInfo.finalPrice - earlyBirdDiscountInr);

  const selectedAddOns = availableAddOns.filter((a) => selectedAddOnIds.includes(a.id));
  const addOnsTotalInr =
    isRemote && billingMode === 'Per_Minute'
      ? 0
      : selectedAddOns.reduce((sum, a) => sum + Number(a.price || 0), 0);

  const reengagementPromo = user?.reengagementPromo;
  const isReengagementApplicable =
    Boolean(reengagementPromo?.active) &&
    (!reengagementPromo.expiresAt || new Date(reengagementPromo.expiresAt).getTime() > Date.now()) &&
    (!reengagementPromo.targetCategory ||
      reengagementPromo.targetCategory.toLowerCase() === String(activeCategory || '').toLowerCase()) &&
    !(isRemote && billingMode === 'Per_Minute');
  const reengagementDiscountInr = isReengagementApplicable
    ? Math.max(1, Math.round(afterEarlyBirdPrice * (Number(reengagementPromo.discountPercent || 15) / 100)))
    : 0;

  const subtotalWithAddOns = Math.max(
    1,
    afterEarlyBirdPrice - reengagementDiscountInr + addOnsTotalInr
  );

  const availablePoints = Math.max(0, Math.floor(Number(user?.points ?? 0)));
  const canRedeemPoints =
    availablePoints >= 10 && !(isRemote && billingMode === 'Per_Minute');
  const maxDiscountInr = canRedeemPoints
    ? Math.min(Math.floor(availablePoints / 10), Math.max(0, Math.floor(subtotalWithAddOns) - 1))
    : 0;
  const pointsToRedeem = useSkillPoints ? maxDiscountInr * 10 : 0;
  const appliedDiscountInr = useSkillPoints ? maxDiscountInr : 0;
  const netPayable = Math.max(1, subtotalWithAddOns - appliedDiscountInr);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!date || date < todayStr) {
      setError('Please select today or a future date.');
      return;
    }

    const finalAddress = isRemote && !address.trim() ? 'Remote Video Consultation' : address.trim();

    if (!finalAddress || finalAddress.length < 5) {
      setError('Please enter a complete service address (at least 5 characters).');
      return;
    }

    if (!problemDescription.trim() || problemDescription.trim().length < 5) {
      setError('Please describe the problem (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/bookings/book', {
        providerId: provider._id,
        serviceCategory: activeCategory,
        serviceType: isRemote ? 'Remote Support' : 'Physical',
        billingMode: isRemote ? billingMode : 'Fixed',
        date,
        timeSlot,
        address: finalAddress,
        problemDescription: problemDescription.trim(),
        paymentMethod,
        redeemPoints: pointsToRedeem,
        useSkillPoints,
        isEarlyBird: Boolean(isEarlyBirdEligible),
        addOns: selectedAddOnIds,
        customerCoordinates: user?.location?.coordinates || [81.3414, 21.22636],
      });
      if (pointsToRedeem > 0 && user && updateUser) {
        updateUser({
          ...user,
          points: Math.max(0, availablePoints - pointsToRedeem),
          totalPointsSavedInr: Number(user.totalPointsSavedInr || 0) + appliedDiscountInr,
        });
      }
      toast.success(
        appliedDiscountInr > 0
          ? `Booking Sent! Saved ₹${appliedDiscountInr} with SkillPoints!`
          : 'Booking Sent Successfully!'
      );
      setProblemDescription('');
      onBooked?.(data.booking);
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to send booking request.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Book {provider.name}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeCategory}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
              {error}
            </div>
          )}

          {/* Pricing + Escrow Summary */}
          <div className="bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase text-indigo-600 dark:text-indigo-400">
                  {activeCategory}
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{provider.name}</p>
              </div>
              <div className="text-right">
                <span className="text-xl font-bold text-indigo-700 dark:text-indigo-300">
                  {isRemote && billingMode === 'Per_Minute'
                    ? `₹${ratePerMin}/min`
                    : `₹${netPayable}`}
                </span>
                {earlyBirdDiscountInr > 0 && (
                  <span
                    data-testid="early-bird-discount-badge"
                    className="block text-[11px] font-bold text-rose-600 dark:text-rose-400"
                  >
                    Early Bird 10% (-₹{earlyBirdDiscountInr})
                  </span>
                )}
                {appliedDiscountInr > 0 && (
                  <span className="block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Saved ₹{appliedDiscountInr} ({pointsToRedeem} pts)
                  </span>
                )}
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {isRemote
                    ? billingMode === 'Per_Minute'
                      ? 'WebRTC Pay-Per-Minute'
                      : 'Remote Fixed Consultation'
                    : surgeInfo.isSurge
                    ? `Base ₹${surgeInfo.basePrice} + 20%`
                    : 'per visit'}
                </span>
              </div>
            </div>

            {surgeInfo.isSurge && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/70 px-2.5 py-1 rounded-lg">
                <Zap className="w-3.5 h-3.5" />
                {surgeInfo.surgeLabel}
              </div>
            )}

            {paymentMethod === 'Online' ? (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                <ShieldCheck className="w-3.5 h-3.5" />
                Protected by Escrow — funds released only when you click &ldquo;Job Satisfied&rdquo;.
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] text-orange-800 dark:text-orange-300 font-medium">
                <Banknote className="w-3.5 h-3.5 shrink-0" />
                You will pay the professional directly after service completion.
              </div>
            )}
          </div>

          {/* Service Delivery Mode: Physical vs Remote Support Video Call */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
              Service Mode:
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setServiceType('Physical')}
                disabled={activeCategory === 'Remote Support'}
                className={`flex items-center gap-2 p-3 rounded-xl border text-left transition ${
                  !isRemote
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                } disabled:opacity-50`}
              >
                <Home className="w-4 h-4 shrink-0" />
                <div>
                  <p className="text-xs font-bold">Physical Visit</p>
                  <p className="text-[11px] opacity-80">₹{activePrice}/visit</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setServiceType('Remote Support');
                  if (!address.trim()) setAddress('Remote Video Consultation');
                }}
                data-testid="remote-support-mode-btn"
                className={`flex items-center gap-2 p-3 rounded-xl border text-left transition ${
                  isRemote
                    ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Video className="w-4 h-4 shrink-0" />
                <div>
                  <p className="text-xs font-bold">Remote Support</p>
                  <p className="text-[11px] opacity-80">₹{remoteBasePrice} (Save 55%)</p>
                </div>
              </button>
            </div>

            {isRemote && (
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBillingMode('Fixed')}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                    billingMode === 'Fixed'
                      ? 'border-purple-600 bg-purple-600 text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Fixed Fee (₹{remoteBasePrice})
                </button>
                <button
                  type="button"
                  onClick={() => setBillingMode('Per_Minute')}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                    billingMode === 'Per_Minute'
                      ? 'border-purple-600 bg-purple-600 text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Pay Per Min (₹{ratePerMin}/min)
                </button>
              </div>
            )}
          </div>

          {/* Select Payment Method: Online vs Pay by Cash */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
              Select Payment Method:
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label
                className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition text-sm font-semibold ${
                  paymentMethod === 'Online'
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="Online"
                  checked={paymentMethod === 'Online'}
                  onChange={() => setPaymentMethod('Online')}
                  className="accent-indigo-600"
                />
                <CreditCard className="w-4 h-4 shrink-0" />
                <span>Online</span>
              </label>

              <label
                className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition text-sm font-semibold ${
                  paymentMethod === 'Cash'
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="Cash"
                  checked={paymentMethod === 'Cash'}
                  onChange={() => setPaymentMethod('Cash')}
                  className="accent-indigo-600"
                />
                <Banknote className="w-4 h-4 shrink-0" />
                <span>Pay by Cash</span>
              </label>
            </div>
            {paymentMethod === 'Cash' && (
              <p className="mt-2 text-xs text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-800/70 rounded-lg px-3 py-2">
                You will pay the professional directly after service completion.
              </p>
            )}
          </div>

          {/* Frequently Booked Together (Smart Cross-Sell Quick Add-ons) */}
          {availableAddOns.length > 0 && !(isRemote && billingMode === 'Per_Minute') && (
            <div
              data-testid="frequently-booked-together"
              className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Frequently Booked Together (Quick Add-ons)
                </p>
                {addOnsTotalInr > 0 && (
                  <span className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                    +₹{addOnsTotalInr}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {availableAddOns.map((addon) => {
                  const checked = selectedAddOnIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      data-testid="checkout-addon-item"
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border cursor-pointer transition text-xs ${
                        checked
                          ? 'bg-white dark:bg-slate-900 border-indigo-500 text-indigo-900 dark:text-indigo-200 font-semibold'
                          : 'bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedAddOnIds((prev) =>
                              prev.includes(addon.id)
                                ? prev.filter((id) => id !== addon.id)
                                : [...prev, addon.id]
                            )
                          }
                          className="accent-indigo-600 rounded"
                        />
                        <Plus className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span>Add {addon.title}</span>
                      </span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                        +₹{addon.price}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {reengagementDiscountInr > 0 && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
              <span>Welcome Back 15% Dormant Offer Applied</span>
              <span>-₹{reengagementDiscountInr}</span>
            </div>
          )}

          {canRedeemPoints && (
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  data-testid="redeem-points-checkbox"
                  checked={useSkillPoints}
                  onChange={(e) => setUseSkillPoints(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600 rounded"
                />
                <div>
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                    <Gift className="w-3.5 h-3.5" />
                    Redeem SkillPoints ({availablePoints} available)
                  </p>
                  <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                    Use {maxDiscountInr * 10} pts for ₹{maxDiscountInr} instant discount (10 pts = ₹1)
                  </p>
                </div>
              </div>
              <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                -₹{maxDiscountInr}
              </span>
            </label>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  Date
                </span>
              </label>
              <input
                type="date"
                min={todayStr}
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  Available Slots ({formatHourLabel(startHour)} - {formatHourLabel(endHour)})
                </span>
              </label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
              >
                {effectiveSlots.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                Service Address
              </span>
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House/Flat no, Street, Locality"
              className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                Problem Description
              </span>
            </label>
            <textarea
              rows={3}
              required
              value={problemDescription}
              onChange={(e) => setProblemDescription(e.target.value)}
              placeholder="Describe the issue clearly (e.g., MCB tripping when AC starts)..."
              className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? 'Submitting...'
                : paymentMethod === 'Cash'
                ? `Book with Cash (₹${netPayable})`
                : `Pay ₹${netPayable} to Escrow`}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
