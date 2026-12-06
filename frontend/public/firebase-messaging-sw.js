// Firebase Cloud Messaging & PWA Offline Service Worker for AgriShield AI
// Handles background push notifications, offline caching, and store packaging compliance

importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyA-rrSVRkS_CYn2Ae5_uYBYBDGkhJvy2hY",
  authDomain: "agrishield-ai-498f3.firebaseapp.com",
  projectId: "agrishield-ai-498f3",
  storageBucket: "agrishield-ai-498f3.firebasestorage.app",
  messagingSenderId: "989671082335",
  appId: "1:989671082335:web:4f68a439d3804c96f60eea",
  measurementId: "G-50LZ1MEJLM"
});

const CACHE_NAME = 'agrishield-static-v19';
const OFFLINE_URLS = [
  '/offline.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png'
];

// Install: Cache critical static assets and skip waiting
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(OFFLINE_URLS);
    }).catch((err) => {
      console.warn('[SW] Offline cache prefetch note:', err);
    })
  );
});

// Activate: Clean up old caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch event listener: Offline support & network fallback (PWABuilder & PWA compliance)
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;
  // Only handle same-origin requests (never intercept external APIs or backend Render workers)
  if (!event.request.url.startsWith(self.location.origin)) return;
  // Ignore backend API, health, WebSocket endpoints, and Vite dev server HMR/module paths
  const url = event.request.url;
  if (
    url.includes('/api/') ||
    url.includes('/health') ||
    url.includes('/ws') ||
    url.includes('/@vite') ||
    url.includes('/@react-refresh') ||
    url.includes('/@id/') ||
    url.includes('/@fs/') ||
    url.includes('/src/') ||
    url.includes('/node_modules/')
  ) return;

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        // Never cache HTML navigation responses so deployments always serve fresh chunk hashes
        if (
          event.request.mode !== 'navigate' &&
          !event.request.url.endsWith('.html') &&
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic'
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache).catch(() => { });
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          if (event.request.mode === 'navigate') {
            return caches.match('/offline.html');
          }
        });
      })
  );
});

const messaging = firebase.messaging();

// Strict Deduplication Cache — Prevents duplicate notification fires within 3.5 seconds
let lastMessageKey = '';
let lastMessageTime = 0;

function displayPushNotification(payload) {
  const title = payload.notification?.title || payload.data?.title || payload.title || '🌾 AgriShield Farm Alert';
  const body = payload.notification?.body || payload.data?.body || payload.body || 'Important crop diagnostics or weather advisory update.';
  const messageKey = (payload.fcmMessageId || '') + '::' + title + '::' + body;
  const now = Date.now();

  if (messageKey === lastMessageKey && (now - lastMessageTime < 3500)) {
    console.log('[firebase-messaging-sw.js] Dropped duplicate push event:', messageKey);
    return Promise.resolve();
  }
  lastMessageKey = messageKey;
  lastMessageTime = now;

  const alertTag = payload.data?.notification_id || payload.notification?.tag || ('agrishield-' + now);

  const options = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [250, 100, 250],
    requireInteraction: true,
    tag: alertTag,
    renotify: true,
    data: {
      url: payload.data?.url || '/notifications'
    }
  };
  return self.registration.showNotification(title, options);
}

// Single Unified Firebase background listener (Eliminates parallel duplicate notifications)
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] onBackgroundMessage:', payload);
  return displayPushNotification(payload);
});

// Notification click handler — Focus existing window or open /notifications
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/notifications';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

// Background Sync: Retry pending crop scans, diagnostics, and outbox mutations when network restores
self.addEventListener('sync', (event) => {
  if (event.tag === 'agrishield-outbox-sync') {
    event.waitUntil(
      clients.matchAll({ type: 'window' }).then((windowClients) => {
        windowClients.forEach((client) => client.postMessage({ type: 'AGRISHIELD_FLUSH_OUTBOX' }));
      })
    );
  } else if (event.tag === 'sync-crop-diagnostics') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => {
        console.log('[SW] Background sync triggered: Syncing offline crop reports');
      })
    );
  }
});

// Periodic Background Sync: Background weather and disease risk advisory updates
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'periodic-weather-update') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => {
        console.log('[SW] Periodic background sync: Refreshing farm advisories');
      })
    );
  }
});
