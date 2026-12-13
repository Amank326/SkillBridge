import { useState } from 'react';
import { X, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import Button from '../atoms/Button';
import { validateReviewForm } from '../../utils/validators';

export default function ReviewModal({ isOpen, onClose, booking, onReviewed }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !booking) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const errors = validateReviewForm({ rating, comment });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/reviews/add', {
        bookingId: booking._id,
        rating,
        comment: comment.trim(),
      });
      toast.success('Review Submitted Successfully!');
      onReviewed?.(booking._id, data);
      setComment('');
      setRating(5);
      setFieldErrors({});
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to submit rating.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Rate Service</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {booking.serviceCategory} by {booking.provider?.name}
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

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
              Your Rating ({rating}/5)
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => {
                    setRating(star);
                    setFieldErrors((prev) => ({ ...prev, rating: '' }));
                  }}
                  className="p-1 focus:outline-none transition-transform hover:scale-110"
                  aria-label={`Rate ${star} stars`}
                >
                  <Star
                    className={`w-8 h-8 ${
                      star <= rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            {fieldErrors.rating && (
              <p className="text-xs text-red-600 dark:text-rose-400 mt-1">{fieldErrors.rating}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Comment
            </label>
            <textarea
              required
              rows={3}
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                setFieldErrors((prev) => ({ ...prev, comment: '' }));
              }}
              placeholder="How was the service quality, punctuality, and pricing?"
              className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
            />
            {fieldErrors.comment && (
              <p className="text-xs text-red-600 dark:text-rose-400 mt-1">{fieldErrors.comment}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Rating'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
