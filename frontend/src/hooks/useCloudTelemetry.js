import { useState, useEffect, useCallback } from 'react';
import { getCloudTelemetry, subscribeCloudTelemetry, pingBackend } from '../services/keepAlive';

/**
 * useCloudTelemetry hook
 * Provides real-time server connection state, roundtrip ping latency, and cold-start progress.
 */
export function useCloudTelemetry() {
  const [telemetry, setTelemetry] = useState(() => getCloudTelemetry());
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeCloudTelemetry((nextState) => {
      setTelemetry(nextState);
    });
    return unsubscribe;
  }, []);

  const refreshLiveness = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await pingBackend();
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  return {
    ...telemetry,
    isRefreshing,
    refreshLiveness,
  };
}
