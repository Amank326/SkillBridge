import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic,
  MicOff,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Send,
  Loader2,
  Languages,
  Wand2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import api from '../../api/axios';
import {
  getSpeechRecognitionCtor,
  speakVoiceFeedback,
  stopVoiceFeedback,
} from '../../utils/voiceSpeech';

const QUICK_SAMPLE_COMMANDS = [
  {
    label: 'Raat ke liye ek electrician chahiye',
    lang: 'hi',
  },
  {
    label: 'Find a plumber for tomorrow morning',
    lang: 'en',
  },
  {
    label: 'Emergency AC repair tonight',
    lang: 'en',
  },
];

const WAVEFORM_BARS = [0.45, 0.85, 0.65, 1.0, 0.75, 0.95, 0.6, 0.88, 0.5];

export default function VoiceAssistantModal({
  isOpen,
  onClose,
  onApplyVoiceResult,
  autoStartListening = true,
}) {
  const { i18n } = useTranslation();
  const initialLang = i18n.language === 'hi' ? 'hi' : 'en';

  const [voiceLang, setVoiceLang] = useState(initialLang);
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [aiResponse, setAiResponse] = useState(null);
  const [speechError, setSpeechError] = useState('');

  const recognitionRef = useRef(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop error
    }
    recognitionRef.current = null;
    setIsListening(false);
  }, []);

  const processTranscript = useCallback(
    async (rawText, langOverride) => {
      const cleaned = String(rawText || '').trim();
      if (!cleaned || cleaned.length < 2) {
        toast.error('Please speak or type a voice command first.');
        return;
      }

      setIsProcessing(true);
      setSpeechError('');
      try {
        const { data } = await api.post('/ai/process-command', {
          command: cleaned,
          language: langOverride || voiceLang,
        });

        setAiResponse(data);
        onApplyVoiceResult?.(data);

        if (!isMuted && data.replyText) {
          speakVoiceFeedback(data.replyText, {
            lang: data.speechLang || (voiceLang === 'hi' ? 'hi-IN' : 'en-IN'),
            onStart: () => setIsSpeaking(true),
            onEnd: () => setIsSpeaking(false),
          });
        }
      } catch (err) {
        const msg =
          err.response?.data?.message || 'Could not understand that voice command.';
        setSpeechError(msg);
        toast.error(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [voiceLang, isMuted, onApplyVoiceResult]
  );

  const startListening = useCallback(
    (langCode = voiceLang) => {
      const Recognition = getSpeechRecognitionCtor();
      if (!Recognition) {
        setSpeechError(
          'Live microphone capture is unavailable in this browser. Type or tap a sample voice command below!'
        );
        setIsListening(false);
        return;
      }

      stopListening();
      stopVoiceFeedback();
      setSpeechError('');
      setTranscript('');

      try {
        const recognition = new Recognition();
        recognition.lang = langCode === 'hi' ? 'hi-IN' : 'en-IN';
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.continuous = false;

        let latestTranscript = '';

        recognition.onstart = () => {
          setIsListening(true);
        };

        recognition.onresult = (event) => {
          let interim = '';
          let finalText = '';
          for (let i = 0; i < event.results.length; i += 1) {
            const res = event.results[i];
            if (res.isFinal) {
              finalText += res[0].transcript;
            } else {
              interim += res[0].transcript;
            }
          }
          const combined = (finalText || interim).trim();
          latestTranscript = combined;
          setTranscript(combined);

          if (finalText.trim()) {
            stopListening();
            processTranscript(finalText.trim(), langCode);
          }
        };

        recognition.onerror = (event) => {
          setIsListening(false);
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setSpeechError(
              'Microphone permission was denied. Allow mic access or type your command below.'
            );
          } else if (event.error === 'no-speech') {
            setSpeechError('No speech detected. Tap the orb to speak again or type below.');
          } else {
            setSpeechError(
              `Voice input unavailable (${event.error}). You can type or pick a sample command below.`
            );
          }
        };

        recognition.onend = () => {
          setIsListening(false);
          if (latestTranscript && !aiResponse && !isProcessing) {
            // If browser stopped cleanly without firing isFinal
            processTranscript(latestTranscript, langCode);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        setIsListening(false);
        setSpeechError(
          'Could not start Speech Recognition. Use the command box below.'
        );
      }
    },
    [voiceLang, stopListening, processTranscript, aiResponse, isProcessing]
  );

  useEffect(() => {
    if (!isOpen) {
      stopListening();
      stopVoiceFeedback();
      setIsSpeaking(false);
      return;
    }

    setAiResponse(null);
    setSpeechError('');
    if (autoStartListening && speechSupported) {
      startListening(voiceLang);
    }

    return () => {
      stopListening();
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleMic = () => {
    if (isListening) {
      stopListening();
      if (transcript.trim()) {
        processTranscript(transcript.trim(), voiceLang);
      }
    } else {
      startListening(voiceLang);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    stopListening();
    processTranscript(transcript, voiceLang);
  };

  const handleReplaySpeech = () => {
    if (!aiResponse?.replyText) return;
    if (isSpeaking) {
      stopVoiceFeedback();
      setIsSpeaking(false);
    } else {
      speakVoiceFeedback(aiResponse.replyText, {
        lang: aiResponse.speechLang || (voiceLang === 'hi' ? 'hi-IN' : 'en-IN'),
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      });
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          data-testid="voice-assistant-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-lg rounded-3xl border border-indigo-500/30 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
                  <Sparkles className="w-4.5 h-4.5 text-indigo-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-tight">
                    SkillBridge AI Voice Assistant
                  </h3>
                  <p className="text-[11px] text-indigo-200/80">
                    Speak naturally in English, Hindi, or Hinglish
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsMuted((prev) => {
                      if (!prev) stopVoiceFeedback();
                      return !prev;
                    });
                  }}
                  title={isMuted ? 'Unmute Voice Reply' : 'Mute Voice Reply'}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-indigo-200 transition"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  data-testid="voice-close-btn"
                  onClick={() => {
                    stopListening();
                    stopVoiceFeedback();
                    onClose();
                  }}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Language Switcher */}
              <div className="flex items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs text-indigo-200/75 mr-1">
                  <Languages className="w-3.5 h-3.5" />
                  Voice Language:
                </span>
                {[
                  { id: 'en', label: 'English (IN)' },
                  { id: 'hi', label: 'हिंदी / Hinglish' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`voice-lang-${opt.id}`}
                    onClick={() => {
                      setVoiceLang(opt.id);
                      if (isListening) startListening(opt.id);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition border ${
                      voiceLang === opt.id
                        ? 'bg-indigo-500 text-white border-indigo-400 shadow-sm'
                        : 'bg-white/5 text-indigo-200 border-white/15 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Futuristic Voice Ripple Animation & Waveform */}
              <div className="flex flex-col items-center justify-center py-3">
                <div className="relative flex items-center justify-center w-36 h-36">
                  {/* Concentric Ripple Rings */}
                  {(isListening || isSpeaking || isProcessing) && (
                    <>
                      <motion.span
                        animate={{ scale: [1, 1.55], opacity: [0.55, 0] }}
                        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                        className="absolute inset-4 rounded-full border-2 border-indigo-400/60"
                      />
                      <motion.span
                        animate={{ scale: [1, 1.85], opacity: [0.45, 0] }}
                        transition={{
                          duration: 1.8,
                          repeat: Infinity,
                          ease: 'easeOut',
                          delay: 0.45,
                        }}
                        className="absolute inset-4 rounded-full border-2 border-cyan-400/50"
                      />
                      <motion.span
                        animate={{ scale: [1, 2.1], opacity: [0.3, 0] }}
                        transition={{
                          duration: 1.8,
                          repeat: Infinity,
                          ease: 'easeOut',
                          delay: 0.9,
                        }}
                        className="absolute inset-4 rounded-full bg-indigo-500/20"
                      />
                    </>
                  )}

                  <button
                    type="button"
                    data-testid="voice-orb-btn"
                    onClick={handleToggleMic}
                    className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center shadow-xl transition transform active:scale-95 ${
                      isListening
                        ? 'bg-gradient-to-tr from-rose-500 via-pink-500 to-indigo-500 ring-4 ring-rose-400/40'
                        : isProcessing
                        ? 'bg-gradient-to-tr from-indigo-600 to-cyan-500 ring-4 ring-cyan-400/30'
                        : 'bg-gradient-to-tr from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 ring-4 ring-indigo-400/30'
                    }`}
                  >
                    {isProcessing ? (
                      <Loader2 className="w-8 h-8 animate-spin text-white" />
                    ) : isListening ? (
                      <MicOff className="w-8 h-8 text-white" />
                    ) : (
                      <Mic className="w-8 h-8 text-white" />
                    )}
                  </button>
                </div>

                {/* Live Animated Waveform Equalizer */}
                <div
                  data-testid="voice-waveform"
                  className="flex items-center justify-center gap-1.5 h-10 mt-1"
                >
                  {WAVEFORM_BARS.map((heightFactor, idx) => (
                    <motion.span
                      key={idx}
                      animate={
                        isListening || isSpeaking
                          ? {
                              scaleY: [0.3, heightFactor, 0.35, heightFactor * 0.85, 0.3],
                            }
                          : { scaleY: 0.28 }
                      }
                      transition={
                        isListening || isSpeaking
                          ? {
                              duration: 0.9,
                              repeat: Infinity,
                              delay: idx * 0.08,
                              ease: 'easeInOut',
                            }
                          : { duration: 0.25 }
                      }
                      className={`w-1.5 h-8 rounded-full origin-center ${
                        isListening
                          ? 'bg-gradient-to-t from-indigo-400 to-cyan-300'
                          : isSpeaking
                          ? 'bg-gradient-to-t from-emerald-400 to-teal-200'
                          : 'bg-white/25'
                      }`}
                    />
                  ))}
                </div>

                <p className="text-xs font-semibold text-indigo-200 mt-1">
                  {isProcessing
                    ? 'AI is understanding your request...'
                    : isListening
                    ? voiceLang === 'hi'
                      ? 'Sun raha hoon... boliye!'
                      : 'Listening... speak your request'
                    : isSpeaking
                    ? 'Speaking response...'
                    : 'Tap the orb to speak or enter a command below'}
                </p>
              </div>

              {speechError && (
                <div className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/30 rounded-xl px-3.5 py-2.5 text-center">
                  {speechError}
                </div>
              )}

              {/* Transcript / Command Input Form */}
              <form onSubmit={handleManualSubmit} className="flex gap-2">
                <input
                  type="text"
                  data-testid="voice-command-input"
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder={
                    voiceLang === 'hi'
                      ? 'e.g. "Raat ke liye ek electrician chahiye"'
                      : 'e.g. "Need an electrician for tonight"'
                  }
                  className="flex-1 px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder-indigo-200/50 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  type="submit"
                  data-testid="voice-submit-btn"
                  disabled={isProcessing || !transcript.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-sm font-semibold transition"
                >
                  <Send className="w-4 h-4" />
                  Run
                </button>
              </form>

              {/* Quick Sample Voice Commands */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-indigo-200/70 uppercase tracking-wider flex items-center gap-1">
                  <Wand2 className="w-3 h-3" />
                  Quick Voice Prompts
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SAMPLE_COMMANDS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => {
                        setVoiceLang(sample.lang);
                        setTranscript(sample.label);
                        stopListening();
                        processTranscript(sample.label, sample.lang);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-indigo-100 transition"
                    >
                      &ldquo;{sample.label}&rdquo;
                    </button>
                  ))}
                </div>
              </div>

              {/* AI Parsed Intent & Spoken Reply Preview */}
              {aiResponse && (
                <div
                  data-testid="voice-reply-banner"
                  className="rounded-2xl bg-white/10 border border-emerald-400/35 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      AI Assistant Reply ({aiResponse.matchedCount ?? 0} matched)
                    </span>
                    <button
                      type="button"
                      data-testid="voice-replay-tts-btn"
                      onClick={handleReplaySpeech}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 transition"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      {isSpeaking ? 'Stop Audio' : 'Speak Again'}
                    </button>
                  </div>

                  <p className="text-sm text-white leading-relaxed">
                    &ldquo;{aiResponse.replyText}&rdquo;
                  </p>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-100">
                      Category: {aiResponse.intent?.category || 'All'}
                    </span>
                    {aiResponse.intent?.time && aiResponse.intent.time !== 'Any' && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-violet-500/30 border border-violet-400/40 text-violet-100">
                        Time: {aiResponse.intent.time}
                      </span>
                    )}
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-cyan-500/30 border border-cyan-400/40 text-cyan-100">
                      Action: {aiResponse.intent?.action || 'Search'}
                    </span>
                    {aiResponse.intent?.emergency && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-500/30 border border-rose-400/40 text-rose-100">
                        Emergency
                      </span>
                    )}
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      data-testid="voice-apply-close-btn"
                      onClick={() => {
                        stopListening();
                        onClose();
                      }}
                      className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition"
                    >
                      View Filtered Providers
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
