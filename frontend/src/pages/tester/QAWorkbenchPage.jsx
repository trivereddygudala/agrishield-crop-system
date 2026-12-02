import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Database,
  WifiOff,
  Trash2,
  Cpu,
  FlaskConical,
} from 'lucide-react';
import API from '../../services/api';
import { getPendingMutations, removeMutation } from '../../utils/offlineOutbox';
import { useOfflineOutbox } from '../../hooks/useOfflineOutbox';
import { useToast } from '../../components/ui/toast';

export default function QAWorkbenchPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const { pendingCount, isSyncing, flushNow } = useOfflineOutbox();
  const [outboxItems, setOutboxItems] = useState([]);
  const [simAlarmsEnabled, setSimAlarmsEnabled] = useState(() => {
    try {
      return localStorage.getItem('sim_hardware_alarms') !== 'false';
    } catch (_) {
      return true;
    }
  });
  const [probeResults, setProbeResults] = useState(null);
  const [isProbing, setIsProbing] = useState(false);

  const loadOutbox = useCallback(async () => {
    const items = await getPendingMutations();
    setOutboxItems(Array.isArray(items) ? items : []);
  }, []);

  useEffect(() => {
    loadOutbox();
    window.addEventListener('agrishield:outbox-updated', loadOutbox);
    window.addEventListener('agrishield:outbox-synced', loadOutbox);
    return () => {
      window.removeEventListener('agrishield:outbox-updated', loadOutbox);
      window.removeEventListener('agrishield:outbox-synced', loadOutbox);
    };
  }, [loadOutbox]);

  const handleToggleSimAlarms = () => {
    const next = !simAlarmsEnabled;
    setSimAlarmsEnabled(next);
    try {
      localStorage.setItem('sim_hardware_alarms', String(next));
    } catch (_) {}
    toast.info(
      t('qa.sim_alarms_updated', 'Hardware Simulator Updated'),
      next
        ? t('qa.sim_alarms_on', 'Synthetic ESP32 battery alarms enabled for QA testing.')
        : t('qa.sim_alarms_off', 'Synthetic ESP32 battery alarms disabled.')
    );
  };

  const handleRunClusterProbe = async () => {
    setIsProbing(true);
    const t0 = performance.now();
    try {
      const [healthRes, clusterRes] = await Promise.allSettled([
        API.get('/health'),
        API.get('/cluster/status'),
      ]);
      const elapsedMs = Math.round(performance.now() - t0);
      setProbeResults({
        elapsedMs,
        healthOk: healthRes.status === 'fulfilled',
        clusterData: clusterRes.status === 'fulfilled' ? clusterRes.value?.data : null,
        checkedAt: new Date().toLocaleTimeString(),
      });
    } finally {
      setIsProbing(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <FlaskConical className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              {t('qa.workbench_title', 'QA Diagnostics & Offline Outbox Workbench')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('qa.workbench_subtitle', 'Inspect IndexedDB background sync mutations, simulate hardware alerts, and benchmark gateway liveness.')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRunClusterProbe}
          disabled={isProbing}
          className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition-all self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${isProbing ? 'animate-spin' : ''}`} />
          <span>{t('qa.run_probe_btn', 'Run Gateway Probe')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: IndexedDB Outbox Inspector */}
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-amber-500" />
              <span>{t('qa.outbox_inspector', 'IndexedDB Offline Outbox')} ({pendingCount})</span>
            </h2>
            <button
              type="button"
              onClick={flushNow}
              disabled={isSyncing}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black cursor-pointer disabled:opacity-50"
            >
              {isSyncing ? t('telemetry.syncing', 'Syncing...') : t('qa.flush_now_btn', 'Flush Queue Now')}
            </button>
          </div>

          {outboxItems.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
              <span>{t('qa.outbox_empty', 'All local mutations are synchronized (0 pending).')}</span>
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {outboxItems.map((item) => (
                <div key={item.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-mono">
                        {item.method}
                      </span>
                      <span className="truncate">{item.type}</span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">{item.endpoint}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await removeMutation(item.id);
                      await loadOutbox();
                    }}
                    className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    title={t('common.delete', 'Remove')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Card 2: Hardware Simulator & Cluster Telemetry */}
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Cpu className="w-4 h-4 text-indigo-500" />
            <span>{t('qa.hardware_probe_title', 'Hardware Simulator & Cluster Telemetry')}</span>
          </h2>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <WifiOff className="w-4 h-4 text-rose-500" />
                <span>{t('qa.sim_esp32_alerts', 'Simulate ESP32 Battery Alerts')}</span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t('qa.sim_esp32_desc', 'Injects mock battery alerts only for QA Tester sessions.')}
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleSimAlarms}
              className={`px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer transition-all ${
                simAlarmsEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {simAlarmsEnabled ? t('common.enabled', 'Enabled') : t('common.disabled', 'Disabled')}
            </button>
          </div>

          {probeResults && (
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1.5 text-xs">
              <div className="flex items-center justify-between font-black">
                <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <Activity className="w-4 h-4" />
                  <span>{probeResults.healthOk ? 'Main Gateway Healthy' : 'Gateway Reachability Warning'}</span>
                </span>
                <span className="font-mono">{probeResults.elapsedMs}ms</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Checked at {probeResults.checkedAt}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
