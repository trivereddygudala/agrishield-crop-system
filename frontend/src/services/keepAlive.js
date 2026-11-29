/**
 * keepAlive.js — Real-Time Cloud Telemetry & Cold-Start Liveness Engine
 * 
 * Prevents Render Free Tier cold starts by silently pinging the backend /health endpoint,
 * while measuring real-time roundtrip latency (ms) and detecting cloud boot/warming phases.
 */

const PING_INTERVAL_MS = 60 * 1000; // 60s active liveness ping
const HEALTH_ENDPOINT = '/health';

let intervalId = null;
let isRunning = false;
const listeners = new Set();

let telemetry = {
  status: 'connected', // 'connected' | 'warming' | 'offline'
  latencyMs: 38,
  lastChecked: Date.now(),
  isWarming: false,
  warmingStartedAt: null,
  errorMessage: null,
};

function notifyListeners() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('agrishield:cloud-telemetry', { detail: { ...telemetry } }));
  }
  listeners.forEach((cb) => {
    try { cb({ ...telemetry }); } catch (_) {}
  });
}

/**
 * Perform a real-time latency ping to the backend health endpoint
 */
export async function pingBackend() {
  if (typeof window === 'undefined') return telemetry;

  // Check physical device network
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    telemetry = {
      ...telemetry,
      status: 'offline',
      latencyMs: null,
      lastChecked: Date.now(),
      isWarming: false,
      errorMessage: 'Device is offline',
    };
    notifyListeners();
    return telemetry;
  }

  const baseUrl = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace(/\/+$/, '')
    : '';

  const start = performance.now();

  try {
    let signal = undefined;
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      try {
        signal = AbortSignal.timeout(9000);
      } catch (_) {}
    }

    const res = await fetch(`${baseUrl}${HEALTH_ENDPOINT}`, {
      method: 'GET',
      cache: 'no-store',
      signal: signal,
    });

    const elapsed = Math.round(performance.now() - start);

    if (res.ok) {
      telemetry = {
        status: 'connected',
        latencyMs: elapsed,
        lastChecked: Date.now(),
        isWarming: false,
        warmingStartedAt: null,
        errorMessage: null,
      };
    } else {
      telemetry = {
        ...telemetry,
        status: 'warming',
        latencyMs: elapsed,
        lastChecked: Date.now(),
        isWarming: true,
        warmingStartedAt: telemetry.warmingStartedAt || Date.now(),
        errorMessage: `HTTP ${res.status}`,
      };
    }
  } catch (err) {
    const elapsed = Math.round(performance.now() - start);
    // Network timeout or cold start sleep
    telemetry = {
      ...telemetry,
      status: 'warming',
      latencyMs: elapsed > 1000 ? elapsed : null,
      lastChecked: Date.now(),
      isWarming: true,
      warmingStartedAt: telemetry.warmingStartedAt || Date.now(),
      errorMessage: 'Connecting to Cloud instance...',
    };
  }

  notifyListeners();
  return telemetry;
}

/**
 * Get current telemetry snapshot synchronously
 */
export function getCloudTelemetry() {
  return { ...telemetry };
}

/**
 * Subscribe to cloud telemetry updates
 */
export function subscribeCloudTelemetry(callback) {
  listeners.add(callback);
  callback({ ...telemetry });
  return () => listeners.delete(callback);
}

/**
 * Start the keep-alive heartbeat
 */
export function startKeepAlive() {
  if (isRunning) return;
  isRunning = true;

  // Immediate ping on boot
  pingBackend();

  // Listen to browser network changes
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => pingBackend());
    window.addEventListener('offline', () => {
      telemetry = { ...telemetry, status: 'offline', lastChecked: Date.now() };
      notifyListeners();
    });
  }

  // Periodic liveness check
  intervalId = setInterval(pingBackend, PING_INTERVAL_MS);
}

/**
 * Stop the keep-alive heartbeat
 */
export function stopKeepAlive() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  isRunning = false;
}
