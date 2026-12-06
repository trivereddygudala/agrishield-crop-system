import { lazy } from 'react';

/**
 * Enhanced React.lazy wrapper that automatically catches chunk loading / dynamic import errors
 * (e.g. "Failed to fetch dynamically imported module" caused by new Vercel deployments replacing old asset hashes)
 * and automatically triggers a clean page reload to load the latest build assets without crashing.
 */
const CHUNK_RETRY_STORAGE_KEY = 'chunk_retry_refreshed_at';
const RETRY_COOLDOWN_MS = 15000;

const isChunkLoadError = (error) => {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk') ||
    msg.includes('importing a module script failed') ||
    msg.includes('failed to fetch')
  );
};

export const lazyWithRetry = (componentImport) =>
  lazy(async () => {
    try {
      const component = await componentImport();
      try {
        window.sessionStorage.removeItem(CHUNK_RETRY_STORAGE_KEY);
      } catch (_) {}
      return component;
    } catch (error) {
      console.warn('[Vite Dynamic Import] Module loading failed:', error);

      // Never trigger auto-reload loops in Vite dev mode or for non-chunk runtime/syntax errors
      const isDev = Boolean(import.meta?.env?.DEV);
      if (!isDev && isChunkLoadError(error)) {
        try {
          const lastRetryAt = Number(window.sessionStorage.getItem(CHUNK_RETRY_STORAGE_KEY) || '0');
          if (!lastRetryAt || Date.now() - lastRetryAt > RETRY_COOLDOWN_MS) {
            window.sessionStorage.setItem(CHUNK_RETRY_STORAGE_KEY, String(Date.now()));
            window.location.reload();
            return new Promise(() => {}); // Suspend until reload takes effect
          }
        } catch (_) {}
      }

      // Surface clean error to Vite overlay (dev) or ErrorBoundary (prod)
      throw error;
    }
  });

export default lazyWithRetry;
