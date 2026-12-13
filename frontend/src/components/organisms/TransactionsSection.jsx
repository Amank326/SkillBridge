import { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  FileText,
  IndianRupee,
  CreditCard,
  Banknote,
  CheckCircle2,
  Clock,
  TrendingUp,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { ESCROW_STYLES } from '../../constants/categories';
import {
  generateInvoicePdf,
  isInvoiceDownloadable,
} from '../../utils/invoiceGenerator';

function formatCompletedDate(tx) {
  const raw = tx.completedAt || tx.updatedAt || tx.date;
  if (!raw) return tx.bookingDateKey || '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return tx.bookingDateKey || '—';
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getPaymentStatusLabel(tx) {
  if (tx.isPaid || tx.paymentStatus === 'Paid' || tx.paymentStatus === 'Released') {
    return 'Paid';
  }
  return (tx.paymentStatus || 'Pending').replace(/_/g, ' ');
}

export default function TransactionsSection({ role = 'customer', refreshTrigger }) {
  const [transactions, setTransactions] = useState([]);
  const [summary, setSummary] = useState({
    totalTransactions: 0,
    totalSpent: 0,
    totalEarnings: 0,
    onlineCollected: 0,
    cashCollected: 0,
    pendingClearance: 0,
    totalPlatformVolume: 0,
    settledVolume: 0,
    pendingVolume: 0,
    onlineTransactionsCount: 0,
    onlineVolume: 0,
    cashTransactionsCount: 0,
    cashVolume: 0,
  });
  const [methodFilter, setMethodFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/bookings/transactions');
      setTransactions(data.transactions || []);
      if (data.summary) {
        setSummary(data.summary);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load transaction history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions, refreshTrigger]);

  const handleDownloadInvoice = (tx) => {
    try {
      const fileName = generateInvoicePdf(tx);
      toast.success(`Invoice downloaded: ${fileName}`);
    } catch (err) {
      toast.error(err.message || 'Could not generate PDF invoice.');
    }
  };

  const filteredTransactions = transactions.filter((tx) => {
    if (methodFilter === 'All') return true;
    return (tx.paymentMethod || 'Online') === methodFilter;
  });

  const statCards =
    role === 'provider'
      ? [
          {
            label: 'Total Earnings',
            value: `₹${summary.totalEarnings}`,
            sub: 'Settled Online + Cash',
            icon: Wallet,
            color: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
          },
          {
            label: 'Online Collected',
            value: `₹${summary.onlineCollected}`,
            sub: 'Escrow Released',
            icon: CreditCard,
            color: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400',
          },
          {
            label: 'Cash Collected',
            value: `₹${summary.cashCollected}`,
            sub: 'Marked Cash Received',
            icon: Banknote,
            color: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
          },
          {
            label: 'Pending Clearance',
            value: `₹${summary.pendingClearance}`,
            sub: 'In Escrow or Cash Pending',
            icon: Clock,
            color: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600',
          },
        ]
      : role === 'admin'
      ? [
          {
            label: 'Total Platform Volume',
            value: `₹${summary.totalPlatformVolume}`,
            sub: `${summary.totalTransactions} completed/paid jobs`,
            icon: TrendingUp,
            color: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
          },
          {
            label: 'Online Transactions',
            value: `₹${summary.onlineVolume}`,
            sub: `${summary.onlineTransactionsCount} online bookings`,
            icon: CreditCard,
            color: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400',
          },
          {
            label: 'Cash Transactions',
            value: `₹${summary.cashVolume}`,
            sub: `${summary.cashTransactionsCount} cash bookings`,
            icon: Banknote,
            color: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
          },
          {
            label: 'Settled Volume',
            value: `₹${summary.settledVolume}`,
            sub: `₹${summary.pendingVolume} awaiting confirmation`,
            icon: CheckCircle2,
            color: 'bg-green-50 dark:bg-emerald-950/50 text-green-600',
          },
        ]
      : [
          {
            label: 'Total Amount Spent',
            value: `₹${summary.totalSpent}`,
            sub: `${summary.totalTransactions} completed jobs`,
            icon: Wallet,
            color: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
          },
          {
            label: 'Online Paid',
            value: `₹${summary.onlineVolume}`,
            sub: `${summary.onlineTransactionsCount} online orders`,
            icon: CreditCard,
            color: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400',
          },
          {
            label: 'Cash Paid / Due',
            value: `₹${summary.cashVolume}`,
            sub: `${summary.cashTransactionsCount} cash orders`,
            icon: Banknote,
            color: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
          },
          {
            label: 'Settled Payments',
            value: `₹${summary.settledVolume}`,
            sub: 'Confirmed & Paid',
            icon: IndianRupee,
            color: 'bg-green-50 dark:bg-emerald-950/50 text-green-600',
          },
        ];

  return (
    <div className="space-y-6">
      {/* Financial Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex items-center gap-3.5"
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.color}`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400 leading-tight">
                  {card.label}
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">{card.value}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{card.sub}</p>
              </div>
            </div>
          );
        })}
      </section>

      {/* Transactions Table / Mobile Cards */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Wallet className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {role === 'admin'
                ? 'Platform Financial Overview'
                : role === 'provider'
                ? 'Earnings & Transaction History'
                : 'Transaction History & Invoices'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Download itemized PDF invoices for Completed and Paid jobs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {['All', 'Online', 'Cash'].map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setMethodFilter(method)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  methodFilter === method
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {method}
              </button>
            ))}

            <button
              type="button"
              onClick={fetchTransactions}
              disabled={loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition"
              title="Refresh transactions"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 m-4 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-300 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-10 flex flex-col items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400 animate-spin" />
            Loading transaction logs...
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <Wallet className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No completed or paid transactions found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Completed jobs and confirmed payments will appear here with downloadable PDF invoices.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card Stack */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTransactions.map((tx) => {
                const downloadable = isInvoiceDownloadable(tx);
                const payStatusLabel = getPaymentStatusLabel(tx);
                return (
                  <div key={tx._id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                          #{tx._id.slice(-6).toUpperCase()}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {tx.serviceCategory} • ₹{tx.totalPrice}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {role === 'customer'
                            ? `Provider: ${tx.provider?.name || 'Provider'}`
                            : role === 'provider'
                            ? `Customer: ${tx.customer?.name || 'Customer'}`
                            : `${tx.customer?.name || 'Customer'} → ${
                                tx.provider?.name || 'Provider'
                              }`}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                          ESCROW_STYLES[tx.paymentStatus || 'Pending']
                        }`}
                      >
                        {payStatusLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Completed: {formatCompletedDate(tx)}</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {tx.paymentMethod || 'Online'}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={!downloadable}
                      onClick={() => handleDownloadInvoice(tx)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Download Invoice
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Desktop Responsive Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3.5">Booking ID</th>
                    <th className="px-4 py-3.5">Completed Date</th>
                    <th className="px-4 py-3.5">Service</th>
                    <th className="px-4 py-3.5">
                      {role === 'customer'
                        ? 'Provider'
                        : role === 'provider'
                        ? 'Customer'
                        : 'Customer / Provider'}
                    </th>
                    <th className="px-4 py-3.5">Method</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Amount</th>
                    <th className="px-4 py-3.5 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTransactions.map((tx) => {
                    const downloadable = isInvoiceDownloadable(tx);
                    const payStatusLabel = getPaymentStatusLabel(tx);
                    const method = tx.paymentMethod || 'Online';
                    return (
                      <tr key={tx._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/60">
                        <td className="px-4 py-4 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          #{tx._id.slice(-8).toUpperCase()}
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatCompletedDate(tx)}
                        </td>
                        <td className="px-4 py-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {tx.serviceCategory}
                        </td>
                        <td className="px-4 py-4 text-slate-700 dark:text-slate-300 text-xs">
                          {role === 'customer'
                            ? tx.provider?.name || 'Provider'
                            : role === 'provider'
                            ? tx.customer?.name || 'Customer'
                            : `${tx.customer?.name || 'Customer'} → ${
                                tx.provider?.name || 'Provider'
                              }`}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {method === 'Cash' ? (
                              <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <CreditCard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            )}
                            {method}
                          </span>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          <span
                            className={`inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${
                              ESCROW_STYLES[tx.paymentStatus || 'Pending']
                            }`}
                          >
                            {payStatusLabel}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-right font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          ₹{tx.totalPrice}
                        </td>
                        <td className="px-4 py-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!downloadable}
                            onClick={() => handleDownloadInvoice(tx)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Download Invoice
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
