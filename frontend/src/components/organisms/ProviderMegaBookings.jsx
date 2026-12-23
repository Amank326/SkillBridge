import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Layers, Loader2, MapPin, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';

export default function ProviderMegaBookings({ onStatusUpdated }) {
  const [megaBookings, setMegaBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);

  const loadMegaBookings = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/group-deals/provider/mega-bookings');
      setMegaBookings(data.megaBookings || []);
    } catch {
      // Non-fatal fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMegaBookings();
  }, [loadMegaBookings]);

  const handleBulkStatus = async (dealId, status) => {
    setUpdatingId(dealId);
    try {
      const { data } = await api.put(`/group-deals/provider/${dealId}/status`, {
        status,
      });
      setMegaBookings((prev) =>
        prev.map((m) => (m._id === dealId ? data.megaBooking : m))
      );
      toast.success(data.message);
      onStatusUpdated?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update Mega Booking.');
    } finally {
      setUpdatingId(null);
    }
  };

  if (!loading && megaBookings.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="provider-mega-bookings"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 p-6 shadow-sm space-y-4"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Bulk Dispatch — Mega Bookings ({megaBookings.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Single Colony Hub combining multiple neighboring houses in 500m — zero extra commute between sub-tasks!
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-6 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
          Loading Mega Bookings...
        </div>
      ) : (
        <div className="space-y-4">
          {megaBookings.map((mega) => {
            const count = mega.participants?.length || 1;
            const totalValue =
              mega.totalMegaValue || count * (mega.currentPricePerHouse || mega.basePrice);

            return (
              <div
                key={mega._id}
                data-testid="mega-booking-card"
                className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-5 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                        MEGA BOOKING • {count} Sub-Tasks
                      </span>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
                        {mega.status}
                      </span>
                      {mega.discountPercent > 0 && (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                          {mega.discountPercent}% Community Discount
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1.5">
                      {mega.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      1 Location Hub: <strong>{mega.colonyName}</strong> • {mega.bookingDateKey} ({mega.timeSlot})
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-[11px] font-semibold text-slate-500 uppercase block">
                      Total Bundled Payout
                    </span>
                    <span className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
                      ₹{totalValue}
                    </span>
                  </div>
                </div>

                {/* Sub-tasks checklist */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {(mega.participants || []).map((p, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs space-y-0.5"
                    >
                      <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                        <Users className="w-3 h-3 text-indigo-500" />
                        House #{idx + 1}: {p.customer?.name || 'Neighbor'}
                        {p.isLeader && (
                          <span className="text-[10px] text-amber-600 font-bold">(Leader)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {p.houseAddress}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Bulk Action Controls */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {mega.status === 'Open' && (
                    <button
                      type="button"
                      data-testid="accept-mega-booking-btn"
                      disabled={updatingId === mega._id}
                      onClick={() => handleBulkStatus(mega._id, 'Accepted')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Accept Mega Booking ({count} Houses)
                    </button>
                  )}
                  {mega.status === 'Accepted' && (
                    <button
                      type="button"
                      disabled={updatingId === mega._id}
                      onClick={() => handleBulkStatus(mega._id, 'In Progress')}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm transition"
                    >
                      Start Colony Dispatch
                    </button>
                  )}
                  {['Accepted', 'In Progress'].includes(mega.status) && (
                    <button
                      type="button"
                      data-testid="complete-mega-booking-btn"
                      disabled={updatingId === mega._id}
                      onClick={() => handleBulkStatus(mega._id, 'Completed')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                    >
                      Complete All {count} Sub-Tasks
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
