import React from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Zap, WifiOff } from 'lucide-react';
import { useCloudTelemetry } from '../../hooks/useCloudTelemetry';
import { useOfflineOutbox } from '../../hooks/useOfflineOutbox';

/**
 * Clean Offline & Outbox Sync Status Pill
 * - Hidden during normal online operation (zero millisecond clutter in the navbar)
 * - Appears only when offline or when queued offline mutations are waiting to sync
 */
export default function CloudTelemetryPill({ className = '' }) {
  const { t } = useTranslation();
  const { status, isRefreshing, refreshLiveness } = useCloudTelemetry();
  const { pendingCount, flushNow, isSyncing } = useOfflineOutbox();

  if (status === 'offline') {
    return (
      <button
        type="button"
        onClick={refreshLiveness}
        title={t('telemetry.offline_tip', 'Device offline — Local cached database active. Tap to test network.')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-bold shadow-xs hover:bg-rose-100 transition-all ${className}`}
      >
        <WifiOff className="w-3.5 h-3.5 text-rose-500 animate-pulse shrink-0" />
        <span className="hidden sm:inline">{t('telemetry.offline', 'Offline Mode')}</span>
        <span className="sm:hidden">{t('telemetry.offline_short', 'Offline')}</span>
        {pendingCount > 0 && (
          <span className="ml-0.5 inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-black">
            {pendingCount}
          </span>
        )}
      </button>
    );
  }

  // When online and pending offline mutations exist in IndexedDB outbox, show sync pill
  if (pendingCount > 0) {
    return (
      <button
        type="button"
        onClick={flushNow}
        disabled={isSyncing || isRefreshing}
        title={t('telemetry.sync_queued_tip', { defaultValue: '{{count}} offline actions queued for sync. Click to sync now.', count: pendingCount })}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-bold shadow-xs hover:bg-amber-100 transition-all cursor-pointer ${className}`}
      >
        <Zap className={`w-3.5 h-3.5 text-amber-500 shrink-0 ${isSyncing ? 'animate-spin' : 'animate-pulse'}`} />
        <span className="hidden sm:inline">{isSyncing ? t('telemetry.syncing', 'Syncing...') : t('telemetry.sync_count', { defaultValue: 'Sync ({{count}})', count: pendingCount })}</span>
        <span className="sm:hidden">{pendingCount}</span>
        <RefreshCw className={`w-3 h-3 text-amber-600 ${isSyncing ? 'animate-spin' : ''}`} />
      </button>
    );
  }

  // Online with 0 pending outbox mutations: render nothing so header stays clean (no ms badge)
  return null;
}
