/**
 * offlineOutbox.js — True Offline-First Outbox & Background Sync Engine
 * 
 * Safely persists mutations (equipment bookings, machine status updates, diesel/driver expenses,
 * farm khata entries) into browser IndexedDB when operating with low or zero cellular signal.
 * Automatically flushes and syncs all queued changes to the cloud when online.
 */
import { getApiBaseUrl, getTargetClusterNode } from '../services/api';

const DB_NAME = 'agrishield_outbox_db';
const DB_VERSION = 1;
const STORE_NAME = 'queued_mutations';

let isFlushing = false;

/**
 * Determine whether a failed API call (or current browser state) indicates
 * offline mode / unreachable network / SW offline fallback (503).
 */
export function isOfflineOrNetworkFailure(err = null) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  if (!err.response) return true;
  if (err.response.status === 503) return true;
  return err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED';
}

const openDB = () => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported in this environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
        store.createIndex('timestamp', 'timestamp', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Queue a mutation into persistent IndexedDB outbox
 */
export async function queueMutation({
  type = 'GENERIC_MUTATION',
  endpoint,
  method = 'POST',
  payload = {},
  headers = {},
}) {
  try {
    const db = await openDB();
    const mutationRecord = {
      mutationId: 'mut_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9),
      type,
      endpoint,
      method: method.toUpperCase(),
      payload,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      timestamp: Date.now(),
      status: 'pending',
      retryCount: 0,
      error: null,
    };

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const idempKey = headers?.['Idempotency-Key'] || headers?.['idempotency-key'];

      const addRecord = () => {
        const req = store.add(mutationRecord);
        req.onsuccess = () => {
          window.dispatchEvent(new CustomEvent('agrishield:outbox-updated', { detail: mutationRecord }));
          // Attempt background sync registration if available
          if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'SyncManager' in window) {
            navigator.serviceWorker.ready.then((reg) => {
              reg.sync.register('agrishield-outbox-sync').catch(() => {});
            }).catch(() => {});
          }
          resolve({ success: true, id: req.result, mutation: mutationRecord });
        };
        req.onerror = () => reject(req.error);
      };

      if (idempKey) {
        const existingReq = store.getAll();
        existingReq.onsuccess = () => {
          const dup = (existingReq.result || []).find(
            (m) => (m?.headers?.['Idempotency-Key'] || m?.headers?.['idempotency-key']) === idempKey
          );
          if (dup) {
            resolve({ success: true, id: dup.id, mutation: dup, deduplicated: true });
          } else {
            addRecord();
          }
        };
        existingReq.onerror = addRecord;
      } else {
        addRecord();
      }
    });
  } catch (err) {
    console.error('[offlineOutbox] Failed to queue mutation:', err);
    throw err;
  }
}

/**
 * Get all pending mutations currently waiting in the outbox
 */
export async function getPendingMutations() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[offlineOutbox] Could not read outbox:', err);
    return [];
  }
}

/**
 * Remove a single successfully synced mutation by id
 */
export async function removeMutation(id) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);

      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[offlineOutbox] Failed to remove mutation:', err);
    return false;
  }
}

/**
 * Flush all pending mutations to the server sequentially
 */
export async function flushOutbox() {
  if (isFlushing) return { syncedCount: 0, inProgress: true };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { syncedCount: 0, offline: true };
  }

  isFlushing = true;
  let syncedCount = 0;

  try {
    const queue = await getPendingMutations();
    if (!queue || queue.length === 0) {
      isFlushing = false;
      return { syncedCount: 0 };
    }

    const isVercelOrLocal = typeof window !== 'undefined' && (
      window.location.hostname.includes('vercel.app') ||
      ['localhost', '127.0.0.1'].includes(window.location.hostname)
    );
    const configuredBase = getApiBaseUrl();

    // Sort chronologically
    const sortedQueue = [...queue].sort((a, b) => a.timestamp - b.timestamp);
    const syncedTypes = new Set();

    for (const item of sortedQueue) {
      // Re-verify network
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;

      const resolvedBase = configuredBase || (!isVercelOrLocal ? getTargetClusterNode(item.endpoint) : '');
      const targetUrl = item.endpoint.startsWith('http') ? item.endpoint : `${resolvedBase}${item.endpoint}`;
      
      try {
        const storage = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('token')
          ? sessionStorage
          : localStorage;
        const token =
          storage.getItem('token') ||
          storage.getItem('access_token') ||
          localStorage.getItem('token') ||
          localStorage.getItem('access_token');
        const headers = {
          ...item.headers,
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
          'X-AgriShield-Mutation-Id': item.mutationId,
        };

        const res = await fetch(targetUrl, {
          method: item.method,
          headers,
          body: item.method !== 'GET' && item.payload ? JSON.stringify(item.payload) : undefined,
        });

        if (res.ok || res.status === 201 || res.status === 204) {
          await removeMutation(item.id);
          syncedCount++;
          if (item.type) syncedTypes.add(String(item.type).toUpperCase());
        } else if (res.status >= 400 && res.status < 500) {
          // Client validation error — drop or log so queue isn't permanently stuck
          console.warn(`[offlineOutbox] Dropping unprocessable mutation #${item.id} (${res.status})`);
          await removeMutation(item.id);
        } else {
          // Server error 5xx — pause flush until server recovers
          console.warn(`[offlineOutbox] Server returned ${res.status}, pausing flush.`);
          break;
        }
      } catch (reqErr) {
        // Network dropped during transmission — stop loop
        console.debug('[offlineOutbox] Network interrupted during flush:', reqErr);
        break;
      }
    }

    if (syncedCount > 0) {
      window.dispatchEvent(new CustomEvent('agrishield:outbox-synced', { detail: { syncedCount, syncedTypes: [...syncedTypes] } }));
      window.dispatchEvent(new CustomEvent('agrishield:outbox-updated', { detail: { syncedCount } }));
      if ([...syncedTypes].some(t => t.includes('BOOKING'))) {
        window.dispatchEvent(new CustomEvent('agrishield_bookings_updated'));
      }
      if ([...syncedTypes].some(t => t.includes('EQUIPMENT') || t.includes('PROVIDER'))) {
        window.dispatchEvent(new CustomEvent('agrishield_equipment_updated'));
      }
      if ([...syncedTypes].some(t => t.includes('KHATA'))) {
        window.dispatchEvent(new CustomEvent('agrishield_khata_updated'));
      }
    }
  } finally {
    isFlushing = false;
  }

  return { syncedCount };
}

// Global auto-sync event listeners
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    setTimeout(flushOutbox, 1500);
  });

  if ('serviceWorker' in navigator && navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event?.data?.type === 'AGRISHIELD_FLUSH_OUTBOX') {
        flushOutbox();
      }
    });
  }
}
