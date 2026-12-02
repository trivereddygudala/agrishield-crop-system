import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { getPendingMutations, flushOutbox, queueMutation } from '../utils/offlineOutbox';
import { useToast } from '../components/ui/toast';

/**
 * useOfflineOutbox hook
 * Manages reactive offline mutation queue and automatic background synchronization.
 */
export function useOfflineOutbox() {
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const toast = useToast();
  const { t } = useTranslation();

  const refreshCount = useCallback(async () => {
    try {
      const items = await getPendingMutations();
      setPendingCount(items.length);
    } catch (_) {
      setPendingCount(0);
    }
  }, []);

  const triggerFlush = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await flushOutbox();
      await refreshCount();
      return result;
    } finally {
      setIsSyncing(false);
    }
  }, [refreshCount]);

  useEffect(() => {
    refreshCount();

    const handleUpdated = () => {
      refreshCount();
    };

    const handleSynced = (e) => {
      const count = e.detail?.syncedCount || 0;
      if (count > 0 && toast && toast.success) {
        toast.success(
          `⚡ ${t('outbox.synced_title', 'Cloud Synced')}`,
          t(
            count === 1 ? 'outbox.synced_desc_one' : 'outbox.synced_desc_other',
            count === 1
              ? '{{count}} offline action was synchronized to the cloud.'
              : '{{count}} offline actions were synchronized to the cloud.',
            { count }
          )
        );
      }
      refreshCount();
    };

    window.addEventListener('agrishield:outbox-updated', handleUpdated);
    window.addEventListener('agrishield:outbox-synced', handleSynced);

    // Initial sync attempt if network is already online
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      triggerFlush();
    }

    return () => {
      window.removeEventListener('agrishield:outbox-updated', handleUpdated);
      window.removeEventListener('agrishield:outbox-synced', handleSynced);
    };
  }, [refreshCount, triggerFlush, toast]);

  return {
    pendingCount,
    isSyncing,
    flushNow: triggerFlush,
    queueAction: queueMutation,
  };
}
