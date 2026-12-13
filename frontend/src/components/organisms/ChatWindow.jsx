import { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  MessageSquare,
  Lock,
  Loader2,
  CheckCheck,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { STATUS_STYLES } from '../../constants/categories';

function formatMessageTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function ChatWindow({ isOpen, onClose, booking, onMessagesRead }) {
  const { user, role } = useAuth();
  const { socket } = useSocket();

  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [bookingStatus, setBookingStatus] = useState(booking?.status || 'Accepted');
  const [isReadOnly, setIsReadOnly] = useState(true);

  const messagesEndRef = useRef(null);
  const currentUserId = String(user?.id || user?._id || '');

  const loadChatHistory = useCallback(async () => {
    if (!booking?._id) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/chat/${booking._id}`);
      setMessages(data.messages || []);
      setBookingStatus(data.bookingStatus || booking.status);
      setIsReadOnly(Boolean(data.isReadOnly));
      onMessagesRead?.(booking._id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to load chat history.');
    } finally {
      setLoading(false);
    }
  }, [booking?._id, booking?.status, onMessagesRead]);

  useEffect(() => {
    if (!isOpen || !booking?._id) return;
    loadChatHistory();
  }, [isOpen, booking?._id, loadChatHistory]);

  useEffect(() => {
    if (!isOpen || !booking?._id || !socket) return undefined;

    socket.emit('join_chat', { bookingId: booking._id });

    const handleReceiveMessage = (incoming) => {
      if (!incoming || String(incoming.bookingId) !== String(booking._id)) return;

      setMessages((prev) => {
        if (prev.some((m) => String(m._id) === String(incoming._id))) {
          return prev;
        }
        return [...prev, incoming];
      });

      const senderId = String(incoming.senderId?._id || incoming.senderId || '');
      if (senderId !== currentUserId && role !== 'admin') {
        socket.emit('mark_chat_read', { bookingId: booking._id });
        onMessagesRead?.(booking._id);
      }
    };

    const handleStatusUpdate = (payload) => {
      if (!payload?.booking || String(payload.booking._id) !== String(booking._id)) {
        return;
      }
      const nextStatus = payload.booking.status;
      setBookingStatus(nextStatus);
      setIsReadOnly(
        role === 'admin' || !['Accepted', 'In Progress'].includes(nextStatus)
      );
    };

    socket.on('receive_message', handleReceiveMessage);
    socket.on('status_update', handleStatusUpdate);

    return () => {
      socket.emit('leave_chat', { bookingId: booking._id });
      socket.off('receive_message', handleReceiveMessage);
      socket.off('status_update', handleStatusUpdate);
    };
  }, [isOpen, booking?._id, socket, currentUserId, role, onMessagesRead]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  if (!isOpen || !booking) return null;

  const isAdmin = role === 'admin';
  const counterpartyName = isAdmin
    ? `${booking.customer?.name || 'Customer'} ↔ ${booking.provider?.name || 'Provider'}`
    : role === 'provider'
    ? booking.customer?.name || 'Customer'
    : booking.provider?.name || 'Provider';

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || isReadOnly || sending) return;

    setSending(true);
    try {
      if (socket?.connected) {
        await new Promise((resolve, reject) => {
          socket.emit(
            'send_message',
            { bookingId: booking._id, message: text },
            (ack) => {
              if (ack?.ok) {
                if (ack.message) {
                  setMessages((prev) => {
                    if (prev.some((m) => String(m._id) === String(ack.message._id))) {
                      return prev;
                    }
                    return [...prev, ack.message];
                  });
                }
                resolve();
              } else {
                reject(new Error(ack?.message || 'Failed to send message'));
              }
            }
          );
        });
      } else {
        const { data } = await api.post(`/chat/${booking._id}`, { message: text });
        if (data.message) {
          setMessages((prev) => {
            if (prev.some((m) => String(m._id) === String(data.message._id))) {
              return prev;
            }
            return [...prev, data.message];
          });
        }
      }
      setDraft('');
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full h-[85vh] max-h-[640px] shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* WhatsApp-style Header */}
        <div className="bg-indigo-600 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-white/20 font-bold text-sm flex items-center justify-center shrink-0">
              {counterpartyName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base truncate">
                {counterpartyName}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-indigo-100 mt-0.5">
                <span>
                  {booking.serviceCategory} • #{String(booking._id).slice(-6).toUpperCase()}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    STATUS_STYLES[bookingStatus] || STATUS_STYLES.Pending
                  }`}
                >
                  {bookingStatus}
                </span>
                {isReadOnly && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900/30 text-white text-[10px] font-semibold">
                    <Lock className="w-2.5 h-2.5" />
                    Read-only
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-indigo-100 hover:text-white hover:bg-white/10 transition shrink-0"
            aria-label="Close chat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Platform Safety Notice */}
        <div className="px-4 py-2 bg-indigo-50 dark:bg-indigo-950/60 border-b border-indigo-100 dark:border-indigo-900 text-[11px] text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span>
            {isAdmin
              ? 'Admin Dispute Audit View (Read-only job communication log).'
              : 'All job communication is recorded securely on SkillBridge.'}
          </span>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-100/80 dark:bg-slate-800/80">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-sm">
              <Loader2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400 animate-spin" />
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2">
              <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-sm">
                <MessageSquare className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No messages yet</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isReadOnly
                  ? 'No chat messages were exchanged for this booking.'
                  : 'Send a message to coordinate arrival time or job details.'}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const senderObj = typeof msg.senderId === 'object' ? msg.senderId : null;
              const senderId = String(senderObj?._id || msg.senderId || '');
              const isMine = isAdmin
                ? senderObj?.role === 'provider'
                : senderId === currentUserId;
              const senderLabel =
                senderObj?.name || (isMine ? 'You' : counterpartyName);

              return (
                <div
                  key={msg._id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 shadow-sm text-sm ${
                      isMine
                        ? 'bg-indigo-600 text-white rounded-2xl rounded-br-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-2xl rounded-bl-sm'
                    }`}
                  >
                    {(!isMine || isAdmin) && (
                      <p
                        className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${
                          isMine ? 'text-indigo-200' : 'text-indigo-600 dark:text-indigo-400'
                        }`}
                      >
                        {senderLabel}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap break-words leading-relaxed">
                      {msg.message}
                    </p>
                    <div
                      className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                        isMine ? 'text-indigo-200' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      <span>{formatMessageTime(msg.timestamp || msg.createdAt)}</span>
                      {isMine && !isAdmin && (
                        <CheckCheck
                          className={`w-3 h-3 ${
                            msg.isRead ? 'text-emerald-300' : 'text-indigo-200'
                          }`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Footer: Active Send Form or Read-Only Banner */}
        {isReadOnly ? (
          <div className="px-4 py-3.5 bg-amber-50 dark:bg-amber-950/50 border-t border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center gap-2 shrink-0">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {isAdmin
                ? 'Read-only Admin dispute view.'
                : `Booking is ${bookingStatus}. Chat history is preserved in read-only mode.`}
            </span>
          </div>
        ) : (
          <form
            onSubmit={handleSendMessage}
            className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Message ${counterpartyName}...`}
              maxLength={1500}
              className="flex-1 px-3.5 py-2.5 border border-slate-200 dark:border-slate-800 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'Sending...' : 'Send'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
