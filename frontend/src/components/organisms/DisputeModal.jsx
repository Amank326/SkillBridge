import { useState } from 'react';
import { ShieldAlert, Sparkles, Upload, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';

export default function DisputeModal({ isOpen, onClose, booking, onDisputeSubmitted }) {
  const [reason, setReason] = useState('');
  const [evidencePhotos, setEvidencePhotos] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !booking) return null;

  const handlePhotoUpload = (e) => {
    const files = Array.from(e.target.files || []).slice(0, 3 - evidencePhotos.length);
    for (const file of files) {
      if (file.size > 2 * 1024 * 1024) {
        toast.error(`${file.name} exceeds 2 MB limit.`);
        continue;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          setEvidencePhotos((prev) => [...prev, reader.result].slice(0, 3));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (reason.trim().length < 5) {
      toast.error('Please describe your issue (min 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post(`/bookings/dispute/${booking._id}`, {
        reason: reason.trim(),
        evidencePhotos,
      });
      toast.success(data.message || 'Dispute submitted to Admin Dispute Center!');
      onDisputeSubmitted?.(data.booking);
      setReason('');
      setEvidencePhotos([]);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not raise dispute.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="dispute-job-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Dispute Job (#{booking._id.slice(-6).toUpperCase()})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {booking.serviceCategory} • Escrow Amount: ₹{booking.totalPrice}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 p-3 flex items-start gap-2.5 text-xs text-indigo-800 dark:text-indigo-200">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <span>
              SkillBridge AI will automatically analyze your booking chat logs and uploaded evidence photos for the Admin Dispute Center. If resolved in your favor, ₹{booking.totalPrice} is auto-refunded to your Wallet.
            </span>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              What went wrong? (Required)
            </label>
            <textarea
              data-testid="dispute-reason-input"
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Work remained incomplete, switchboard still sparks after visit..."
              className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Upload Job Photos (Optional, max 3)
            </label>
            <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 cursor-pointer text-xs font-semibold text-slate-600 dark:text-slate-300 transition">
              <Upload className="w-4 h-4 text-indigo-500" />
              <span>Select Photo Evidence</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
            {evidencePhotos.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2.5">
                {evidencePhotos.map((src, idx) => (
                  <div key={idx} className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                    <img src={src} alt={`Evidence ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setEvidencePhotos((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="absolute top-0.5 right-0.5 bg-slate-900/75 text-white rounded-full p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="submit-dispute-btn"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 shadow-sm transition"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'AI Analyzing...' : 'Submit Dispute'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
