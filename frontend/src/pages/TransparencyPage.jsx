import { useCallback, useEffect, useState } from 'react';
import {
  Blocks,
  ShieldCheck,
  ShieldAlert,
  Award,
  Star,
  Wallet,
  RefreshCw,
  Loader2,
  FileCode2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import Navbar from '../components/organisms/Navbar';
import api from '../api/axios';

const EVENT_BADGE = {
  DID_CERTIFICATE: {
    label: 'DID Identity Minted',
    cls: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800',
    icon: Award,
  },
  SMART_CONTRACT_ESCROW: {
    label: 'Smart Contract Payout',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    icon: Wallet,
  },
  REVIEW: {
    label: 'Immutable Review',
    cls: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    icon: Star,
  },
};

export default function TransparencyPage() {
  const [ledger, setLedger] = useState(null);
  const [eventFilter, setEventFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [expandedBlock, setExpandedBlock] = useState(null);

  const fetchLedger = useCallback(async (typeFilter = eventFilter) => {
    setLoading(true);
    try {
      const { data } = await api.get('/blockchain/public', {
        params: { eventType: typeFilter, limit: 50 },
      });
      setLedger(data);
    } catch {
      // keep previous state on transient failure
    } finally {
      setLoading(false);
    }
  }, [eventFilter]);

  useEffect(() => {
    fetchLedger(eventFilter);
  }, [eventFilter, fetchLedger]);

  const isCompromised = ledger?.integrity?.isCompromised;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <Navbar />

      <main className="flex-1 max-w-6xl mx-auto px-4 sm:px-6 py-8 w-full space-y-6">
        {/* Hero */}
        <section className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg border border-indigo-800/50 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-bold">
              <Blocks className="w-3.5 h-3.5" />
              CryptoJS SHA-256 Trust Ledger
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              SkillBridge Public Transparency Portal
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Every verified Skill Identity (DID), customer rating, and autonomous Escrow release is sealed in a SHA-256 linked chain—preserving privacy while proving platform integrity.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center gap-3 shrink-0">
            <div
              data-testid="public-chain-status"
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border text-xs font-bold ${
                isCompromised
                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                  : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
              }`}
            >
              {isCompromised ? (
                <ShieldAlert className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              Chain Integrity: {ledger?.integrity?.status || 'Verifying...'}
            </div>
            <button
              type="button"
              onClick={() => fetchLedger(eventFilter)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Live Ledger
            </button>
          </div>
        </section>

        {/* Metrics + Smart Contract Rules */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Sealed Blocks', val: ledger?.metrics?.totalBlocks ?? 0 },
              { label: 'Verified Pros', val: ledger?.metrics?.verifiedProvidersCount ?? 0 },
              { label: 'Immutable Reviews', val: ledger?.metrics?.immutableReviews ?? 0 },
              { label: 'Contract Payouts', val: ledger?.metrics?.escrowAutoPayouts ?? 0 },
            ].map((m) => (
              <div
                key={m.label}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm"
              >
                <p className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {m.label}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {m.val}
                </p>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 p-4 shadow-sm space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <FileCode2 className="w-4 h-4" />
                Escrow Smart Contract ({ledger?.smartContract?.address || '0xSB_ESCROW_AUTO_V1'})
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                Autonomous
              </span>
            </div>
            <code className="block text-xs font-mono bg-slate-950 text-emerald-300 rounded-xl p-3 leading-relaxed">
              {ledger?.smartContract?.rule ||
                "IF BookingStatus == 'Completed' AND CustomerResponse == 'Satisfied' THEN Trigger Automatic Payout"}
            </code>
          </div>
        </section>

        {/* Public Verified Work Stream */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Live Stream of Verified Work (Privacy-Protected)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customer names, phone numbers, and street addresses are never exposed on the public chain.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'All', label: 'All Blocks' },
                { id: 'DID_CERTIFICATE', label: 'DID Identities' },
                { id: 'SMART_CONTRACT_ESCROW', label: 'Smart Contract Escrow' },
                { id: 'REVIEW', label: 'Immutable Reviews' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEventFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    eventFilter === tab.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading && !ledger ? (
            <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
              <Loader2 className="w-5 h-5 animate-spin" />
              Loading public transparency ledger...
            </div>
          ) : !ledger?.blocks?.length ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No blocks sealed yet for this filter. Verify providers, settle escrow, or submit a review to mine new blocks.
            </div>
          ) : (
            <div data-testid="transparency-blocks-list" className="divide-y divide-slate-100 dark:divide-slate-800">
              {ledger.blocks.map((block) => {
                const meta = EVENT_BADGE[block.eventType] || EVENT_BADGE.REVIEW;
                const Icon = meta.icon;
                const isExpanded = expandedBlock === block._id;
                return (
                  <div key={block._id} className="p-4 sm:px-6 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-mono text-xs font-bold shrink-0">
                          #{block.blockIndex}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.cls}`}>
                              <Icon className="w-3 h-3" />
                              {meta.label}
                            </span>
                            <span className="text-xs text-slate-400">
                              {new Date(block.blockTimestamp || block.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                            {block.summary}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setExpandedBlock(isExpanded ? null : block._id)}
                        className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1.5 rounded-xl shrink-0 self-start sm:self-center"
                      >
                        <span>{block.txHash?.slice(0, 14)}...</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="rounded-xl bg-slate-950 text-slate-300 p-3 font-mono text-[11px] space-y-1 break-all">
                        <div>
                          <span className="text-slate-500">blockHash:</span>{' '}
                          <span className="text-emerald-400">{block.blockHash}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">prevHash :</span>{' '}
                          <span className="text-indigo-300">{block.previousHash}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
