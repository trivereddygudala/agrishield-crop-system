import React, { useState, useRef, useEffect } from 'react';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, getLanguageByCode } from '../../data/languages';
import { applyAppLanguage, getActiveLanguageCode } from '../../utils/languageController';
import { useAuth } from '../../context/AuthContext';

/**
 * Global 8-Language Switcher Dropdown
 * Accessible from any portal navbar, auth screen, or Settings page.
 * Supports: en, te, hi, ta, kn, ml, mr, or
 */
export default function GlobalLanguageSwitcher({ variant = 'compact', className = '' }) {
  const { i18n, t } = useTranslation();
  let authCtx = null;
  try {
    authCtx = useAuth();
  } catch (_) {
    authCtx = null;
  }
  const user = authCtx?.user || null;
  const updateProfile = authCtx?.updateProfile || null;

  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const containerRef = useRef(null);

  const activeCode = getActiveLanguageCode(i18n.language);
  const activeLang = getLanguageByCode(activeCode);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('touchstart', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [open]);

  const handleSelectLanguage = async (code) => {
    setOpen(false);
    if (code === activeCode) return;
    setSwitching(true);
    try {
      await applyAppLanguage(code, { user, updateProfile, markExplicit: true, syncPool: true });
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          disabled={switching}
          title={t('nav.change_language', 'Change Language (8 Indian Languages)')}
          aria-label="Change Language"
          className="flex items-center gap-1 px-2 py-1.5 min-h-[36px] rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 hover:border-emerald-400/80 dark:hover:border-emerald-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-all cursor-pointer shrink-0"
        >
          <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="hidden lg:inline max-w-[78px] truncate">{activeLang.nativeName.split(' ')[0]}</span>
          <span className="lg:hidden uppercase font-mono text-[10px]">{activeCode}</span>
          <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          disabled={switching}
          aria-label="Select Language"
          className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 hover:border-emerald-500/60 text-slate-800 dark:text-slate-100 text-xs font-bold shadow-sm transition-all cursor-pointer"
        >
          <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{activeLang.nativeName}</span>
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {open && (
        <div className="absolute right-0 mt-2 z-[90] w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-1.5 space-y-0.5">
          <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t('nav.select_language', 'Select Language (8)')}
            </span>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase font-mono">
              {activeCode}
            </span>
          </div>
          <div className="max-h-72 overflow-y-auto space-y-0.5 pt-0.5">
            {SUPPORTED_LANGUAGES.map((lang) => {
              const isSelected = lang.code === activeCode;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleSelectLanguage(lang.code)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 font-extrabold border border-emerald-200 dark:border-emerald-800/70'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 font-semibold border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-sm shrink-0">{lang.flag}</span>
                    <div className="min-w-0">
                      <p className="truncate leading-tight">{lang.nativeName}</p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium truncate">
                        {lang.name}
                      </p>
                    </div>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
