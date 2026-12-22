/**
 * Web Speech API helpers for Speech-to-Text (SpeechRecognition)
 * and Text-to-Speech (window.speechSynthesis) supporting English & Hindi.
 */

export const getSpeechRecognitionCtor = () => {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

export const isSpeechRecognitionSupported = () => Boolean(getSpeechRecognitionCtor());

export const isSpeechSynthesisSupported = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window;

export const speakVoiceFeedback = (
  text,
  { lang = 'en-IN', rate = 1.0, pitch = 1.0, onStart, onEnd } = {}
) => {
  if (!text || !isSpeechSynthesisSupported()) {
    onEnd?.();
    return null;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = rate;
    utterance.pitch = pitch;

    const voices = window.speechSynthesis.getVoices?.() || [];
    const targetPrefix = lang.split('-')[0].toLowerCase();
    const preferredVoice =
      voices.find((v) => v.lang?.toLowerCase() === lang.toLowerCase()) ||
      voices.find((v) => v.lang?.toLowerCase().startsWith(targetPrefix));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    if (onStart) utterance.onstart = onStart;
    if (onEnd) {
      utterance.onend = onEnd;
      utterance.onerror = onEnd;
    }

    window.speechSynthesis.speak(utterance);
    return utterance;
  } catch {
    onEnd?.();
    return null;
  }
};

export const stopVoiceFeedback = () => {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synth cancellation error
  }
};
