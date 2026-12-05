// Non-blocking Google Fonts activation (CSP-safe without inline event handlers)
(function () {
  var gf = document.getElementById('google-fonts-css');
  if (gf && gf.media !== 'all') {
    gf.addEventListener('load', function () {
      gf.media = 'all';
    });
    if (gf.sheet) {
      gf.media = 'all';
    }
  }

  // Clean up legacy non-firebase workers only if obsolete sw.js is detected; never touch firebase-messaging-sw.js
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (registrations) {
      for (var i = 0; i < registrations.length; i++) {
        var r = registrations[i];
        var sw = r.active || r.waiting || r.installing;
        var script = sw ? (sw.scriptURL || '') : '';
        if (script && script.indexOf('firebase-messaging-sw.js') === -1 && script.indexOf('sw.js') !== -1) {
          r.unregister();
        }
      }
    }).catch(function () {});

    // Explicit PWA Service Worker Registration on Page Boot
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' })
        .catch(function (err) {
          console.warn('[AgriShield PWA] Service Worker registration note:', err);
        });
    });
  }

  // Global Runtime Error Catcher - Never leave the screen completely blank
  window.__agrishieldHardRefresh = function () {
    var finish = function () {
      var sep = window.location.search ? '&' : '?';
      window.location.replace(window.location.pathname + window.location.search + sep + '_cb=' + Date.now());
    };
    try {
      var tasks = [];
      if ('caches' in window) {
        tasks.push(caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }));
      }
      if ('serviceWorker' in navigator) {
        tasks.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        }));
      }
      Promise.all(tasks).then(finish, finish);
    } catch (_) {
      finish();
    }
  };

  window.addEventListener('error', function (event) {
    console.error('[AgriShield Global Error]:', event.error || event.message);
    var root = document.getElementById('root');
    if (root && (!root.innerHTML || root.innerHTML.trim() === '')) {
      var errDiv = document.getElementById('global-error-card');
      if (!errDiv) {
        errDiv = document.createElement('div');
        errDiv.id = 'global-error-card';
        errDiv.setAttribute('style', 'position:fixed;inset:0;background:#090d16;color:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:sans-serif;z-index:99999;');
        errDiv.innerHTML = '<div style="background:#111827;border:1px solid #1f293d;padding:28px;border-radius:16px;max-width:480px;box-shadow:0 10px 30px rgba(0,0,0,0.5);">' +
          '<h2 style="color:#ef4444;font-size:1.3rem;margin-bottom:8px;font-weight:700;">App Reload Required</h2>' +
          '<p style="color:#cbd5e1;font-size:0.9rem;margin-bottom:18px;">Cached service assets were refreshed. Tap below to launch the live interface.</p>' +
          '<button id="agrishield-hard-refresh-btn" type="button" style="background:#10b981;color:#fff;border:none;padding:12px 24px;border-radius:10px;font-weight:700;cursor:pointer;font-size:0.95rem;">' +
          'Hard Refresh App' +
          '</button>' +
          '</div>';
        document.body.appendChild(errDiv);
        var btn = document.getElementById('agrishield-hard-refresh-btn');
        if (btn) {
          btn.addEventListener('click', window.__agrishieldHardRefresh);
        }
      }
    }
  });
})();
