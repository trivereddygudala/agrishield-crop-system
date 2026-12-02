import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, X, Share2, PlusSquare, Smartphone, CheckCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function PWAInstallPrompt() {
  const { t, i18n } = useTranslation();
  const isTe = i18n.language === 'te';

  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSTip, setShowIOSTip] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    // 1. Check if already running in standalone PWA mode
    const isStandalone = typeof window !== 'undefined' && (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true ||
      document.referrer.includes('android-app://')
    );
    if (isStandalone) {
      setInstalled(true);
      return;
    }

    // 2. Check 24-hour snooze
    try {
      const dismissedUntil = localStorage.getItem('agrishield_pwa_dismissed_until');
      if (dismissedUntil && Number(dismissedUntil) > Date.now()) {
        return;
      }
    } catch (_) {}

    // 3. Detect iOS Safari
    const isAppleDevice = typeof navigator !== 'undefined' && (
      /iPhone|iPad|iPod/i.test(navigator.userAgent) && !(window).MSStream
    );
    const isSafari = typeof navigator !== 'undefined' && (
      /Safari/i.test(navigator.userAgent) && !/Chrome|CriOS/i.test(navigator.userAgent)
    );

    if (isAppleDevice && isSafari) {
      setIsIOS(true);
      // Delay prompt slightly for great user experience
      const timer = setTimeout(() => setIsVisible(true), 2500);
      return () => clearTimeout(timer);
    }

    // 4. Android & Desktop Chrome/Edge beforeinstallprompt listener
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      // Show install banner after 2 seconds
      setTimeout(() => setIsVisible(true), 2000);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // 5. Installed listener
    window.addEventListener('appinstalled', () => {
      setInstalled(true);
      setIsVisible(false);
      setDeferredPrompt(null);
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowIOSTip(true);
      return;
    }

    if (!deferredPrompt) {
      // Fallback instruction
      alert(t("auto_te.open_your_browser_menu_and_161276bae2", "Open your browser menu (⋮) and tap \"Install app\" or \"Add to Home screen\".")
      );
      return;
    }

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsVisible(false);
      setInstalled(true);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    setIsVisible(false);
    // Snooze prompt for 24 hours
    try {
      localStorage.setItem('agrishield_pwa_dismissed_until', String(Date.now() + 24 * 60 * 60 * 1000));
    } catch (_) {}
  };

  if (!isVisible || installed) return null;

  return (
    <AnimatePresence>
      <motion.aside
        initial={{ y: 80, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 80, opacity: 0, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 350, damping: 28 }}
        aria-label={t("auto_te.agrishield_app_installatio_3a5658cbfc", "AgriShield App Installation")}
        className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-96 z-50 pointer-events-auto"
      >
        <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950 border border-emerald-500/40 shadow-2xl shadow-emerald-950/60 backdrop-blur-xl text-white">
          <div className="flex items-start gap-3">
            {/* App Icon */}
            <div className="relative shrink-0 w-12 h-12 rounded-xl overflow-hidden border border-emerald-500/50 bg-slate-900 shadow-md">
              <img 
                src="/icon-192.png" 
                alt="AgriShield App" 
                className="w-full h-full object-cover"
                onError={(e) => { e.target.style.display = 'none'; }}
              />
              <div className="absolute inset-0 flex items-center justify-center bg-emerald-700/80 text-white font-black text-xs">
                🌾
              </div>
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0 pr-6">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-extrabold text-sm text-white tracking-tight">
                  {t("auto_te.agrishield_ai_app_3fe68eeb59", "AgriShield AI App")}
                </span>
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {t("auto_te.free_apk_pwa_60460ecc37", "Free / APK & PWA")}
                </span>
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  ⚡ {t("auto_te.100_offline_ai_73524b339b", "100% Offline AI")}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-1 line-clamp-2 leading-snug">
                {t("auto_te.zero_data_on_device_ai_sca_533b65cfb4", "Zero-data on-device AI scans in <150ms, offline farm sync, and instant crop alerts.")}
              </p>
            </div>

            {/* Close Button */}
            <button
              onClick={handleDismiss}
              aria-label={t("auto_te.dismiss_c8a59e7135", "Dismiss")}
              className="absolute top-3 right-3 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800/80 transition-colors"
            >
              <X size={15} />
            </button>
          </div>

          {/* iOS Safari Guided Helper */}
          {showIOSTip && isIOS && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="mt-2.5 p-2.5 rounded-xl bg-slate-800/90 border border-emerald-500/30 text-[11px] text-slate-200 space-y-1.5"
            >
              <p className="font-bold text-emerald-300 flex items-center gap-1.5">
                <Smartphone size={13} />
                <span>{t("auto_te.install_on_iphone_ipad_2e9478dafe", "Install on iPhone / iPad:")}</span>
              </p>
              <p className="flex items-center gap-1.5 text-slate-300">
                <span>1.</span>
                <span>{t("auto_te.tap_safari_bottom_share_bu_ef71c5c971", "Tap Safari bottom Share button")}</span>
                <Share2 size={13} className="text-emerald-400 inline" />
                <span>{t("auto_te.text_d41d8cd98f", "")}</span>
              </p>
              <p className="flex items-center gap-1.5 text-slate-300">
                <span>2.</span>
                <span>{t("auto_te.select_add_to_home_screen_65152fc0a9", "Select \"Add to Home Screen\"")}</span>
                <PlusSquare size={13} className="text-emerald-400 inline" />
                <span>{t("auto_te.text_d41d8cd98f", "")}</span>
              </p>
            </motion.div>
          )}

          {/* Action Buttons */}
          <div className="mt-3 flex items-center gap-2 pt-2 border-t border-slate-800/80">
            <button
              onClick={handleInstallClick}
              className="flex-1 py-1.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs shadow-md shadow-emerald-950 flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95"
            >
              <Download size={13} />
              <span>{t("auto_te.install_app_790f8a1160", "Install App")}</span>
            </button>

            <a
              href="https://github.com/Trivex96/AI-Crop-Disease-Detection-System/actions"
              target="_blank"
              rel="noopener noreferrer"
              className="py-1.5 px-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-emerald-300 hover:text-white font-bold text-xs flex items-center gap-1 border border-emerald-500/20 transition-colors"
              title={t("auto_te.download_android_apk_9e4e86f1e6", "Download Android APK")}
            >
              <Smartphone size={12} />
              <span>APK</span>
            </a>

            <button
              onClick={handleDismiss}
              className="py-1.5 px-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-white font-bold text-xs transition-colors cursor-pointer"
            >
              {t("auto_te.later_61057a0c84", "Later")}
            </button>
          </div>
        </div>
      </motion.aside>
    </AnimatePresence>
  );
}

