import { useState } from 'react';
import { Calendar, Clock, Gift, Loader2, MapPin, Users, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { TIME_SLOTS } from '../../constants/categories';

export default function CommunityDealModal({
  isOpen,
  onClose,
  provider,
  onDealCreated,
}) {
  const { user, updateUser } = useAuth();
  const tomorrowStr = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [colonyName, setColonyName] = useState(user?.addressText || 'Sector 6 Colony');
  const [houseAddress, setHouseAddress] = useState(user?.addressText || '');
  const [date, setDate] = useState(tomorrowStr);
  const [timeSlot, setTimeSlot] = useState(TIME_SLOTS[0]);
  const [problemDescription, setProblemDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !provider) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!houseAddress.trim() || houseAddress.trim().length < 5) {
      toast.error('Please enter your house address (min 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/group-deals', {
        providerId: provider._id,
        serviceCategory: provider.category,
        colonyName: colonyName.trim() || 'Local Colony',
        houseAddress: houseAddress.trim(),
        problemDescription:
          problemDescription.trim() || `${provider.category} Community Deal in ${colonyName}`,
        date,
        timeSlot,
        coordinates: user?.location?.coordinates || [81.3414, 21.22636],
      });

      if (user && updateUser && data.leaderPointsEarned) {
        updateUser({
          ...user,
          points: Number(user.points || 0) + Number(data.leaderPointsEarned),
          xp: Number(user.xp || 0) + Number(data.leaderPointsEarned),
        });
      }

      toast.success(data.message || 'Community Deal started!');
      onDealCreated?.(data);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to start Community Deal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="community-deal-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Start Community Deal
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {provider.name} • {provider.category} (₹{provider.price} base)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-gradient-to-r from-indigo-50 to-emerald-50 dark:from-indigo-950/60 dark:to-emerald-950/40 border border-indigo-200 dark:border-indigo-800 p-3 text-xs space-y-1">
          <p className="font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-1.5">
            <Gift className="w-3.5 h-3.5 text-emerald-600" />
            Unlock up to 30% OFF + Community Leader SkillPoints!
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            1–2 houses: Original Price • 3–4 houses: <strong>15% OFF</strong> • 5+ houses (within 500m): <strong>30% OFF</strong>!
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Colony / Society Name
            </label>
            <input
              type="text"
              data-testid="deal-colony-input"
              required
              value={colonyName}
              onChange={(e) => setColonyName(e.target.value)}
              placeholder="e.g., Sector 6 Block A"
              className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-slate-50 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                Your House Address
              </span>
            </label>
            <input
              type="text"
              data-testid="deal-address-input"
              required
              value={houseAddress}
              onChange={(e) => setHouseAddress(e.target.value)}
              placeholder="House/Flat no, Street"
              className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-slate-50 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  Date
                </span>
              </label>
              <input
                type="date"
                min={tomorrowStr}
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-xs bg-slate-50 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Slot
                </span>
              </label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-xs bg-slate-50 dark:bg-slate-950"
              >
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Task Note for Neighbors (Optional)
            </label>
            <input
              type="text"
              value={problemDescription}
              onChange={(e) => setProblemDescription(e.target.value)}
              placeholder="e.g., Full 2BHK deep cleaning / common checkup"
              className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-slate-50 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="submit-community-deal-btn"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-60 transition"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Launch Community Deal (+15 pts)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
