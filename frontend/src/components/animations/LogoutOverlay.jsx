import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';

const GOODBYE_BY_LANG = {
  te: 'మళ్ళీ కలుద్దాం,',
  hi: 'अलविदा,',
  ta: 'பிரியாவிடை,',
  kn: 'ಮತ್ತೆ ಸಿಗೋಣ,',
  ml: 'വിട,',
  mr: 'पुन्हा भेटू,',
  or: 'ବିଦାୟ,'
};

const SUBTITLE_BY_ROLE_AND_LANG = {
  equipment_provider: {
    en: 'Fleet status saved securely. Have a great evening 🚜',
    te: 'మీ యంత్రాల వివరాలు భద్రంగా సేవ్ చేయబడ్డాయి. శుభ సాయంత్రం 🚜',
    hi: 'फ्लीट स्थिति सुरक्षित सहेजी गई। शुभ संध्या 🚜'
  },
  admin: {
    en: 'Admin session closed securely. Audit log sealed 🛡️',
    te: 'అడ్మిన్ సెషన్ సురక్షితంగా ముగిసింది 🛡️',
    hi: 'एडमिन सत्र सुरक्षित रूप से समाप्त हुआ 🛡️'
  },
  farmer: {
    en: 'Your crops are safe. See you tomorrow 🌾',
    te: 'మీ పంటలు సురక్షితంగా ఉన్నాయి. రేపు కలుద్దాం 🌾',
    hi: 'आपकी फसलें सुरक्षित हैं। कल फिर मिलेंगे 🌾'
  }
};

/**
 * LogoutOverlay
 *
 * Smooth "field fading to dusk" farewell transition (~1.25s) shown on sign-out
 * before completing logout and returning to /login.
 */
