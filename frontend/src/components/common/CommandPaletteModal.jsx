import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, ArrowRight, CornerDownLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useFarm } from '../../context/FarmContext';
import { useHardwareMode } from '../../hooks/useHardwareMode';
import VoiceInputButton from './VoiceInputButton';
import UniversalExportModal from './UniversalExportModal';
import {
  resolvePortalRole,
  getPortalSearchMeta,
  buildPortalCommands,
} from '../../utils/portalSearchIndex';

export default function CommandPaletteModal({ isOpen, onClose }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { farms } = useFarm();
  const { hardwareMode } = useHardwareMode();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportDefaultType, setExportDefaultType] = useState('khata');
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const portalRole = useMemo(() => resolvePortalRole(user), [user]);
  const portalMeta = useMemo(() => getPortalSearchMeta(portalRole, t), [portalRole, t]);

  const openExportModal = useCallback((defaultType) => {
    setExportDefaultType(defaultType || portalMeta.exportDefaultType || 'khata');
    setShowExportModal(true);
  }, [portalMeta.exportDefaultType]);

  // Auto focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Strictly isolated commands for the active portal only
  const allCommands = useMemo(
    () =>
      buildPortalCommands({
        portalRole,
        hardwareMode,
        farms,
        t,
        navigate,
        openExportModal,
      }),
    [portalRole, hardwareMode, farms, t, navigate, openExportModal]
  );

  // Filter commands based on user search query
  const filteredCommands = useMemo(() => {
    if (!query.trim()) return allCommands;
    const q = query.toLowerCase().trim();
    return allCommands.filter((cmd) => {
      const matchTitle = cmd.title?.toLowerCase().includes(q);
      const matchSub = cmd.subtitle?.toLowerCase().includes(q);
      const matchCat = cmd.category?.toLowerCase().includes(q);
      const matchKeywords = cmd.keywords?.some((kw) => kw && kw.toLowerCase().includes(q));
      return matchTitle || matchSub || matchCat || matchKeywords;
    });
  }, [allCommands, query]);

  // Reset highlight index when query or portal changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query, portalRole]);

  // Keep selected item visible when navigating via keyboard arrows
  useEffect(() => {
    const activeBtn = listRef.current?.querySelector(`[data-cmd-index="${selectedIndex}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredCommands.length > 0) {
        setSelectedIndex((prev) => (prev < filteredCommands.length - 1 ? prev + 1 : 0));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredCommands.length > 0) {
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredCommands.length - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        filteredCommands[selectedIndex].perform();
        onClose();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-3 sm:px-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
            />

            {/* Dedicated Portal Omnibox Modal Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -10 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-10 flex flex-col max-h-[82vh]"
            >
              {/* Header Search Input */}
              <div className="flex items-center px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 gap-2.5 sm:gap-3">
                <Search className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg border text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${portalMeta.badgeClass}`}>
                  {portalMeta.badgeLabel}
                </span>
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={portalMeta.placeholder}
                  className="flex-1 min-w-0 bg-transparent border-0 outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-sm sm:text-base font-medium"
                />
                {/* Vernacular Voice-First Input (Speech-to-Text) */}
                <VoiceInputButton
                  onTranscript={(spoken) => setQuery(spoken)}
                  size="sm"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
                  ESC
                </kbd>
              </div>

              {/* Results List */}
              <div ref={listRef} className="overflow-y-auto p-2 divide-y divide-slate-100 dark:divide-slate-800/40">
                {filteredCommands.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 dark:text-slate-500">
                    <Search className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm font-semibold">{t('cmd.no_results', 'No matches found for')} "{query}"</p>
                    <p className="text-xs text-slate-400 mt-1">{portalMeta.emptyHint}</p>
                  </div>
                ) : (
                  filteredCommands.map((cmd, idx) => {
                    const Icon = cmd.icon || ArrowRight;
                    const isSelected = idx === selectedIndex;
                    return (
                      <button
                        key={cmd.id}
                        data-cmd-index={idx}
                        type="button"
                        onClick={() => {
                          cmd.perform();
                          onClose();
                        }}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        className={`w-full flex items-center justify-between p-3 rounded-xl sm:rounded-2xl text-left transition-all ${
                          isSelected
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 shadow-sm'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`p-2 rounded-xl shrink-0 ${cmd.color || 'bg-slate-100 dark:bg-slate-800 text-slate-600'}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className={`text-sm font-bold truncate ${isSelected ? 'text-emerald-900 dark:text-emerald-200' : 'text-slate-900 dark:text-slate-100'}`}>
                                {cmd.title}
                              </p>
                              {cmd.badge && (
                                <span className="px-1.5 py-0.5 text-[10px] font-black rounded-md uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  {cmd.badge}
                                </span>
                              )}
                            </div>
                            {cmd.subtitle && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {cmd.subtitle}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          <span className="text-[10px] text-slate-400 font-semibold hidden md:inline">
                            {cmd.category}
                          </span>
                          {isSelected && (
                            <CornerDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Footer Shortcuts Help */}
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">↑↓</kbd> {t('cmd.navigate', 'Navigate')}
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">↵</kbd> {t('cmd.select', 'Select')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>{portalMeta.badgeLabel}</span>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Portal-scoped Export Modal (PDF / CSV / WhatsApp) */}
      <UniversalExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        defaultType={exportDefaultType}
      />
    </>
  );
}
