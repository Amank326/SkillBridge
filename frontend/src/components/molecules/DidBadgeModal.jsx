import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Copy, X, ExternalLink, Award, Blocks } from 'lucide-react';
import toast from 'react-hot-toast';

export function BlockchainVerifiedBadge({ provider, compact = false }) {
  const [open, setOpen] = useState(false);

  if (!provider?.isVerified || !provider?.didCertificate?.txHash) {
    return null;
  }

  const cert = provider.didCertificate;

  return (
    <>
      <button
        type="button"
        data-testid="blockchain-verified-badge"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1 rounded-full font-bold border transition bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-800 ${
          compact ? 'text-[11px] px-2.5 py-0.5' : 'text-xs px-3 py-1'
        }`}
        title="Click to inspect on-chain DID Transaction Hash"
      >
        <Blocks className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
        Blockchain Verified
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            data-testid="did-certificate-modal"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Decentralized Skill Identity (DID)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Immutable On-Chain Provider Credential
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-gradient-to-br from-indigo-950 via-slate-900 to-emerald-950 text-white p-4 space-y-2.5 border border-indigo-700/50">
              <div className="flex items-center justify-between text-[11px] text-emerald-300 font-semibold">
                <span>{cert.tokenId || 'SB-NFT-CERT'}</span>
                <span>Block #{cert.blockIndex || 1}</span>
              </div>
              <div>
                <p className="text-xs text-slate-300">Verified Professional</p>
                <p className="text-lg font-extrabold">{provider.name}</p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-white/10">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Category</span>
                  <span className="font-semibold text-indigo-200">
                    {cert.verifiedCategory || provider.category || 'Local Expert'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Admin Approved</span>
                  <span className="font-semibold">
                    {cert.approvedAt
                      ? new Date(cert.approvedAt).toLocaleDateString()
                      : 'Verified'}
                  </span>
                </div>
              </div>
              <div className="pt-1 border-t border-white/10 text-[11px]">
                <span className="text-slate-400 block text-[10px] uppercase">DID Identifier</span>
                <code className="font-mono text-emerald-300 break-all">{cert.didId}</code>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                SHA-256 Transaction Hash
              </label>
              <div className="flex items-center gap-2">
                <code
                  data-testid="did-tx-hash"
                  className="flex-1 text-[11px] font-mono bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-800 dark:text-slate-200 break-all"
                >
                  {cert.txHash}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(cert.txHash);
                    toast.success('Transaction Hash copied!');
                  }}
                  className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 transition shrink-0"
                  title="Copy Tx Hash"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Link
                to="/transparency"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View Public Trust Ledger
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
