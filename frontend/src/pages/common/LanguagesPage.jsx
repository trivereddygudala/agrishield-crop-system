import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Globe, Check, ArrowLeft, CheckCircle2, Sparkles, Plus,
  Trash2, Save, AlertCircle, Star
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { Card, Button, Badge } from '../../components/ui/index';
import { SUPPORTED_LANGUAGES, getLanguageByCode } from '../../data/languages';
import { applyAppLanguage } from '../../utils/languageController';

/**
 * Full Standalone Languages Management Tab.
 * Direct in-page configuration for 1 to 3 preferred quick-access languages across all 8 Indian locales.
 */
export default function LanguagesPage() {
  const { i18n, t } = useTranslation();
  const navigate = useNavigate();
  const { user, updateProfile } = useAuth();

  const [activeCode, setActiveCode] = useState(i18n.language ? i18n.language.split('-')[0].toLowerCase() : 'en');

  const [selectedLangs, setSelectedLangs] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('agrishield_preferred_languages'));
      if (Array.isArray(cached) && cached.length > 0) {
        return cached.slice(0, 3);
      }
    } catch (_) {}
    if (user?.preferred_languages && Array.isArray(user.preferred_languages) && user.preferred_languages.length > 0) {
      return user.preferred_languages.slice(0, 3);
    }
    return ['te', 'en'];
  });

  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorNotice, setErrorNotice] = useState('');
  const [justSwitched, setJustSwitched] = useState(null);

  useEffect(() => {
    if (i18n.language) {
      setActiveCode(i18n.language.split('-')[0].toLowerCase());
    }
  }, [i18n.language]);

  const handleToggleLanguage = (code) => {
    setErrorNotice('');
    setSaveSuccess(false);

    const clean = (code || '').toLowerCase();
    const isSelected = selectedLangs.includes(clean);

    if (isSelected) {
      if (selectedLangs.length <= 1) {
        setErrorNotice(t('profile_page.languages_min_error', 'You must have at least 1 language selected.'));
        return;
      }
      setSelectedLangs(selectedLangs.filter((c) => c !== clean));
    } else {
      if (selectedLangs.length >= 3) {
        setErrorNotice(t('profile_page.languages_max_error', 'Maximum 3 languages allowed. Tap an existing selected language to remove it first.'));
        return;
      }
      setSelectedLangs([...selectedLangs, clean]);
    }
  };

  const handleMakePrimary = (code) => {
    const clean = (code || '').toLowerCase();
    const rest = selectedLangs.filter((c) => c !== clean);
    setSelectedLangs([clean, ...rest]);
    setSaveSuccess(false);
  };

  const handleSavePreferences = async () => {
    try {
      setErrorNotice('');

      const resolvedActive = selectedLangs.includes(activeCode)
        ? activeCode
        : (selectedLangs.includes('en') ? 'en' : (selectedLangs[0] || 'en'));

      await applyAppLanguage(resolvedActive, { user, updateProfile, markExplicit: true, syncPool: false });
      setActiveCode(resolvedActive);

      localStorage.setItem('agrishield_preferred_languages', JSON.stringify(selectedLangs));
      window.dispatchEvent(new CustomEvent('agrishield-preferred-languages-updated', { detail: { languages: selectedLangs } }));

      if (user && updateProfile) {
        updateProfile({
          preferred_languages: selectedLangs,
          preferred_language: resolvedActive,
        }).catch(() => {});
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 5000);
    } catch (err) {
      console.error('Save language preferences error:', err);
      setErrorNotice(t('languages_page.save_error', 'Failed to save language preferences. Please try again.'));
    }
  };

  const handleActivateLive = async (code) => {
    try {
      const clean = (code || '').toLowerCase();
      let targetPool = selectedLangs;

      if (!selectedLangs.includes(clean)) {
        if (selectedLangs.length < 3) {
          targetPool = [clean, ...selectedLangs];
        } else {
          const nonEn = selectedLangs.filter((c) => c !== 'en');
          targetPool = ['en', clean, nonEn[0] || selectedLangs[1]].filter((v, i, a) => a.indexOf(v) === i);
        }
        setSelectedLangs(targetPool);
        localStorage.setItem('agrishield_preferred_languages', JSON.stringify(targetPool));
        window.dispatchEvent(new CustomEvent('agrishield-preferred-languages-updated', { detail: { languages: targetPool } }));
      }

      setActiveCode(clean);
      setJustSwitched(clean);
      await applyAppLanguage(clean, { user, updateProfile, markExplicit: true, syncPool: false });

      if (user && updateProfile) {
        updateProfile({
          preferred_languages: targetPool,
          preferred_language: clean,
        }).catch(() => {});
      }

      setTimeout(() => setJustSwitched(null), 1000);
    } catch (err) {
      console.error('Live activation error:', err);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto space-y-6 pb-24 w-full"
    >
      {/* Top Navigation & Back Button */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate('/more')}
          className="flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/60 hover:bg-slate-100 transition-all cursor-pointer shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('languages_page.back_to_more', 'Back to More')}</span>
        </button>

        <Badge variant="healthy" size="sm" className="font-black">
          {t('languages_page.full_hub_badge', 'Full Language Hub')}
        </Badge>
      </div>

      {/* Header Banner */}
      <div className="flex flex-col gap-1 pb-4 border-b border-slate-200/80 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 shadow-sm">
            <Globe className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
              {t('languages_modal.preferences_title', 'Language Preferences & Settings')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-white/50 mt-0.5">
              {t('languages_page.subtitle_desc', 'Select 1 to 3 preferred quick languages or activate any of the 8 Indian languages instantly across all portals.')}
            </p>
          </div>
        </div>
      </div>

      {/* In-Page Success & Error Alerts */}
      <AnimatePresence>
        {saveSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-900 dark:text-emerald-200 flex items-center gap-3 text-xs sm:text-sm font-bold shadow-sm"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            <div className="flex-1">
              <span>
                {t('languages_page.save_success_msg', 'Preferences saved successfully! Your 1-tap buttons in the top bar and scan centers are now updated.')}
              </span>
            </div>
          </motion.div>
        )}

        {errorNotice && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-900 dark:text-rose-200 flex items-center gap-3 text-xs sm:text-sm font-bold shadow-sm"
          >
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <div className="flex-1">
              <span>{errorNotice}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CARD 1: LIVE 1-TO-3 QUICK BUTTONS PREVIEW & SAVE */}
      <Card glass className="p-4 sm:p-6 border-emerald-500/30 bg-gradient-to-br from-emerald-500/5 via-teal-500/5 to-slate-900/5 rounded-3xl space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                {t('languages_page.quick_buttons_title', 'Your 1-Tap Quick Buttons (1 to 3 Languages)')}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                {selectedLangs.length} / 3 {t('languages_page.selected_badge', 'Selected')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-white/50 mt-0.5">
              {t('languages_page.quick_buttons_desc', 'These buttons render directly in your top navigation header and scan result cards.')}
            </p>
          </div>

          <Button
            type="button"
            onClick={handleSavePreferences}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            <Save className="w-4 h-4" />
            <span>{t('languages_page.save_prefs_btn', 'Save Preferences')}</span>
          </Button>
        </div>

        {/* Live Preview */}
        <div className="space-y-2">
          <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            {t('languages_page.live_preview_label', 'Live Header Preview:')}
          </span>

          <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-2 flex-wrap shadow-sm">
            {selectedLangs.map((code, idx) => {
              const langObj = getLanguageByCode(code);
              const isActive = (activeCode || '').toLowerCase().startsWith(code.toLowerCase());

              return (
                <div key={code} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleActivateLive(code)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                      isActive
                        ? 'bg-emerald-500 text-slate-950 font-black shadow-sm border border-emerald-400 scale-[1.02]'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span>{langObj?.flag || '🌾'}</span>
                    <span>{langObj?.nativeName || code}</span>
                    {idx === 0 && (
                      <span className="text-[9px] px-1 py-0.5 rounded bg-slate-900/10 dark:bg-white/10 font-bold ml-1">
                        {t('languages_page.rank_1st', '1st')}
                      </span>
                    )}
                  </button>

                  {selectedLangs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleToggleLanguage(code)}
                      title={t('languages_page.remove_btn', 'Remove')}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* CARD 2: ALL 8 REGIONAL LANGUAGES SELECTION GRID */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div>
            <h2 className="text-xs font-black uppercase tracking-widest text-slate-500 dark:text-white/40">
              {t('languages_page.available_heading', 'Available Languages (8 Regional Locales)')}
            </h2>
            <p className="text-[11px] text-slate-400 dark:text-white/30 mt-0.5">
              {t('languages_page.available_sub', 'Tap any card to add or remove from your 1-tap quick buttons')}
            </p>
          </div>

          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold hidden sm:inline">
            ⚡ 1-Tap
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const isSelected = selectedLangs.includes(lang.code.toLowerCase());
            const rankIndex = selectedLangs.indexOf(lang.code.toLowerCase());
            const isCurrentlyActive = (activeCode || '').toLowerCase().startsWith(lang.code.toLowerCase());
            const isJustClicked = justSwitched === lang.code;

            return (
              <motion.div
                key={lang.code}
                whileHover={{ scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                className={`relative p-4 rounded-2xl border text-left transition-all duration-200 flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500 dark:border-emerald-400 shadow-md shadow-emerald-500/10 ring-2 ring-emerald-500/25'
                    : 'bg-white dark:bg-white/[0.02] border-slate-200 dark:border-white/10 hover:border-emerald-500/50 hover:bg-emerald-500/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 border ${
                      isSelected
                        ? 'bg-emerald-500 text-white border-emerald-400 shadow-sm'
                        : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10'
                    }`}>
                      {lang.flag}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h4 className={`text-base font-black tracking-tight ${
                          isSelected ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900 dark:text-white'
                        }`}>
                          {lang.nativeName}
                        </h4>
                        {isCurrentlyActive && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500 text-white font-extrabold">
                            {t('languages_page.active_pill', 'Active')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-white/45 font-semibold">
                        {lang.name}
                      </p>
                    </div>
                  </div>

                  <div>
                    {isSelected ? (
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-500 text-slate-950 font-black text-[11px] shadow-sm flex items-center gap-1">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>{rankIndex === 0 ? '1st' : rankIndex === 1 ? '2nd' : '3rd'}</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-400 text-[11px] font-bold">
                        + {t('languages_page.add_pill', 'Add')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-100 dark:border-white/5">
                  <span className="text-slate-500 dark:text-white/40 truncate max-w-[150px]">
                    {lang.region}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 font-bold text-[10px]">
                    {lang.greeting}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleToggleLanguage(lang.code)}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      isSelected
                        ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                        : 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black shadow-sm'
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <Trash2 className="w-3 h-3" />
                        <span>{t('languages_page.remove_btn', 'Remove')}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3 h-3" />
                        <span>{t('languages_page.select_btn', 'Select')}</span>
                      </>
                    )}
                  </button>

                  {isSelected && rankIndex > 0 && (
                    <button
                      type="button"
                      onClick={() => handleMakePrimary(lang.code)}
                      title={t('languages_page.make_primary_tip', 'Set as 1st Primary Language')}
                      className="px-2.5 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                      <span>{t('languages_page.rank_1st', '1st')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleActivateLive(lang.code)}
                    disabled={isCurrentlyActive}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      isCurrentlyActive
                        ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 opacity-60 cursor-default'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span>{isCurrentlyActive ? `✓ ${t('languages_page.active_pill', 'Active')}` : t('languages_page.activate_btn', 'Activate')}</span>
                  </button>
                </div>

                {isJustClicked && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="absolute inset-0 bg-emerald-500/25 backdrop-blur-sm rounded-2xl flex items-center justify-center gap-2 text-emerald-950 dark:text-emerald-100 font-black text-sm z-10"
                  >
                    <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    <span>{t('languages_page.applied_live', 'Applied Live!')}</span>
                  </motion.div>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Guarantee Note */}
      <div className="p-4 rounded-2xl bg-slate-100 dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/10 flex items-center gap-3 text-xs text-slate-600 dark:text-white/50">
        <Sparkles className="w-5 h-5 text-emerald-500 shrink-0" />
        <span>
          {t('languages_page.guarantee_note', 'All preferences are managed directly inside this tab. Zero redirects to farmer profile or external forms.')}
        </span>
      </div>
    </motion.div>
  );
}
