import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { playSuccessChime } from '../../utils/audioChime';

const ROLE_THEMES = {
  farmer: {
    headlineEn: 'Field AI Connected',
    registerHeadlineEn: 'Farm Profile Ready',
    headlineByLang: {
      te: 'ఫీల్డ్ AI కనెక్ట్ అయింది',
      hi: 'फील्ड AI कनेक्ट हो गया',
      ta: 'வயல் AI இணைக்கப்பட்டது',
      kn: 'ಕ್ಷೇತ್ರ AI ಸಂಪರ್ಕಗೊಂಡಿದೆ',
      ml: 'ഫീൽഡ് AI ബന്ധിപ്പിച്ചു',
      mr: 'फिल्ड AI जोडले गेले',
      or: 'ଫିଲ୍ଡ AI ସଂଯୁକ୍ତ ହୋଇଛି'
    },
    registerByLang: {
      te: 'మీ ఫార్మ్ ప్రొఫైల్ సిద్ధమైంది',
      hi: 'आपका फार्म प्रोफ़ाइल तैयार है',
      ta: 'பண்ணை சுயவிவரம் தயார்',
      kn: 'ನಿಮ್ಮ ಕೃಷಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧವಾಗಿದೆ',
      ml: 'ഫാം പ്രൊഫൈൽ തയ്യാറാണ്',
      mr: 'तुमचे शेत प्रोफाइल तयार आहे',
      or: 'ଆପଣଙ୍କ ଚାଷ ପ୍ରୋଫାଇଲ୍ ପ୍ରସ୍ତୁତ'
    },
    welcomeByLang: { te: 'స్వాగతం,', hi: 'वापसी पर स्वागत है,', ta: 'நல்வரவு,', kn: 'ಸ್ವಾಗತ,', ml: 'സ്വാഗതം,', mr: 'स्वागत आहे,', or: 'ସ୍ୱାଗତ,' },
    ringBorder: 'border-emerald-400/25',
    glowRadial: 'radial-gradient(ellipse 70% 60% at 50% 50%, rgba(16,185,129,0.22) 0%, rgba(3,10,6,1) 70%)',
    badgeGradient: 'from-emerald-400 to-teal-600 shadow-[0_0_55px_rgba(52,211,153,0.65)]',
    accentText: 'text-emerald-400',
    cursorBg: 'bg-emerald-400',
    chipClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
    barGradient: 'from-emerald-600 via-teal-400 to-emerald-600',
    sweepVia: 'via-emerald-400/40',
    emoji: '🌾',
    chips: ['🛡️ Secure', '🌿 Farm Sync', '📡 AI Online']
  },
  equipment_provider: {
    headlineEn: 'Fleet Hub Connected',
    registerHeadlineEn: 'Machinery Fleet Listed',
    headlineByLang: {
      te: 'ఎక్విప్‌మెంట్ హబ్ కనెక్ట్ అయింది',
      hi: 'फ्लीट हब कनेक्ट हो गया',
      ta: 'உபகரண மையம் இணைக்கப்பட்டது',
      kn: 'ಉಪಕರಣ ಕೇಂದ್ರ ಸಂಪರ್ಕಗೊಂಡಿದೆ',
      ml: 'ഉപകരണ ഹബ് ബന്ധിപ്പിച്ചു',
      mr: 'उपकरण हब जोडले गेले',
      or: 'ଯନ୍ତ୍ରପାତି ହବ୍ ସଂଯୁକ୍ତ'
    },
    registerByLang: {
      te: 'మీ యంత్రాల ఖాతా సిద్ధమైంది',
      hi: 'आपका फ्लीट खाता तैयार है',
      ta: 'உபகரணக் கணக்கு தயார்',
      kn: 'ನಿಮ್ಮ ಯಂತ್ರ ಖಾತೆ ಸಿದ್ಧವಾಗಿದೆ',
      ml: 'ഫ്ലീറ്റ് അക്കൗണ്ട് തയ്യാറാണ്',
      mr: 'तुमचे फ्लीट खाते तयार आहे',
      or: 'ଯନ୍ତ୍ରପାତି ଆକାଉଣ୍ଟ ପ୍ରସ୍ତୁତ'
    },
    welcomeByLang: { te: 'స్వాగతం,', hi: 'वापसी पर स्वागत है,', ta: 'நல்வரவு,', kn: 'ಸ್ವಾಗತ,', ml: 'സ്വാഗതം,', mr: 'स्वागत आहे,', or: 'ସ୍ୱାଗତ,' },
    ringBorder: 'border-indigo-400/25',
    glowRadial: 'radial-gradient(ellipse 70% 60% at 50% 50%, rgba(99,102,241,0.24) 0%, rgba(5,8,22,1) 70%)',
    badgeGradient: 'from-indigo-500 to-purple-600 shadow-[0_0_55px_rgba(99,102,241,0.65)]',
    accentText: 'text-indigo-400',
    cursorBg: 'bg-indigo-400',
    chipClass: 'bg-indigo-500/15 border-indigo-400/35 text-indigo-300',
    barGradient: 'from-indigo-600 via-purple-400 to-indigo-600',
    sweepVia: 'via-indigo-400/40',
    emoji: '🚜',
    chips: ['🛡️ Verified', '🚜 Fleet Sync', '📅 Dispatch Live']
  },
  admin: {
    headlineEn: 'Command Center Ready',
    registerHeadlineEn: 'Admin Access Ready',
    headlineByLang: {
      te: 'కమాండ్ సెంటర్ సిద్ధంగా ఉంది',
      hi: 'कमांड सेंटर तैयार है',
      ta: 'கட்டளை மையம் தயார்',
      kn: 'ಕಮಾಂಡ್ ಸೆಂಟರ್ ಸಿದ್ಧವಾಗಿದೆ',
      ml: 'കമാൻഡ് സെന്റർ തയ്യാർ',
      mr: 'कमांड सेंटर तयार आहे',
      or: 'କମାଣ୍ଡ ସେଣ୍ଟର ପ୍ରସ୍ତୁତ'
    },
    registerByLang: {},
    welcomeByLang: { te: 'స్వాగతం,', hi: 'स्वागत है,', ta: 'நல்வரவு,', kn: 'ಸ್ವಾಗತ,', ml: 'സ്വാഗതം,', mr: 'स्वागत आहे,', or: 'ସ୍ୱାଗତ,' },
    ringBorder: 'border-amber-400/25',
    glowRadial: 'radial-gradient(ellipse 70% 60% at 50% 50%, rgba(245,158,11,0.2) 0%, rgba(5,8,20,1) 70%)',
    badgeGradient: 'from-amber-500 to-orange-600 shadow-[0_0_55px_rgba(245,158,11,0.6)]',
    accentText: 'text-amber-400',
    cursorBg: 'bg-amber-400',
    chipClass: 'bg-amber-500/15 border-amber-400/35 text-amber-300',
    barGradient: 'from-amber-500 via-orange-400 to-amber-500',
    sweepVia: 'via-amber-400/40',
    emoji: '🛡️',
    chips: ['🔐 Admin Guard', '🕒 IST Audit', '⚡ Telemetry']
  }
};

