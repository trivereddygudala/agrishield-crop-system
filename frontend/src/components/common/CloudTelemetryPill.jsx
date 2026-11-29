import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, RefreshCw, Zap, WifiOff, Cloud } from 'lucide-react';
import { useCloudTelemetry } from '../../hooks/useCloudTelemetry';
import { useOfflineOutbox } from '../../hooks/useOfflineOutbox';

export default function CloudTelemetryPill({ className = '' }) {
  const { t } = useTranslation();
  const { status, latencyMs, isWarming, warmingStartedAt, isRefreshing, refreshLiveness } = useCloudTelemetry();
  const { pendingCount, flushNow, isSyncing } = useOfflineOutbox();
  const [countdown, setCountdown] = useState(20);

  // Warmup countdown timer (typically Render free tier takes ~15-25 seconds to spin up)
  useEffect(() => {
    if (!isWarming) {
      setCountdown(20);
      return;
    }
    const interval = setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [isWarming]);

  if (status === 'offline') {
    return (
      <button
        type="button"
        onClick={refreshLiveness}
        title={t('telemetry.offline_tip', 'Device offline — Local cached database active. Tap to test network.')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-bold shadow-xs hover:bg-rose-100 transition-all ${className}`}
      >
        <WifiOff className="w-3.5 h-3.5 text-rose-500 animate-pulse shrink-0" />
        <span className="hidden sm:inline">{t('telemetry.offline', 'Local DB')}</span>
        <span className="sm:hidden">Offline</span>
      </button>
    );
  }

  if (status === 'warming' || isWarming) {
    return (
      <button
        type="button"
        onClick={refreshLiveness}
        title={t('telemetry.warming_tip', 'Cloud backend is waking up from standby. Please wait ~15s.')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-bold shadow-xs hover:bg-amber-100 transition-all ${className}`}
      >
        <RefreshCw className={`w-3.5 h-3.5 text-amber-500 shrink-0 ${isRefreshing ? 'animate-spin' : 'animate-spin'}`} />
        <span className="hidden sm:inline">{t('telemetry.warming_long', `Waking Cloud (~${countdown}s)`)}</span>
        <span className="sm:hidden">~{countdown}s</span>
      </button>
    );
  }

  // Connected state: show real ms latency
  const isFast = latencyMs !== null && latencyMs < 200;
  const isMedium = latencyMs !== null && latencyMs >= 200 && latencyMs < 600;

  return (
    <button
      type="button"
      onClick={refreshLiveness}
      title={t('telemetry.connected_tip', `Backend active (${latencyMs ?? '--'}ms). Click to test ping.`)}
      className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-emerald-300 dark:hover:border-emerald-800 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition-all ${className}`}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
          isFast ? 'bg-emerald-400' : isMedium ? 'bg-amber-400' : 'bg-orange-400'
        }`} />
        <span className={`relative inline-flex rounded-full h-2 w-2 ${
          isFast ? 'bg-emerald-500' : isMedium ? 'bg-amber-500' : 'bg-orange-500'
        }`} />
      </span>

      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
        {latencyMs !== null ? `${latencyMs}ms` : 'Active'}
      </span>

      <span className="text-slate-400 dark:text-slate-500 font-normal hidden md:inline">
        | Cloud
      </span>

      {pendingCount > 0 && (
        <span
          onClick={(e) => {
            e.stopPropagation();
            flushNow();
          }}
          className="ml-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-black uppercase tracking-wider animate-pulse hover:bg-amber-600 cursor-pointer"
          title={`${pendingCount} offline actions queued for sync. Click to flush now.`}
        >
          <Zap className={`w-2.5 h-2.5 ${isSyncing ? 'animate-spin' : ''}`} />
          {pendingCount}
        </span>
      )}

      <RefreshCw className={`w-3 h-3 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-transform ${isRefreshing ? 'animate-spin text-emerald-600' : 'group-hover:rotate-180'}`} />
    </button>
  );
}
