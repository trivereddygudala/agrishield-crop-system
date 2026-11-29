import { useState, useRef, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { processSpeechRecognitionEvent } from '../utils/speechSanitizer';

// Map AgriShield language codes to Web Speech API locale tags
const SPEECH_LOCALE_MAP = {
  te: 'te-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  mr: 'mr-IN',
  or: 'or-IN',
  en: 'en-IN',
};

/**
 * useVoiceInput hook
 * Provides continuous or single-shot vernacular voice speech-to-text across all portals.
 */
export function useVoiceInput({
  onTranscript,
  language,
  continuous = false,
  interimResults = true,
} = {}) {
  const { i18n } = useTranslation();
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);
  const recognitionRef = useRef(null);

  // Determine active speech locale
  const activeLang = language || i18n.language || 'en';
  const langKey = activeLang.split('-')[0].toLowerCase();
  const speechLocale = SPEECH_LOCALE_MAP[langKey] || 'en-IN';

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (_) {}
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    const SpeechRecognition = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;

    if (!SpeechRecognition) {
      setError('Speech recognition is not supported in this browser.');
      return false;
    }

    // Stop any existing recognition instance
    stopListening();
    setError(null);

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = speechLocale;
      recognition.continuous = continuous;
      recognition.interimResults = interimResults;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          try { navigator.vibrate([40]); } catch (_) {}
        }
      };

      recognition.onresult = (event) => {
        const text = processSpeechRecognitionEvent(event);
        if (text) {
          setTranscript(text);
          if (onTranscript) {
            onTranscript(text);
          }
        }
      };

      recognition.onerror = (event) => {
        // Silently ignore normal user aborts
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          console.warn('[useVoiceInput] Error:', event.error);
          setError(event.error);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      return true;
    } catch (err) {
      console.warn('[useVoiceInput] Failed to start:', err);
      setError(err.message || 'Failed to start speech recognition');
      setIsListening(false);
      return false;
    }
  }, [speechLocale, continuous, interimResults, onTranscript, stopListening]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const resetTranscript = useCallback(() => {
    setTranscript('');
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (_) {}
      }
    };
  }, []);

  const isSupported = typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  return {
    isListening,
    transcript,
    error,
    isSupported,
    speechLocale,
    startListening,
    stopListening,
    toggleListening,
    resetTranscript,
  };
}