/**
 * LoginSuccessOverlay
 *
 * Full-screen cinematic connection reveal (~1.35s) shown on Login & Registration
 * before entering the role dashboard, with instant tap-to-continue skip support.
 */
const LoginSuccessOverlay = ({
  userName = 'Farmer',
  userRole = 'farmer',
  isBiometric = false,
  isRegistration = false,
  onDone,
  onAnimationDone
}) => {
  const { i18n } = useTranslation();
  const lang = (i18n?.language || 'en').split('-')[0].toLowerCase();
  const roleKey = String(userRole || 'farmer').toLowerCase();
  const theme = ROLE_THEMES[roleKey] || ROLE_THEMES.farmer;

  const fullText = isRegistration
    ? (theme.registerByLang[lang] || theme.registerHeadlineEn)
    : (theme.headlineByLang[lang] || theme.headlineEn);
  const welcomePrefix = theme.welcomeByLang[lang] || (isRegistration ? 'Account created,' : 'Welcome back,');

  const [phase, setPhase] = useState('enter'); // 'enter' | 'exit'
  const [typedText, setTypedText] = useState('');
  const doneFiredRef = useRef(false);

  const triggerDone = useCallback(() => {
    if (doneFiredRef.current) return;
    doneFiredRef.current = true;
    const cb = onDone || onAnimationDone;
    cb?.();
  }, [onDone, onAnimationDone]);

  // Soft confirmation acoustic chime (honors mute/browser gesture policy safely)
  useEffect(() => {
    try {
      playSuccessChime?.();
    } catch (_) { }
  }, []);

  // Crisp typewriter effect (~40ms/char so full headline resolves cleanly inside ~1s)
  useEffect(() => {
    let idx = 0;
    const stepMs = Math.max(25, Math.floor(680 / Math.max(fullText.length, 10)));
    const interval = setInterval(() => {
      idx += 1;
      setTypedText(fullText.slice(0, idx));
      if (idx >= fullText.length) clearInterval(interval);
    }, stepMs);
    return () => clearInterval(interval);
  }, [fullText]);

  // Snappy exit timing (~1.35s total)
  useEffect(() => {
    const exitTimer = setTimeout(() => setPhase('exit'), 1050);
    const doneTimer = setTimeout(() => triggerDone(), 1350);
    return () => {
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, [triggerDone]);

  const overlay = (
    <AnimatePresence>
      {phase === 'enter' && (
        <motion.div
          key="login-success"
          data-testid="login-success-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.28, ease: 'easeInOut' }}
          className="fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-[#030a06] overflow-hidden select-none"
          role="dialog"
          aria-modal="true"
          aria-label={fullText}
        >
          {/* Radial role glow */}
          <motion.div
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45 }}
            style={{ background: theme.glowRadial }}
          />

          {/* Expanding pulse rings */}
          {[400, 310, 230].map((targetSize, idx) => (
            <motion.div
              key={targetSize}
              className={`absolute rounded-full border ${theme.ringBorder}`}
              initial={{ width: 76, height: 76, opacity: 0.75 }}
              animate={{ width: targetSize, height: targetSize, opacity: 0 }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut', delay: idx * 0.28 }}
            />
          ))}

          {/* Center Emblem + Headline + Status Pills */}
          <div className="relative flex flex-col items-center gap-5 z-10 px-6 max-w-md text-center">
            <motion.div
              initial={{ scale: 0, rotate: -24, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.05 }}
              className="relative"
            >
              <div className={`w-22 h-22 sm:w-24 sm:h-24 rounded-[28px] bg-gradient-to-br ${theme.badgeGradient} flex items-center justify-center`}>
                <motion.svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="white"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-11 h-11 sm:w-12 sm:h-12"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2 }}
                >
                  <motion.path
                    d="M20 6L9 17L4 12"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.48, delay: 0.16, ease: 'easeOut' }}
                  />
                </motion.svg>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.22, duration: 0.35 }}
            >
              <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {typedText}
                <motion.span
                  className={`inline-block w-[2px] h-5 ${theme.cursorBg} ml-1 align-middle`}
                  animate={{ opacity: [1, 0] }}
                  transition={{ duration: 0.45, repeat: Infinity }}
                />
                {' '}
                <span className={theme.accentText}>{theme.emoji}</span>
              </div>
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.45 }}
                className="text-slate-300 text-sm mt-1.5 font-medium"
              >
                {welcomePrefix}{' '}
                <span className={`${theme.accentText} font-bold`}>{userName}</span>
                {isBiometric && (
                  <span className="ml-2 inline-block px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-slate-200">
                    Passkey
                  </span>
                )}
              </motion.p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45 }}
              className="flex flex-wrap justify-center gap-2"
            >
              {theme.chips.map((label, i) => (
                <motion.div
                  key={label}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.48 + i * 0.1 }}
                  className={`px-3 py-1 rounded-full border text-[10px] font-bold ${theme.chipClass}`}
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
              transition={{ delay: 0.35 }}
              className="mt-1 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <span>Continue Now</span>
              <ArrowRight className="w-3 h-3" />
            </motion.button>
          </div>

          {/* Smooth progress sweep */}
          <motion.div
            className={`absolute bottom-0 left-0 right-0 h-[3px] bg-gradient-to-r ${theme.barGradient}`}
            initial={{ scaleX: 0, transformOrigin: 'left' }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.05, ease: 'linear' }}
          />

          <motion.div
            className={`absolute left-0 right-0 h-[1px] bg-gradient-to-r from-transparent ${theme.sweepVia} to-transparent pointer-events-none`}
            animate={{ y: ['-40vh', '140vh'] }}
            transition={{ duration: 1.15, ease: 'linear' }}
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

export default LoginSuccessOverlay;
