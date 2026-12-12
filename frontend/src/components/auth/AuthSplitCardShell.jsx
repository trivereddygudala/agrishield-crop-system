import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Globe, Languages, Leaf, PlayCircle, ShieldCheck, Sprout } from 'lucide-react';
import AgriShieldWatermark from './AgriShieldWatermark';

/**
 * Shared responsive split auth shell:
 * - Desktop (lg+): 12-column obsidian glass card with scenic farm editorial panel on the left
 * - Mobile (<1024px): crisp focused single-column card with zero distraction
 */
const AuthSplitCardShell = ({
  backLabel = 'Return to Main Page',
  currentLangName = 'English',
  onOpenLangModal,
  panelBadge = 'AgriShield Guard v2.0',
  panelTitle = 'Smart AI Protection for Every Acre',
  panelDesc = 'Diagnose leaf diseases, identify weeds and crop flora, and verify agrochemical labels in seconds.',
  stepProgressPct = null,
  children,
}) => {
  return (
    <main
      className="relative min-h-screen w-full flex flex-col items-center p-4 sm:p-6 bg-cover bg-center select-none overflow-x-hidden overflow-y-auto"
      style={{ backgroundImage: `url('/images/farmer_auth_bg.webp')` }}
    >
      {/* Calm obsidian atmospheric scrim */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#050a10]/90 via-[#07111a]/75 to-[#050a10]/95 backdrop-blur-[3px] pointer-events-none" />

      <div className="my-auto w-full max-w-md lg:max-w-5xl relative z-20 flex flex-col items-center">
        {/* Top Navigation Bar: Return to Main Page + Language Switcher */}
        <div className="w-full flex items-center justify-between mb-3 lg:mb-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-bold text-white transition-all backdrop-blur-md shadow-lg"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400" />
            <span>{backLabel}</span>
          </Link>

          <button
            type="button"
            onClick={onOpenLangModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-bold text-white transition-all backdrop-blur-md shadow-lg cursor-pointer"
          >
            <Globe className="w-4 h-4 text-emerald-400" />
            <span>{currentLangName}</span>
          </button>
        </div>

        {/* Central Split / Mobile Glass Card */}
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="w-full rounded-3xl bg-[#081018]/92 backdrop-blur-2xl border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.85)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 text-white"
        >
          {/* Left Editorial Field Trust Panel (Desktop lg+) */}
          <div
            className="hidden lg:flex lg:col-span-5 relative flex-col justify-between p-8 border-r border-white/10 bg-cover bg-center overflow-hidden"
            style={{ backgroundImage: `url('/images/farmer_auth_bg.webp')` }}
          >
            <div className="absolute inset-0 bg-gradient-to-t from-[#060d14] via-[#060d14]/82 to-emerald-950/55" />
            <div className="absolute -bottom-12 -right-12 pointer-events-none select-none opacity-[0.14] text-emerald-400">
              <AgriShieldWatermark className="w-72 h-72" />
            </div>

            <div className="relative z-10 space-y-5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold tracking-wide">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{panelBadge}</span>
              </span>

              <div className="space-y-3">
                <h2
                  className="text-2xl xl:text-3xl font-extrabold text-white leading-tight tracking-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {panelTitle}
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">{panelDesc}</p>
              </div>
            </div>

            {/* 3 Compact Agritech Highlights */}
            <div className="relative z-10 space-y-2.5 my-6">
              <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                  <Leaf className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">1,252 Crop &amp; Disease Classes</p>
                  <p className="text-[11px] text-slate-300">Fast PyTorch leaf &amp; label diagnostics</p>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0">
                  <Languages className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">8 Indian Languages + Voice</p>
                  <p className="text-[11px] text-slate-300">Audio step-help and native spray guides</p>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
                  <Sprout className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white">Free 4-Digit Quick PIN</p>
                  <p className="text-[11px] text-slate-300">No OTP delays — instant field login</p>
                </div>
              </div>
            </div>

            <div className="relative z-10 pt-4 border-t border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-400 font-medium">Need a visual guide?</span>
              <Link
                to="/#video-guides"
                className="inline-flex items-center gap-1.5 font-bold text-emerald-300 hover:text-emerald-200 transition-colors"
              >
                <PlayCircle className="w-4 h-4" />
                <span>Watch Videos</span>
              </Link>
            </div>
          </div>

          {/* Right Form Surface */}
          <div className="lg:col-span-7 relative flex flex-col">
            {/* Top Slim Progress / Accent Bar */}
            <div className="h-1.5 w-full bg-white/5 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-400 transition-all duration-300"
                style={{ width: stepProgressPct !== null ? `${stepProgressPct}%` : '100%' }}
              />
            </div>

            <div className="p-5 sm:p-7 flex-1 flex flex-col justify-center">{children}</div>
          </div>
        </motion.div>
      </div>
    </main>
  );
};

export default AuthSplitCardShell;
