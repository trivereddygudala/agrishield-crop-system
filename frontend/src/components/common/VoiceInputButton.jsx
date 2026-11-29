import React from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { useVoiceInput } from '../../hooks/useVoiceInput';

export default function VoiceInputButton({
  onTranscript,
  className = '',
  size = 'md',
  language,
  title,
}) {
  const { t, i18n } = useTranslation();
  const {
    isListening,
    isSupported,
    toggleListening,
    speechLocale,
  } = useVoiceInput({
    onTranscript,
    language,
    continuous: false,
    interimResults: true,
  });

  if (!isSupported) {
    return null; // Gracefully hide if browser has no speech API
  }

  const activeLangCode = (language || i18n.language || 'en').split('-')[0].toUpperCase();

  const sizeClasses = {
    sm: 'p-1.5 rounded-lg text-xs',
    md: 'p-2 rounded-xl text-sm',
    lg: 'p-2.5 rounded-2xl text-base',
  };

  const iconSizes = {
    sm: 14,
    md: 16,
    lg: 18,
  };

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleListening();
      }}
      title={
        title ||
        (isListening
          ? t('voice.stop_recording', 'Stop listening')
          : t('voice.start_recording', `Speak in ${activeLangCode} (Vernacular Voice-to-Text)`))
      }
      aria-label="Voice Input"
      className={`relative inline-flex items-center justify-center transition-all cursor-pointer ${sizeClasses[size] || sizeClasses.md} ${
        isListening
          ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30 scale-105 animate-pulse'
          : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80'
      } ${className}`}
    >
      {isListening ? (
        <>
          <span className="absolute -top-1 -right-1 flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-600" />
          </span>
          <Mic className="animate-bounce" size={iconSizes[size] || 16} />
        </>
      ) : (
        <Mic size={iconSizes[size] || 16} />
      )}
    </button>
  );
}