const LogoutOverlay = ({ userName = 'Farmer', userRole = 'farmer', onDone }) => {
  const { i18n } = useTranslation();
  const lang = (i18n?.language || 'en').split('-')[0].toLowerCase();
  const roleKey = String(userRole || 'farmer').toLowerCase();

  const goodbyeLabel = GOODBYE_BY_LANG[lang] || 'Goodbye,';
  const roleSubtitles = SUBTITLE_BY_ROLE_AND_LANG[roleKey] || SUBTITLE_BY_ROLE_AND_LANG.farmer;
  const subtitle = roleSubtitles[lang] || roleSubtitles.en;
  const accentText = roleKey === 'equipment_provider'
    ? 'text-indigo-400'
    : roleKey === 'admin'
      ? 'text-amber-400'
      : 'text-emerald-400';

  const [phase, setPhase] = useState('enter');
  const doneFiredRef = useRef(false);

  const triggerDone = useCallback(() => {
    if (doneFiredRef.current) return;
    doneFiredRef.current = true;
    onDone?.();
  }, [onDone]);

  useEffect(() => {
    const exitTimer = setTimeout(() => setPhase('exit'), 950);
    const doneTimer = setTimeout(() => triggerDone(), 1250);
    return () => {
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, [triggerDone]);

  const overlay = (
    <AnimatePresence>
      {phase === 'enter' && (
        <motion.div
          key="logout-overlay"
          data-testid="logout-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: 'easeInOut' }}
          className="fixed inset-0 z-[99999] flex flex-col items-center justify-center overflow-hidden select-none"
          style={{ background: '#030a06' }}
          role="dialog"
          aria-modal="true"
          aria-label="Signing out safely"
        >
          {/* Warm dusk glow */}
          <motion.div
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0.7] }}
            transition={{ duration: 1.15, ease: 'easeInOut' }}
            style={{
              background: roleKey === 'equipment_provider'
                ? 'radial-gradient(ellipse 80% 55% at 50% 80%, rgba(251,191,36,0.14) 0%, rgba(99,102,241,0.12) 45%, rgba(5,8,20,1) 75%)'
                : 'radial-gradient(ellipse 80% 55% at 50% 80%, rgba(251,191,36,0.16) 0%, rgba(16,185,129,0.09) 40%, rgba(3,10,6,1) 75%)',
            }}
          />

          {/* Horizon line — deterministic crop field silhouette */}
          <motion.div
            className="absolute bottom-0 left-0 right-0"
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.65, delay: 0.08, ease: 'easeOut' }}
          >
            <svg
              viewBox="0 0 400 80"
              className="w-full"
              preserveAspectRatio="none"
              fill="none"
            >
              <path
                d="M0 80 L0 55 Q20 45 40 50 Q60 55 80 48 Q100 42 120 46 Q140 50 160 44 Q180 38 200 42 Q220 46 240 40 Q260 34 280 38 Q300 42 320 36 Q340 30 360 34 Q380 38 400 32 L400 80 Z"
                fill="rgba(16,185,129,0.09)"
              />
              {Array.from({ length: 18 }, (_, i) => {
                const x = 10 + i * 22;
                const h = 18 + Math.sin(i * 1.3) * 8;
                const swayX = ((i * 7) % 5) - 2;
                return (
                  <motion.line
                    key={i}
                    x1={x}
                    y1={80}
                    x2={x + swayX}
                    y2={80 - h}
                    stroke={roleKey === 'equipment_provider' ? 'rgba(129,140,248,0.28)' : 'rgba(52,211,153,0.28)'}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    initial={{ scaleY: 0, transformOrigin: 'bottom' }}
                    animate={{ scaleY: [0, 1, 0.7] }}
                    transition={{ duration: 1.0, delay: 0.12 + i * 0.02, ease: 'easeOut' }}
                  />
                );
              })}
            </svg>
          </motion.div>

          {/* Sunset disc */}
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 120,
              height: 120,
              bottom: '15%',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'radial-gradient(circle, rgba(251,191,36,0.35) 0%, rgba(16,185,129,0.15) 50%, transparent 70%)',
              filter: 'blur(12px)',
            }}
            initial={{ opacity: 0, scale: 0.3 }}
            animate={{ opacity: [0, 1, 0.5], scale: [0.3, 1.35, 1] }}
            transition={{ duration: 1.1, ease: 'easeOut' }}
          />

          <motion.div
            className="absolute rounded-full border border-emerald-500/20"
            style={{ width: 60, height: 60, bottom: '28%', left: '50%', transform: 'translate(-50%,-50%)' }}
            animate={{ width: [60, 290], height: [60, 290], opacity: [0.6, 0] }}
            transition={{ duration: 1.1, ease: 'easeOut', delay: 0.15 }}
          />

          {/* Main farewell message */}
          <div className="relative z-10 flex flex-col items-center gap-4 text-center px-6 max-w-md">
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22, delay: 0.08 }}
              className="text-5xl sm:text-6xl"
              style={{ filter: 'drop-shadow(0 0 16px rgba(52,211,153,0.45))' }}
            >
              🌅
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.35 }}
            >
              <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {goodbyeLabel}{' '}
                <span className={accentText}>{userName}</span>
              </div>
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.38 }}
                className="text-slate-300 text-sm mt-1.5 font-medium leading-relaxed"
              >
                {subtitle}
              </motion.p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.45 }}
              className="flex flex-wrap justify-center gap-2"
            >
              {['🔒 Securing session', '📴 Logging out safely'].map((label, i) => (
                <motion.div
                  key={label}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: [0, 1, 0.5] }}
                  transition={{ delay: 0.48 + i * 0.12, duration: 0.8 }}
                  className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-bold text-slate-300"
                >
                  {label}
                </motion.div>
              ))}
            </motion.div>

            <motion.button
              type="button"
              onClick={triggerDone}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.85 }}
              whileHover={{ opacity: 1, scale: 1.03 }}
              transition={{ delay: 0.3 }}
              className="mt-1 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <span>Sign Out Now</span>
              <ArrowRight className="w-3 h-3" />
            </motion.button>
          </div>

          {/* Smooth drain progress */}
          <motion.div
            className="absolute bottom-0 left-0 h-[3px] bg-gradient-to-r from-emerald-500 to-amber-400"
            initial={{ width: '100%' }}
            animate={{ width: '0%' }}
            transition={{ duration: 0.95, ease: 'easeIn' }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(overlay, document.body);
  }
  return overlay;
};

export default LogoutOverlay;
