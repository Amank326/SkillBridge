import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Send,
  Sparkles,
  CheckCircle2,
  Loader2,
  Terminal,
  Handshake,
  CalendarCheck,
  Mic,
  AlertCircle,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';

const SAMPLE_PROMPTS = [
  'Find me a cheap plumber for tomorrow morning',
  'Need an electrician under ₹500 tomorrow',
  'Group discount deep cleaning this week',
];

export default function AutopilotWidget({ onBooked }) {
  const [command, setCommand] = useState('');
  const [running, setRunning] = useState(false);
  const [traceSteps, setTraceSteps] = useState([]);
  const [visibleCount, setVisibleCount] = useState(0);
  const [result, setResult] = useState(null);
  const [proactiveDraft, setProactiveDraft] = useState(null);
  const [dismissedProactive, setDismissedProactive] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [listening, setListening] = useState(false);

  const loadProactiveDraft = useCallback(async () => {
    try {
      const { data } = await api.get('/agent/proactive-draft');
      if (data?.hasProactiveDraft) {
        setProactiveDraft(data);
      }
    } catch {
      // Ignore quietly if user has no draft yet
    }
  }, []);

  useEffect(() => {
    loadProactiveDraft();
  }, [loadProactiveDraft]);

  // Animate step-by-step "Thinking..." terminal output as tool calls finish
  useEffect(() => {
    if (!traceSteps.length || visibleCount >= traceSteps.length) return undefined;
    const timer = setTimeout(() => {
      setVisibleCount((prev) => prev + 1);
    }, 220);
    return () => clearTimeout(timer);
  }, [traceSteps, visibleCount]);

  const executeAutopilot = async (textToRun) => {
    const cleanText = String(textToRun || command).trim();
    if (cleanText.length < 3) {
      toast.error('Enter a request for SkillBridge Autopilot.');
      return;
    }

    setRunning(true);
    setResult(null);
    setTraceSteps([
      {
        step: 0,
        tool: 'Agent_Planner',
        message: `Parsing intent & dispatching LangChain tools for "${cleanText}"...`,
      },
    ]);
    setVisibleCount(1);

    try {
      const { data } = await api.post('/agent/autopilot', { command: cleanText });
      const steps = data.thoughtTrace || [];
      setTraceSteps(steps);
      setVisibleCount(1);
      setResult(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Autopilot execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleVoicePrompt = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.error('Voice input is not supported in this browser; please type your request.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    setListening(true);
    rec.onresult = (evt) => {
      const spoken = evt.results?.[0]?.[0]?.transcript || '';
      if (spoken) {
        setCommand(spoken);
        executeAutopilot(spoken);
      }
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleConfirmDraft = async (payload, isProactive = false) => {
    if (!payload) return;
    setConfirming(true);
    try {
      const { data } = await api.post('/agent/confirm-booking', payload);
      toast.success(data.message || 'Booking confirmed autonomously by SkillBridge Autopilot!');
      if (isProactive) {
        setDismissedProactive(true);
      } else {
        setResult(null);
        setCommand('');
      }
      onBooked?.(data.booking);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not confirm draft booking.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <section
      data-testid="autopilot-widget"
      className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-lg border border-indigo-700/50 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold flex flex-wrap items-center gap-2">
              <span>SkillBridge Autopilot</span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                Multi-Agent Personal Manager
              </span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Give any vague request — Autopilot runs Provider Search, Calendar Checks, Market Price Comparison &amp; Provider Agent Negotiation autonomously.
            </p>
          </div>
        </div>
      </div>

      {/* Proactive AI Forecaster Draft Alert */}
      {proactiveDraft?.hasProactiveDraft && !dismissedProactive && (
        <div
          data-testid="proactive-draft-card"
          className="rounded-2xl bg-amber-500/15 border border-amber-400/40 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertCircle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold text-amber-200">Proactive AI Agent Suggestion</p>
              <p className="text-slate-100 leading-relaxed">{proactiveDraft.promptMessage}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="confirm-proactive-btn"
              disabled={confirming}
              onClick={() => handleConfirmDraft(proactiveDraft.draftBookingPayload, true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-extrabold transition disabled:opacity-60"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              Book Draft (₹{proactiveDraft.recommendation?.negotiatedPrice})
            </button>
            <button
              type="button"
              onClick={() => setDismissedProactive(true)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300"
              title="Dismiss suggestion"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Command Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          executeAutopilot();
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <div className="relative flex-1">
          <input
            type="text"
            data-testid="autopilot-input"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Find me a cheap plumber for tomorrow morning..."
            className="w-full ps-4 pe-11 py-3 rounded-2xl bg-slate-950/80 border border-indigo-500/40 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
          <button
            type="button"
            onClick={handleVoicePrompt}
            className={`absolute end-2.5 top-2.5 p-1.5 rounded-xl transition ${
              listening ? 'bg-rose-500 text-white animate-pulse' : 'text-indigo-300 hover:bg-white/10'
            }`}
            title="Speak command"
          >
            <Mic className="w-4 h-4" />
          </button>
        </div>

        <button
          type="submit"
          data-testid="run-autopilot-btn"
          disabled={running}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold shadow-sm transition shrink-0"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>{running ? 'Thinking...' : 'Run Autopilot'}</span>
        </button>
      </form>

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap items-center gap-2">
        {SAMPLE_PROMPTS.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              setCommand(sample);
              executeAutopilot(sample);
            }}
            className="text-[11px] font-semibold px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-indigo-200 border border-white/10 transition"
          >
            &ldquo;{sample}&rdquo;
          </button>
        ))}
      </div>

      {/* Terminal-style "Thinking..." Tool Execution Trace */}
      {traceSteps.length > 0 && (
        <div
          data-testid="autopilot-terminal"
          className="rounded-2xl bg-slate-950/90 border border-slate-800 p-4 font-mono text-xs space-y-2"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1 border-b border-slate-800">
            <span className="inline-flex items-center gap-1.5 font-bold text-indigo-300">
              <Terminal className="w-3.5 h-3.5" />
              Agent Tool Execution Trace
            </span>
            <span>
              {visibleCount}/{traceSteps.length} steps
            </span>
          </div>

          {traceSteps.slice(0, visibleCount).map((step, idx) => (
            <div key={`${step.tool}-${idx}`} className="flex items-start gap-2 text-slate-200">
              {running && idx === visibleCount - 1 ? (
                <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <div>
                <span className="text-indigo-400 font-bold">[{step.tool}]</span>{' '}
                <span>{step.message}</span>
                {step.durationMs && (
                  <span className="text-slate-500 ms-1.5">({step.durationMs}ms)</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Autonomous Negotiated Result & 1-Click Confirm Card */}
      {result?.recommendation && visibleCount >= traceSteps.length && (
        <div
          data-testid="autopilot-result-card"
          className="rounded-2xl bg-white/10 backdrop-blur border border-emerald-400/40 p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  Best Match Selected
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/30 text-indigo-200">
                  {result.recommendation.discountType}
                </span>
              </div>
              <h3 className="text-base font-extrabold text-white mt-1">
                {result.recommendation.providerName} — {result.recommendation.category}
              </h3>
              <p className="text-xs text-slate-300">
                Slot: <strong>{result.recommendation.date}</strong> ({result.recommendation.timeSlot}) • Rating:{' '}
                <strong>{result.recommendation.averageRating?.toFixed(1) || '5.0'}★</strong>
              </p>
            </div>

            <div className="text-left sm:text-right shrink-0">
              {result.recommendation.discountInr > 0 && (
                <p className="text-xs line-through text-slate-400">
                  Listed: ₹{result.recommendation.listedPrice}
                </p>
              )}
              <p className="text-2xl font-extrabold text-emerald-300">
                ₹{result.recommendation.negotiatedPrice}
              </p>
              {result.recommendation.discountPercent > 0 && (
                <p className="text-[11px] font-bold text-emerald-200">
                  Saved {result.recommendation.discountPercent}% (-₹{result.recommendation.discountInr})
                </p>
              )}
            </div>
          </div>

          {/* Multi-Agent Negotiation Log */}
          {Array.isArray(result.recommendation.negotiationTranscript) && (
            <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3 space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-300">
                <Handshake className="w-3.5 h-3.5" />
                Autonomous Customer &harr; Provider Agent Negotiation
              </div>
              {result.recommendation.negotiationTranscript.map((line, idx) => (
                <p key={idx} className="text-slate-300">
                  <strong className="text-white">{line.speaker}:</strong> {line.text}
                </p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-200 font-medium">{result.proactiveQuestion}</p>
            <button
              type="button"
              data-testid="confirm-autopilot-btn"
              disabled={confirming}
              onClick={() => handleConfirmDraft(result.draftBookingPayload, false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-sm transition disabled:opacity-60"
            >
              <CalendarCheck className="w-4 h-4" />
              {confirming ? 'Booking...' : `Approve & Book (₹${result.recommendation.negotiatedPrice})`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
