import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import NavbarSceneRenderer from './animations/NavbarSceneRenderer';
import { getUserReadNotificationIds } from '../utils/notificationStorage';
import { useNavbarTheme } from '../hooks/useNavbarTheme';
import {
  Leaf,
  Menu,
  Camera,
  X,
  LayoutDashboard,
  History,
  User,
  Settings as SettingsIcon,
  LogOut,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Loader as LoaderIcon,
  Bell,
  BellRing,
  Bot,
  BarChart2,
  Cpu,
  FileText,
  Sprout,
  AlertTriangle,
  TrendingUp,
  Store,
  Globe,
  CloudRain,
  Droplets,
  BatteryWarning,
  WifiOff,
  Wifi,
  Bluetooth,
  BluetoothOff,
  Battery,
  BatteryLow,
  BatteryMedium,
  BatteryFull,
  BatteryCharging,
  CheckCheck,
  Activity,
  Sun,
  Moon,
  HelpCircle,
  ShieldCheck,
  Search,
  Sparkles,
  Users,
  HardDrive,
  Sliders,
  UploadCloud,
  Radio,
  Clock,
  Truck,
  Calendar,
  Headphones,
  ShieldAlert,
  Fingerprint
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFarm } from '../context/FarmContext';
import { useWebSocket } from '../context/WebSocketContext';
import { useHardwareMode } from '../hooks/useHardwareMode';
import API from '../services/api';
import Breadcrumbs from './Breadcrumbs';
import LogoutOverlay from './animations/LogoutOverlay';
import { SUPPORTED_LANGUAGES } from '../data/languages';
import { popDeviceNotification } from '../utils/deviceNotification';
import CloudTelemetryPill from './common/CloudTelemetryPill';
import { useCommandPalette } from '../hooks/useCommandPalette';
import CommandPaletteModal from './common/CommandPaletteModal';
import GlobalLanguageSwitcher from './common/GlobalLanguageSwitcher';
import { resolvePortalRole, getPortalSearchMeta } from '../utils/portalSearchIndex';

// Import primitive UI helpers for backwards compatibility
import {
  Button as UIPrimitiveButton,
  Card as UIPrimitiveCard,
  Badge as UIPrimitiveBadge,
  Alert as UIPrimitiveAlert,
  Skeleton as UIPrimitiveSkeleton,
  Spinner as UIPrimitiveSpinner
} from './ui/index';

// Priority colour helpers for notification system
const PRIORITY_COLORS = {
  Critical: { bg: 'bg-rose-100 dark:bg-rose-950/60', text: 'text-rose-700 dark:text-rose-300', dot: 'bg-rose-500', border: 'border-rose-200' },
  High: { bg: 'bg-amber-100 dark:bg-amber-950/60', text: 'text-amber-700 dark:text-amber-300', dot: 'bg-amber-500', border: 'border-amber-200' },
  Medium: { bg: 'bg-orange-100 dark:bg-orange-950/60', text: 'text-orange-700 dark:text-orange-300', dot: 'bg-orange-500', border: 'border-orange-200' },
  Low: { bg: 'bg-emerald-100 dark:bg-emerald-950/60', text: 'text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500', border: 'border-emerald-200' },
};

const CATEGORY_ICONS = {
  disease: AlertTriangle,
  weather: CloudRain,
  soil: Droplets,
  irrigation: Droplets,
  battery: BatteryWarning,
  device: WifiOff,
  system: Activity,
  recommendation: Activity,
  Disease: AlertTriangle,
  Weather: CloudRain,
  Irrigation: Droplets,
  Battery: BatteryWarning,
  Device: WifiOff,
  System: Activity,
};

import { timeAgo, formatDateTime } from '../utils/dateUtils';

// 1. Button (Delegates to standardized UI primitive)
export const Button = ({ children, variant = 'primary', size = 'md', loading = false, disabled = false, className = '', ...props }) => (
  <UIPrimitiveButton variant={variant} size={size} isLoading={loading} disabled={disabled} className={className} {...props}>
    {children}
  </UIPrimitiveButton>
);

// 2. Card (Delegates to standardized UI primitive)
export const Card = ({ children, className = '', hover = true, glass = false, ...props }) => (
  <UIPrimitiveCard hover={hover} glass={glass} className={className} {...props}>
    {children}
  </UIPrimitiveCard>
);

// 3. Loader
export const Loader = ({ size = 'md', className = '' }) => (
  <UIPrimitiveSpinner size={size} className={className} />
);

// 4. LoadingScreen
export const LoadingScreen = ({ text = 'Verifying crop status...' }) => (
  <div className="fixed inset-0 bg-slate-950/30 backdrop-blur-md flex flex-col items-center justify-center z-[120]">
    <div className="bg-white/90 dark:bg-slate-900/90 p-8 rounded-3xl shadow-2xl border border-white/20 flex flex-col items-center max-w-sm text-center">
      <div className="relative flex items-center justify-center mb-4">
        <div className="absolute inset-0 bg-emerald-100 dark:bg-emerald-950/50 rounded-full animate-ping opacity-75 h-16 w-16" />
        <div className="relative bg-emerald-600 p-4 rounded-full text-white shadow-lg shadow-emerald-600/30">
          <Leaf className="h-8 w-8 animate-pulse" />
        </div>
      </div>
      <h3 className="font-bold text-slate-900 dark:text-slate-100 text-lg mb-1">AgriShield AI</h3>
      <p className="text-xs text-slate-500 dark:text-slate-400">{text}</p>
    </div>
  </div>
);

// 5. Modal
export const Modal = ({ isOpen, onClose, title, children, footerActions }) => {
  useEffect(() => {
    const handleEscape = (e) => { if (e.key === 'Escape') onClose(); };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity" onClick={onClose} />
      <div className="relative bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden z-10">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-lg">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 rounded-xl p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-6 py-4 overflow-y-auto max-h-[70vh]">
          {children}
        </div>
        {footerActions && (
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
            {footerActions}
          </div>
        )}
      </div>
    </div>
  );
};

// 6. Toast Notification
export const Toast = ({ message, type = 'success', onClose, duration = 4000 }) => {
  useEffect(() => {
    const timer = setTimeout(() => { onClose(); }, duration);
    return () => clearTimeout(timer);
  }, [onClose, duration]);

  const typeStyles = {
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-800',
    error: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-800',
    warning: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-800',
    info: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-800'
  };

  return (
    <div className={`fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-[110] flex items-center p-4 rounded-2xl border shadow-xl max-w-[calc(100vw-32px)] sm:max-w-sm ${typeStyles[type]}`}>
      <span className="text-sm font-medium mr-6">{message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="ml-auto text-slate-400 hover:text-slate-600 rounded-lg min-w-[24px] min-h-[24px] p-1.5 flex items-center justify-center shrink-0"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

// 7. Navbar Component
// Isolated Zero-Overhead Header Clock (Prevents Navbar from re-rendering every second)
const LiveClock = React.memo(() => {
  const [time, setTime] = useState('');
  useEffect(() => {
    const updateTime = () => {
      setTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);
  return (
    <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-xs font-bold text-slate-700 dark:text-slate-200 font-mono shadow-sm transition-all hover:border-emerald-500/30">
      <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-pulse shrink-0" />
      <span className="tabular-nums tracking-wide">{time || '--:--:--'}</span>
    </div>
  );
});

export const Navbar = ({ sidebarOpen, setSidebarOpen }) => {
  const { user, logout, updateProfile } = useAuth();
  const { theme } = useNavbarTheme();
  const { hardwareMode } = useHardwareMode();
  const { isOpen: isCmdOpen, open: openCmd, close: closeCmd } = useCommandPalette();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const portalSearchMeta = getPortalSearchMeta(resolvePortalRole(user), t);
  const { activeFarm, farms, setActiveFarm, createFarm, profileCompleted } = useFarm();

  // Global WebSocket Context hook - authoritative owner of real-time state and unread count
  const { connectionStatus, lastMessageTime, lastTelemetry, deviceStatusMap, unreadCount, setUnreadCount, refreshUnreadCount, latestAlert } = useWebSocket();

  // Local states
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // Sync HTML lang attribute to activate regional fallback fonts in index.css
  useEffect(() => {
    const activeLang = i18n.language ? i18n.language.split('-')[0] : 'en';
    document.documentElement.lang = activeLang;
  }, [i18n.language]);

  // Strict 1-to-3 Preferred Languages for the whole website
  const [preferredLanguages, setPreferredLanguages] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('agrishield_preferred_languages'));
      if (Array.isArray(cached) && cached.length > 0) return cached.slice(0, 3);
    } catch (_) { }
    if (user?.preferred_languages && Array.isArray(user.preferred_languages) && user.preferred_languages.length > 0) {
      return user.preferred_languages.slice(0, 3);
    }
    return ['te', 'en'];
  });

  useEffect(() => {
    const handlePrefChange = (e) => {
      if (e?.detail?.languages && Array.isArray(e.detail.languages) && e.detail.languages.length > 0) {
        setPreferredLanguages(e.detail.languages.slice(0, 3));
      } else {
        try {
          const cached = JSON.parse(localStorage.getItem('agrishield_preferred_languages'));
          if (Array.isArray(cached) && cached.length > 0) setPreferredLanguages(cached.slice(0, 3));
        } catch (_) { }
      }
    };
    window.addEventListener('agrishield-preferred-languages-updated', handlePrefChange);
    return () => window.removeEventListener('agrishield-preferred-languages-updated', handlePrefChange);
  }, []);

  const handleSiteLanguageChange = (langCode) => {
    const clean = (langCode || 'en').split('-')[0].toLowerCase();
    i18n.changeLanguage(clean);
    localStorage.setItem('i18nextLng', clean);
    if (user && updateProfile) {
      updateProfile({ preferred_language: clean }).catch(() => { });
    }
    window.dispatchEvent(new CustomEvent('agrishield-language-changed', { detail: { language: clean } }));
  };

  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved === 'dark';
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const [showNavbarScene, setShowNavbarScene] = useState(() => {
    const cached = localStorage.getItem('show_navbar_scene');
    return cached === null ? true : cached === 'true';
  });

  const toggleNavbarScene = () => {
    const nextVal = !showNavbarScene;
    setShowNavbarScene(nextVal);
    localStorage.setItem('show_navbar_scene', String(nextVal));
  };

  // Notification bell state
  const [bellOpen, setBellOpen] = useState(false);
  const [recentAlerts, setRecentAlerts] = useState([]);
  const [liveAlert, setLiveAlert] = useState(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langRef = useRef(null);
  const bellRef = useRef(null);
  const userMenuRef = useRef(null);

  const toggleDarkMode = () => {
    const nextDark = !isDarkMode;
    setIsDarkMode(nextDark);
    localStorage.setItem('theme', nextDark ? 'dark' : 'light');
  };

  const seenNotificationIdsRef = useRef(new Set());
  const hasInitializedAlertsRef = useRef(false);

  const playNotificationChime = useCallback(() => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch (_) { }
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    if (!user) return;
    if (refreshUnreadCount) {
      await refreshUnreadCount();
    }
  }, [user, refreshUnreadCount]);

  const fetchRecentAlerts = useCallback(async () => {
    if (!user) return;
    try {
      const res = await API.get('/api/notifications?limit=8');
      let alertData = Array.isArray(res.data) ? res.data : (res.data?.notifications || []);

      const userRole = user?.role?.toLowerCase() || 'farmer';
      const isHardwareSimEnabled = localStorage.getItem('sim_hardware_alarms') !== 'false';
      if (userRole === 'tester' && isHardwareSimEnabled) {
        const mockAlarm = {
          notification_id: 'mock-sim-battery',
          title: '🚨 ESP32 Battery Critical',
          message: 'ESP32 field node battery dropped to 14%. Recharge solar/LiPo battery now to prevent telemetry dropout.',
          created_at: new Date().toISOString(),
          read: false,
          is_read: false
        };
        alertData = [mockAlarm, ...alertData.slice(0, 7)];
      }

      // Filter out alerts that the user has marked as read locally
      const localReadIds = getUserReadNotificationIds(user);
      try {
        const legacy = JSON.parse(localStorage.getItem('agrishield_read_notifications') || '[]');
        if (Array.isArray(legacy)) legacy.forEach(id => localReadIds.add(String(id)));
      } catch (_) { }

      // B9.5B Auto-Sync: If any notifications were read locally on this device but are still unread in MongoDB,
      // silently synchronize them with MongoDB so the authoritative count matches across devices and never flickers.
      const unsyncedReadAlerts = alertData.filter(a => {
        const aId = String(a.notification_id || a.id || a._id || '');
        return (!a.read && !a.is_read) && aId && localReadIds.has(aId);
      });

      if (unsyncedReadAlerts.length > 0) {
        Promise.allSettled(
          unsyncedReadAlerts.map(a => {
            const aId = a.notification_id || a.id || a._id;
            return API.put(`/api/v1/notifications/${encodeURIComponent(aId)}/read`).catch(() => 
              API.post(`/api/notifications/${aId}/read`).catch(() => {})
            );
          })
        ).then(() => {
          if (refreshUnreadCount) refreshUnreadCount();
        });
      }

      alertData = alertData.map(a => {
        const aId = String(a.notification_id || a.id || a._id || '');
        if (aId && localReadIds.has(aId)) {
          return { ...a, read: true, is_read: true };
        }
        return a;
      });

      // Check for incoming new unread alerts in real-time
      const unreadAlerts = alertData.filter(a => !a.read && !a.is_read);
      if (hasInitializedAlertsRef.current && unreadAlerts.length > 0) {
        const freshAlerts = unreadAlerts.filter(a => {
          const aId = a.notification_id || a.id || a._id;
          return aId && !seenNotificationIdsRef.current.has(aId);
        });

        if (freshAlerts.length > 0) {
          freshAlerts.forEach(a => {
            const aId = a.notification_id || a.id || a._id;
            if (aId) seenNotificationIdsRef.current.add(aId);
          });
          const newest = freshAlerts[0];
          setLiveAlert(newest);
          playNotificationChime();
          // Dispatch native OS alert to mobile notification bar
          popDeviceNotification(newest.title, newest.message || newest.body, newest.notification_id || newest.id, newest.action_url);
          if (setUnreadCount) setUnreadCount(prev => (prev || 0) + freshAlerts.length);
          setTimeout(() => setLiveAlert(null), 6000);
        }
      } else {
        // Initial run: record existing alert IDs so old ones don't trigger chime or popup
        alertData.forEach(a => {
          const aId = a.notification_id || a.id || a._id;
          if (aId) seenNotificationIdsRef.current.add(aId);
        });
        hasInitializedAlertsRef.current = true;
      }

      // Reconcile unreadCount ONLY if the entire inbox returned 0 items from the server
      if (alertData.length === 0 && setUnreadCount) {
        setUnreadCount(0);
      }

      setRecentAlerts(alertData);
    } catch { /* silently ignore */ }
  }, [user, playNotificationChime, setUnreadCount]);

  // ESP32 Live Hardware Status
  const [nodeStatus, setNodeStatus] = useState({ online: false, rssi: null, bluetoothConnected: false, batteryPercent: null, batteryCharging: false });

  const [hardwareSimActive, setHardwareSimActive] = useState(() => {
    return localStorage.getItem('sim_hardware_alarms') !== 'false';
  });

  useEffect(() => {
    const handleAlarmSimChange = (e) => {
      setHardwareSimActive(e.detail);
    };
    window.addEventListener('simHardwareAlarmsChange', handleAlarmSimChange);
    return () => window.removeEventListener('simHardwareAlarmsChange', handleAlarmSimChange);
  }, []);

  const displayedNodeStatus = (user?.role?.toLowerCase() === 'tester' && hardwareSimActive)
    ? { online: false, rssi: null, bluetoothConnected: false, batteryPercent: 14, batteryCharging: false }
    : nodeStatus;

  const lastFetchNodeRef = React.useRef(0);
  const fetchNodeStatus = useCallback(async () => {
    if (!user) return;
    const now = Date.now();
    if (now - lastFetchNodeRef.current < 8000) return;
    lastFetchNodeRef.current = now;
    try {
      const res = await API.get('/api/v1/devices/status');
      if (res.data && res.data.length > 0) {
        const dev = res.data.find(d => d.status === "online") || res.data[0];
        const telem = dev.latest_telemetry || {};
        const isOnline = dev.status === "online";
        const rssi = telem.wifi_rssi !== undefined ? telem.wifi_rssi : telem.rssi;
        const btConnected = telem.bluetooth_connected === true || telem.bt_connected === true;
        const battPct = telem.battery_percentage !== undefined ? telem.battery_percentage : null;
        const battCharging = telem.battery_charging === true;
        setNodeStatus({
          online: isOnline,
          rssi: isOnline && rssi !== undefined ? rssi : null,
          bluetoothConnected: btConnected,
          batteryPercent: battPct,
          batteryCharging: battCharging
        });
      }
    } catch { /* silently ignore */ }
  }, [user]);

  // STEP 5 - FALLBACK: Adaptive REST polling ONLY when WebSocket is offline (25s interval, visibility-guarded)
  useEffect(() => {
    fetchNodeStatus();
    if (connectionStatus !== 'connected') {
      const timer = setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        fetchNodeStatus();
      }, 25000);
      return () => clearInterval(timer);
    }
  }, [fetchNodeStatus, connectionStatus]);

  // WebSocket-first notifications: initial hydration on mount + focus recheck + conservative 60s fallback ONLY when WebSocket is disconnected
  useEffect(() => {
    fetchUnreadCount();
    fetchRecentAlerts();

    const handleRevalidateNotifs = () => {
      if (document.visibilityState === 'visible') {
        fetchUnreadCount();
        fetchRecentAlerts();
      }
    };
    window.addEventListener('focus', handleRevalidateNotifs);
    document.addEventListener('visibilitychange', handleRevalidateNotifs);

    // Adaptive alert synchronizer (relaxed when WebSocket push is active to prevent network queue congestion)
    const pollDelay = connectionStatus === 'connected' ? 60000 : 25000;
    const notifPollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        if (typeof window !== 'undefined' && window.location.pathname.startsWith('/notifications')) {
          return;
        }
        fetchUnreadCount();
        fetchRecentAlerts();
      }
    }, pollDelay);

    return () => {
      clearInterval(notifPollTimer);
      window.removeEventListener('focus', handleRevalidateNotifs);
      document.removeEventListener('visibilitychange', handleRevalidateNotifs);
    };
  }, [fetchUnreadCount, fetchRecentAlerts, connectionStatus]);

  // Real-time custom event & cross-tab BroadcastChannel listener
  useEffect(() => {
    const handleIncomingNotif = (notif) => {
      if (!notif) return;
      const notifId = notif.notification_id || notif.id || notif._id;
      if (notifId && seenNotificationIdsRef.current.has(notifId)) return;
      if (notifId) seenNotificationIdsRef.current.add(notifId);

      const currentUid = String(user?.id || user?._id || '');
      const notifUid = notif.user_id ? String(notif.user_id) : null;
      // Drop notifications directed to a specific different user account
      if (notifUid && currentUid && notifUid !== currentUid) {
        return;
      }

      const userRole = (user?.role || 'farmer').toLowerCase();
      const targetRole = (notif.target_role || notif.role || '').toLowerCase();
      // Drop notifications explicitly targeted to a different role
      if (targetRole && targetRole !== 'all' && targetRole !== userRole) {
        return;
      }

      setLiveAlert(notif);
      setRecentAlerts(prev => [notif, ...prev.filter(n => (n.notification_id || n.id) !== notifId)].slice(0, 5));
      if (setUnreadCount) setUnreadCount(prev => (prev || 0) + 1);
      playNotificationChime();
      // Dispatch native OS alert to mobile notification bar
      popDeviceNotification(notif.title, notif.message || notif.body, notifId, notif.action_url);
      setTimeout(() => setLiveAlert(null), 6000);
    };

    const onCustomEvent = (e) => handleIncomingNotif(e.detail);
    window.addEventListener('agrishield_new_notification', onCustomEvent);

    let bcNotif;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bcNotif = new BroadcastChannel('agrishield_notifications_channel');
        bcNotif.onmessage = (event) => {
          if (event.data) handleIncomingNotif(event.data);
        };
      }
    } catch (_) { }

    return () => {
      window.removeEventListener('agrishield_new_notification', onCustomEvent);
      bcNotif?.close();
    };
  }, [user, playNotificationChime]);

  // Automatic Background FCM Device Token Registration & Sync with MongoDB
  useEffect(() => {
    if (user && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      import('../services/firebase').then(({ requestFCMToken }) => {
        requestFCMToken().then(res => {
          if (res?.token) {
            const deviceType = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'web';
            API.post('/api/notifications/register-fcm', {
              token: res.token,
              device_type: deviceType
            }).catch(() => { });
          }
        }).catch(() => { });
      });
    }
  }, [user]);



  // Sync recent alerts and trigger banner on new live alert over WebSocket
  useEffect(() => {
    if (latestAlert) {
      const aId = latestAlert.notification_id || latestAlert.id || latestAlert._id;
      if (aId) seenNotificationIdsRef.current.add(aId);
      setRecentAlerts(prev => [latestAlert, ...prev.filter(n => (n.notification_id || n.id || n._id) !== aId)].slice(0, 5));
      setLiveAlert(latestAlert);
      playNotificationChime();
      // Dispatch native OS alert to mobile notification bar
      popDeviceNotification(latestAlert.title, latestAlert.message || latestAlert.body, aId, latestAlert.action_url);
      const t = setTimeout(() => { setLiveAlert(null); }, 6000);
      return () => clearTimeout(t);
    }
  }, [latestAlert, playNotificationChime]);

  // Sync hardware status bar in real-time without polling when telemetry updates arrive over WebSocket
  useEffect(() => {
    if (lastTelemetry || Object.keys(deviceStatusMap).length > 0) {
      const devIds = Object.keys(deviceStatusMap);
      if (devIds.length > 0) {
        // B9.6 (B9.6-F05): Evaluate all devices in deviceStatusMap - online if any device is online
        const devices = Object.values(deviceStatusMap);
        const activeDev = devices.find(d => d.status === "online") || devices[0];
        const telem = lastTelemetry && lastTelemetry.device_id === activeDev?.device_id ? (lastTelemetry.telemetry || {}) : (activeDev?.latest_telemetry || {});
        const isOnline = devices.some(d => d.status === "online");
        const rssi = telem.wifi_rssi !== undefined ? telem.wifi_rssi : (telem.rssi !== undefined ? telem.rssi : null);
        const btConnected = telem.bluetooth_connected === true || telem.bt_connected === true;
        const battPct = telem.battery_percentage !== undefined ? telem.battery_percentage : (activeDev?.battery !== undefined ? activeDev?.battery : null);
        const battCharging = telem.battery_charging === true;
        setNodeStatus({
          online: isOnline,
          rssi: isOnline && rssi !== null ? rssi : null,
          bluetoothConnected: btConnected,
          batteryPercent: battPct,
          batteryCharging: battCharging
        });
      } else if (lastTelemetry) {
        const telem = lastTelemetry.telemetry || lastTelemetry;
        const isOnline = lastTelemetry.status !== "offline";
        setNodeStatus(prev => ({
          ...prev,
          online: isOnline,
          rssi: telem.wifi_rssi !== undefined ? telem.wifi_rssi : prev.rssi,
          bluetoothConnected: telem.bluetooth_connected !== undefined ? telem.bluetooth_connected : prev.bluetoothConnected,
          batteryPercent: telem.battery_percentage !== undefined ? telem.battery_percentage : prev.batteryPercent,
          batteryCharging: telem.battery_charging !== undefined ? telem.battery_charging : prev.batteryCharging
        }));
      }
    }
  }, [lastTelemetry, deviceStatusMap]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) setLangMenuOpen(false);
      if (bellRef.current && !bellRef.current.contains(e.target)) setBellOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleBellClick = async () => {
    if (!bellOpen) {
      await fetchRecentAlerts();
      if (refreshUnreadCount) await refreshUnreadCount();
    }
    setBellOpen(prev => !prev);
  };

  const handleMarkRead = async (id) => {
    try {
      await API.put(`/api/v1/notifications/${encodeURIComponent(id)}/read`).catch(() => 
        API.post(`/api/notifications/${id}/read`)
      );
      const localReadIds = getUserReadNotificationIds(user);
      localReadIds.add(String(id));
      setUserReadNotificationIds(user, localReadIds);
      setRecentAlerts(prev => prev.map(n => {
        const nId = n.notification_id || n.id || n._id;
        return nId === id ? { ...n, read: true, is_read: true } : n;
      }));
      if (setUnreadCount) setUnreadCount(prev => Math.max(0, (prev || 0) - 1));
      window.dispatchEvent(new CustomEvent('agrishield_notification_read'));
    } catch { /* ignore */ }
  };

  const getHomeRoute = () => {
    if (!user) return '/';
    const role = (user?.role || '').toLowerCase();
    if (role === 'admin') return '/admin';
    if (role === 'equipment_provider') return '/provider/dashboard';
    return '/dashboard';
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    try {
      await logout();
    } catch (e) {
      console.warn("Logout error:", e);
    } finally {
      navigate('/login', { replace: true });
    }
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 w-full h-16 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-[#050911]/95 backdrop-blur-xl transition-colors">
        <div className="flex h-16 items-center justify-between px-2.5 sm:px-6 lg:px-8 w-full gap-2 sm:gap-4">

          {/* Left Section: Menu, Brand, Breadcrumb — Hamburger hidden on mobile layout */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="hidden lg:flex p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800 transition-all shrink-0"
              title="Toggle Menu"
              aria-label="Toggle Navigation Menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link to={getHomeRoute()} className="flex items-center gap-2 group min-w-0 shrink-0">
              <div className="bg-emerald-600 text-white p-2 rounded-xl shadow-sm shadow-emerald-600/20 group-hover:scale-105 transition-transform shrink-0">
                <Leaf className="h-5 w-5" />
              </div>
              {/* Desktop Brand Title */}
              <span className="font-bold text-slate-900 dark:text-slate-100 tracking-tight hidden sm:inline text-lg shrink-0">
                AgriShield <span className="text-emerald-600 dark:text-emerald-400 font-normal">AI</span>
              </span>
              {/* Mobile Dynamic Animated Title - Responsive Truncation */}
              <span className="sm:hidden overflow-hidden h-7 relative flex items-center min-w-0 max-w-[110px] xs:max-w-[150px]">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={location.pathname}
                    initial={{ y: -15, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 15, opacity: 0 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                    className="font-bold text-slate-900 dark:text-slate-100 tracking-tight text-xs xs:text-sm block truncate"
                  >
                    {(() => {
                      const path = location.pathname;
                      if (path.startsWith('/admin')) return t('nav.admin_panel', 'Admin Control Panel');
                      if (path === '/dashboard') return t('nav.dashboard', 'Home');
                      if (path === '/upload' || path === '/result' || path.startsWith('/scan')) return t('nav.scan_crop', 'AI Crop Doctor');
                      if (path === '/history') return t('nav.scan_history', 'Scan History');
                      if (path === '/analytics') return t('nav.analytics', 'Sensor Analytics');
                      if (path === '/market') return t('nav.market', 'Market');
                      if (path === '/farm') return t('nav.farm', 'My Farm');
                      if (path === '/notifications') return t('nav.notifications', 'Alerts');
                      if (path === '/settings') return t('nav.settings', 'Settings');
                      if (path === '/profile') return t('nav.profile', 'My Profile');
                      if (path === '/devices') return t('nav.devices', 'Devices');
                      if (path === '/node-control') return t('nav.node_control', 'Node Control');
                      if (path === '/sdcard') return t('nav.sd_card', 'MicroSD Storage');
                      if (path === '/assistant') return t('nav.assistant', 'AgriShield Chat Assistant');
                      if (path === '/crop-advisory') return t('nav.crop_advisory', 'Crop Advisory');
                      if (path === '/more') return t('nav.more_short', 'More');
                      return 'AgriShield';
                    })()}
                  </motion.span>
                </AnimatePresence>
              </span>
            </Link>

            {/* Breadcrumb Hierarchy */}
            <div className="hidden xl:block ml-3 pl-3 border-l border-slate-200 dark:border-slate-800 shrink-0">
              <Breadcrumbs />
            </div>
          </div>

          {/* Dynamic Animation Scene (Center — shown only on wide viewports to prevent navbar overlap) */}
          {showNavbarScene && (
            <div className="hidden 2xl:flex flex-1 min-w-0 max-w-[260px] justify-center px-2 overflow-hidden">
              <NavbarSceneRenderer theme={theme} isCompact={location.pathname !== '/dashboard'} />
            </div>
          )}

          {/* Right Section: Actions, Theme, Notifications, User */}
          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            {user && (
              <>
                {/* Active Farm Switcher Dropdown - STRICTLY HIDDEN ON ADMIN TO PREVENT FARM LEAKS */}
                {profileCompleted && farms.length > 0 && !location.pathname.startsWith('/admin') && user?.role?.toLowerCase() !== 'admin' && (
                  <div className="relative hidden sm:block">
                    <button
                      onClick={() => setDropdownOpen(!dropdownOpen)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-all font-semibold text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900"
                    >
                      <Sprout className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="max-w-[100px] truncate">{activeFarm ? activeFarm.farm_name : t('nav.select_farm', 'Select Farm')}</span>
                      <ChevronDown className="h-3 w-3 text-slate-400" />
                    </button>

                    {dropdownOpen && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setDropdownOpen(false)} />
                        <div className="absolute right-0 mt-2 z-20 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-1.5 space-y-1">
                          <p className="text-[10px] text-slate-400 font-bold px-2 py-1 uppercase tracking-wider">{t('nav.switch_farm', 'Switch Active Farm')}</p>
                          {farms.map((f) => (
                            <button
                              key={f.id}
                              onClick={() => {
                                setActiveFarm(f.id);
                                setDropdownOpen(false);
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2 text-left rounded-xl text-xs font-semibold transition-all ${activeFarm && activeFarm.id === f.id
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800/60'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                            >
                              <span className="truncate">{f.farm_name}</span>
                              {activeFarm && activeFarm.id === f.id && <span className="text-[10px] text-emerald-600 dark:text-emerald-400">●</span>}
                            </button>
                          ))}
                          <div className="h-[1px] bg-slate-200 dark:bg-slate-800 my-1"></div>
                          <button
                            onClick={async () => {
                              try {
                                setDropdownOpen(false);
                                await createFarm({ farm_name: `New Farm Sector ${farms.length + 1}` });
                                navigate('/farm');
                              } catch (e) {
                                console.error(e);
                              }
                            }}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-center rounded-xl text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-all border border-dashed border-emerald-200 dark:border-emerald-800/60"
                          >
                            <span className="text-[14px]">+</span> {t('nav.add_field', 'Add New Field')}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* ESP32 Hardware Status Bar: WiFi | Bluetooth | Battery - Shown ONLY when Hardware Mode is ON */}
                {hardwareMode && (
                  <div className="hidden lg:flex items-center gap-1 px-1 py-1 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40">
                    {/* WiFi Signal Indicator */}
                    <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${displayedNodeStatus.online
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500 dark:text-rose-400'
                      }`} title={displayedNodeStatus.online ? `WiFi: ${displayedNodeStatus.rssi || '?'} dBm` : 'WiFi Disconnected'}>
                      {displayedNodeStatus.online ? (
                        <>
                          <Wifi className="w-3.5 h-3.5" />
                          <span>{displayedNodeStatus.rssi !== null ? `${displayedNodeStatus.rssi}` : ''}</span>
                        </>
                      ) : (
                        <WifiOff className="w-3.5 h-3.5" />
                      )}
                    </div>

                    <span className="w-px h-4 bg-slate-200 dark:bg-slate-700" />

                    {/* Bluetooth Status Indicator */}
                    <div className={`flex items-center px-1.5 py-1 rounded-lg transition-colors ${displayedNodeStatus.bluetoothConnected
                        ? 'text-blue-500 dark:text-blue-400'
                        : 'text-slate-400 dark:text-slate-600'
                      }`} title={displayedNodeStatus.bluetoothConnected ? 'Bluetooth Connected' : 'Bluetooth Idle'}>
                      {displayedNodeStatus.bluetoothConnected ? (
                        <Bluetooth className="w-3.5 h-3.5" />
                      ) : (
                        <BluetoothOff className="w-3.5 h-3.5" />
                      )}
                    </div>

                    <span className="w-px h-4 bg-slate-200 dark:bg-slate-700" />

                    {/* Battery Percentage Indicator */}
                    {(() => {
                      const pct = displayedNodeStatus.batteryPercent;
                      const charging = displayedNodeStatus.batteryCharging;
                      let BattIcon = Battery;
                      let color = 'text-slate-400 dark:text-slate-500';
                      if (charging) {
                        BattIcon = BatteryCharging;
                        color = 'text-amber-500 dark:text-amber-400';
                      } else if (pct !== null) {
                        if (pct >= 75) { BattIcon = BatteryFull; color = 'text-emerald-500 dark:text-emerald-400'; }
                        else if (pct >= 40) { BattIcon = BatteryMedium; color = 'text-amber-500 dark:text-amber-400'; }
                        else if (pct >= 10) { BattIcon = BatteryLow; color = 'text-orange-500 dark:text-orange-400'; }
                        else { BattIcon = BatteryWarning; color = 'text-rose-500 dark:text-rose-400'; }
                      }
                      return (
                        <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold ${color}`}
                          title={pct !== null ? `Battery: ${pct}%${charging ? ' (Charging)' : ''}` : 'Battery N/A'}>
                          <BattIcon className="w-4 h-4" />
                          <span>{pct !== null ? `${pct}%` : '--'}</span>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Real-time WebSocket Status Indicator Badge */}
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-[11px] font-semibold transition-all">
                  {connectionStatus === 'connected' && (
                    <>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      <span className="text-emerald-700 dark:text-emerald-300 hidden sm:inline">{t('nav.live_ws', 'Live WS')}</span>
                      {lastMessageTime && <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal hidden xl:inline">({lastMessageTime})</span>}
                    </>
                  )}
                  {connectionStatus === 'reconnecting' && (
                    <>
                      <UIPrimitiveSpinner size="xs" className="text-amber-500 shrink-0" />
                      <span className="text-amber-700 dark:text-amber-300 hidden sm:inline">{t('nav.reconnecting', 'Reconnecting...')}</span>
                    </>
                  )}
                  {connectionStatus === 'offline' && (
                    <>
                      <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-600 shrink-0" />
                      <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">{t('nav.rest_mode', 'REST')}</span>
                    </>
                  )}
                  {connectionStatus === 'error' && (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 animate-bounce" />
                      <span className="text-rose-600 dark:text-rose-400 hidden sm:inline">{t('nav.ws_error', 'WS Error')}</span>
                    </>
                  )}
                </div>

                {/* Cloud Telemetry & Cold-Start Liveness Pill */}
                <CloudTelemetryPill />

                {/* Admin Panel Direct Access Badge Button - STRICTLY FOR ADMIN ONLY */}
                {user?.role?.toLowerCase() === 'admin' && (
                  <Link
                    to="/admin"
                    className="flex items-center justify-center gap-1.5 min-w-[32px] min-h-[32px] px-2 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-extrabold text-xs shadow-md shadow-amber-500/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
                    title={t('nav.admin_panel', 'Admin Control Panel')}
                    aria-label={t('nav.admin_panel', 'Admin Control Panel')}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{t('nav.admin_panel', 'Admin Panel')}</span>
                  </Link>
                )}

                {/* Live Time Display - Isolated zero-overhead component */}
                <LiveClock />




                {/* Visual Scene Canvas Toggle — Hidden on mobile layout */}
                <button
                  type="button"
                  onClick={toggleNavbarScene}
                  className="hidden lg:flex p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors relative"
                  title={showNavbarScene ? "Hide Visual Scene Animations" : "Show Visual Scene Animations"}
                  aria-label="Toggle Visual Scene"
                >
                  <Sparkles className={`w-4 h-4 transition-all duration-300 ${showNavbarScene
                      ? 'text-emerald-500 dark:text-emerald-400 animate-pulse'
                      : 'text-slate-400 dark:text-slate-600 scale-95 opacity-60'
                    }`} />
                  {showNavbarScene && (
                    <span className="absolute top-1 right-1 flex h-1.5 w-1.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                    </span>
                  )}
                </button>

                {/* Global 8-Language Switcher across all Portals */}
                <GlobalLanguageSwitcher variant="compact" />

                {/* Dedicated Portal Omnibox / Command Palette Trigger (Desktop) */}
                <button
                  type="button"
                  onClick={openCmd}
                  className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 hover:border-emerald-400/80 dark:hover:border-emerald-700 hover:text-slate-900 dark:hover:text-slate-100 transition-all text-xs shadow-sm cursor-pointer"
                  title={`${portalSearchMeta.badgeLabel} Search (Ctrl + K)`}
                >
                  <Search className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{portalSearchMeta.navLabel}</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[9px] font-extrabold text-slate-400 dark:text-slate-500">
                    Ctrl K
                  </kbd>
                </button>

                {/* Dedicated Portal Omnibox Trigger (Mobile) */}
                <button
                  type="button"
                  onClick={openCmd}
                  className="md:hidden p-2 min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  title={`${portalSearchMeta.badgeLabel} Search (Ctrl+K)`}
                  aria-label={`Open ${portalSearchMeta.badgeLabel} Search`}
                >
                  <Search className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </button>

                {/* Theme Dark / Light Toggle */}
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                  aria-label="Toggle Theme"
                >
                  {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                </button>

                {/* Notification Bell Dropdown */}
                <div className="relative" ref={bellRef}>
                  <button
                    onClick={handleBellClick}
                    className="relative p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                    title="Notifications"
                    aria-label="Notifications"
                  >
                    {unreadCount > 0 ? <BellRing size={18} className="text-emerald-600 dark:text-emerald-400 animate-pulse" /> : <Bell size={18} />}
                    {unreadCount > 0 && (
                      <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-60" />
                        <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500 text-white text-[9px] font-bold items-center justify-center">
                          {unreadCount > 9 ? '9+' : unreadCount}
                        </span>
                      </span>
                    )}
                  </button>

                  {bellOpen && (
                    <div className="absolute right-0 mt-2 z-50 w-[calc(100vw-24px)] max-w-sm sm:w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                        <span className="font-bold text-xs text-slate-800 dark:text-slate-200">{t('nav.notifications', 'Notifications')}</span>
                        <Link to="/notifications" onClick={() => setBellOpen(false)} className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold hover:underline">
                          {t('nav.view_all_inbox', 'View All Inbox')}
                        </Link>
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
                        {recentAlerts.length === 0 ? (
                          <div className="py-8 text-center text-slate-400 text-xs">
                            <Bell className="mx-auto mb-2 opacity-30" size={24} />
                            {t('nav.no_notifications', 'No notifications yet')}
                          </div>
                        ) : (
                          recentAlerts.map((alert) => {
                            const alertId = alert.notification_id || alert.id || alert._id;
                            const isRead = alert.read === true || alert.is_read === true;
                            const pc = PRIORITY_COLORS[alert.priority] || PRIORITY_COLORS.Low;
                            const CatIcon = CATEGORY_ICONS[alert.category] || Activity;
                            return (
                              <div
                                key={alertId}
                                onClick={() => {
                                  if (alert.action_url) {
                                    navigate(alert.action_url);
                                    setBellOpen(false);
                                  }
                                }}
                                className={`px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${!isRead
                                    ? 'border-l-4 border-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20'
                                    : 'opacity-85 border-l-4 border-transparent'
                                  }`}
                              >
                                <div className="flex items-start gap-2.5">
                                  <span className={`mt-0.5 flex-shrink-0 p-1.5 rounded-lg ${pc.bg}`}>
                                    <CatIcon size={13} className={pc.text} />
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      {!isRead && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 animate-pulse" />}
                                      <p className={`text-xs ${!isRead ? 'font-bold text-slate-900 dark:text-slate-100' : 'font-medium text-slate-700 dark:text-slate-300'} truncate`}>
                                        {alert.title}
                                      </p>
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5 line-clamp-2">
                                      {alert.message}
                                    </p>
                                    <div className="flex items-center justify-between mt-1">
                                      <span className="text-[10px] text-slate-400">{timeAgo(alert.created_at || alert.timestamp)}</span>
                                      <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${pc.bg} ${pc.text}`}>
                                        {alert.priority || 'Normal'}
                                      </span>
                                    </div>
                                  </div>
                                  {!isRead && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleMarkRead(alertId);
                                      }}
                                      className="flex-shrink-0 text-slate-400 hover:text-emerald-600 p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                      title="Mark read"
                                    >
                                      <CheckCheck size={14} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* User Profile Dropdown Menu */}
                <div className="relative" ref={userMenuRef}>
                  <button
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                    className="flex items-center gap-1.5 group p-1 min-w-[40px] min-h-[40px] justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    aria-label="User Profile Menu"
                  >
                    <div className="bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 h-8 w-8 rounded-xl flex items-center justify-center font-bold text-xs border border-emerald-200 dark:border-emerald-800 shrink-0">
                      {user.name ? user.name.charAt(0).toUpperCase() : 'F'}
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 transition-colors" />
                  </button>

                  {userMenuOpen && (
                    <div className="absolute right-0 mt-2 z-50 w-56 max-w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2 space-y-1">
                      <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{user.name}</p>
                        <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                      </div>

                      <Link
                        to="/profile"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span>{user?.role?.toLowerCase() === 'admin' ? t('nav.admin_profile', 'Admin Profile & Security') : user?.role?.toLowerCase() === 'equipment_provider' ? t('nav.provider_profile', 'My Profile') : t('nav.profile', 'User Profile')}</span>
                      </Link>

                      {user?.role?.toLowerCase() !== 'admin' && user?.role?.toLowerCase() !== 'equipment_provider' && (
                        <Link
                          to="/farm"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Sprout className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t('nav.farm_operations', 'My Farm & Operations')}</span>
                        </Link>
                      )}

                      {user?.role?.toLowerCase() !== 'equipment_provider' && (
                        <Link
                          to="/notifications"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Bell className="w-3.5 h-3.5 text-slate-400" />
                          <span>{t('nav.notification_inbox', 'Notification Inbox')}</span>
                        </Link>
                      )}

                      <Link
                        to="/settings"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <SettingsIcon className="w-3.5 h-3.5 text-slate-400" />
                        <span>{t('nav.settings', 'Settings')}</span>
                      </Link>

                      <Link
                        to="/settings"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                      >
                        <Fingerprint className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t('nav.passkey_biometrics', '1-Tap Passkeys & Biometrics')}</span>
                      </Link>

                      {(user?.role?.toLowerCase() === 'admin') && (
                        <Link
                          to="/admin"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 transition-colors border border-amber-200 dark:border-amber-900/50 my-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
                          <span>{t('nav.admin_panel', 'Admin Control Panel')}</span>
                        </Link>
                      )}

                      <div className="border-t border-slate-100 dark:border-slate-800 pt-1 mt-1">
                        <button
                          onClick={() => {
                            setUserMenuOpen(false);
                            handleLogout();
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t('nav.log_out', 'Log Out')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Floating Live Alert Toast Notification (Responsive for mobile & desktop) */}
        <AnimatePresence>
          {liveAlert && (
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              className="fixed bottom-20 inset-x-4 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:max-w-sm z-[110] bg-white/95 dark:bg-slate-900/95 border border-emerald-500/30 dark:border-emerald-500/30 rounded-2xl shadow-2xl p-4 flex items-start gap-3 backdrop-blur-xl"
            >
              <div className="flex-shrink-0 p-2.5 bg-emerald-100 dark:bg-emerald-950/80 rounded-xl text-emerald-600 dark:text-emerald-400">
                <BellRing size={20} className="animate-pulse" />
              </div>
              <div className="flex-grow min-w-0 pr-1">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    {liveAlert.category === 'booking' || liveAlert.type === 'booking_chat'
                      ? t('nav.farm_message_tag', '💬 Farm Message')
                      : t('nav.live_alert_tag', 'AI Diagnosis Alert')}
                  </span>
                </div>
                <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 leading-snug">{liveAlert.title}</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">{liveAlert.message}</p>
                <Link
                  to={liveAlert.action_url || "/notifications"}
                  onClick={() => setLiveAlert(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-600 dark:text-emerald-400 hover:underline mt-2"
                >
                  <span>{t('nav.view_details', 'View Full Details')}</span>
                  <span>&rarr;</span>
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setLiveAlert(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white min-w-[24px] min-h-[24px] p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                aria-label="Dismiss notification"
              >
                <X size={16} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Universal Omnibox & Command Palette Modal (Ctrl + K) */}
        <CommandPaletteModal isOpen={isCmdOpen} onClose={closeCmd} />
      </header>
    </>
  );
};

// 8. Sidebar Component
export const Sidebar = ({ sidebarOpen, setSidebarOpen }) => {
  const location = useLocation();
  const currentPath = location.pathname;
  const { t } = useTranslation();
  const { user } = useAuth();
  const { hardwareMode } = useHardwareMode();

  // Keyboard shortcut Ctrl+B / Cmd+B to toggle sidebar, and Escape to close on mobile
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen(prev => !prev);
      } else if (e.key === 'Escape' && sidebarOpen && window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen, setSidebarOpen]);

  // Ensure mobile drawer closes on navigation change (pathname or search params like ?tab=...)
  useEffect(() => {
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [location.pathname, location.search, setSidebarOpen]);

  // Lock document body scrolling while mobile drawer is open; restore on close or unmount
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isMobile = window.innerWidth < 1024;
    if (sidebarOpen && isMobile) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [sidebarOpen]);

  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const isTester = user?.role?.toLowerCase() === 'tester';
  const isEquipmentProvider = user?.role?.toLowerCase() === 'equipment_provider';

  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get('tab') || 'users';

  const navGroups = isAdmin ? [
    {
      title: "Admin Command & Operations",
      items: [
        { key: "nav.admin_users", path: "/admin?tab=users", icon: Users, label: "Registered Users" },
        { key: "admin.nav_crop_scans", path: "/admin?tab=scans", icon: History, label: "Crop Scan Audits" },
        { key: "nav.admin_activity", path: "/admin?tab=activity", icon: Activity, label: "Daily Activity & Sessions" },
        { key: "nav.admin_broadcast", path: "/admin?tab=broadcast", icon: Radio, label: "Global Broadcasts" },
        { key: "nav.admin_geography", path: "/admin?tab=geography", icon: Globe, label: "Farmer Geography" },
        { key: "nav.admin_firmware", path: "/admin?tab=firmware", icon: UploadCloud, label: "Firmware OTA" },
        { key: "nav.admin_logs", path: "/admin?tab=logs", icon: FileText, label: "Security Audit Logs" },
        { key: "nav.admin_support", path: "/admin?tab=support", icon: Headphones, label: "Farmer Helpdesk" },
        { key: "nav.admin_storage", path: "/admin?tab=storage", icon: HardDrive, label: "Cloud Storage & Retention" },
      ]
    },
    {
      title: "System Services",
      items: [
        { key: "nav.assistant", path: "/assistant", icon: Bot, label: "AgriShield Chat Assistant" },
        { key: "nav.notifications", path: "/notifications", icon: Bell, label: "Notification Center" },
      ]
    },
    {
      title: "Admin Account",
      items: [
        { key: "nav.profile", path: "/profile", icon: User, label: "Admin Profile" },
        { key: "nav.settings", path: "/settings", icon: SettingsIcon, label: "System Settings" },
      ]
    }
  ] : isEquipmentProvider ? [
    {
      title: "Machinery Fleet & Rental Hub",
      items: [
        { key: "nav.provider_hub", path: "/provider/dashboard?tab=fleet", icon: Truck, label: "Machinery Fleet Hub", color: "text-indigo-500" },
        { key: "nav.provider_orders", path: "/provider/dashboard?tab=orders", icon: Calendar, label: "Farmer Rental Orders", color: "text-amber-500" },
        { key: "nav.provider_earnings", path: "/provider/dashboard?tab=earnings", icon: TrendingUp, label: "Earnings & Ledger", color: "text-emerald-500" },
        { key: "nav.provider_copilot", path: "/provider/dashboard?tab=copilot", icon: Bot, label: "AI Machinery Copilot", color: "text-purple-500" },
      ]
    },
    {
      title: "Provider Account",
      items: [
        { key: "nav.profile", path: "/profile", icon: User, label: "Provider Profile", color: "text-violet-500" },
        { key: "nav.settings", path: "/settings", icon: SettingsIcon, label: "Hub Settings", color: "text-slate-400" },
        { key: "nav.help", path: "/support", icon: HelpCircle, label: "Help & Support", color: "text-sky-500" },
      ]
    }
  ] : isTester ? [
    {
      title: "QA & Testing",
      items: [
        { key: "nav.qa_workbench", path: "/qa", icon: ShieldAlert, label: "QA Workbench" },
        { key: "nav.dashboard", path: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
        { key: "nav.scan_crop", path: "/upload", icon: Camera, label: "AI Scan Center" },
        { key: "nav.analytics", path: "/analytics", icon: Activity, label: "Telemetry & Logs" },
        { key: "nav.scan_history", path: "/history", icon: History, label: "Scan History" },
        { key: "nav.reports", path: "/reports", icon: FileText, label: "Reports" },
      ]
    },
    ...(hardwareMode ? [{
      title: "Device & Monitoring",
      items: [
        { key: "nav.devices", path: "/devices", icon: Cpu, label: "IoT Devices" },
        { key: "nav.node_control", path: "/node-control", icon: Sliders, label: "Node Control Panel" },
        { key: "nav.sd_card", path: "/sdcard", icon: HardDrive, label: "MicroSD Storage" },
        { key: "nav.notifications", path: "/notifications", icon: Bell, label: "Notifications" },
      ]
    }] : [{
      title: "Alerts & Notifications",
      items: [
        { key: "nav.notifications", path: "/notifications", icon: Bell, label: "Notifications" },
      ]
    }]),
    {
      title: "Intelligence & Assistance",
      items: [
        { key: "nav.assistant", path: "/assistant", icon: Bot, label: "AgriShield Chat Assistant" },
      ]
    },
    {
      title: "Account Settings",
      items: [
        { key: "nav.profile", path: "/profile", icon: User, label: "Profile" },
        { key: "nav.settings", path: "/settings", icon: SettingsIcon, label: "Settings" },
      ]
    }
  ] : [
    {
      title: "Main Menu",
      titleKey: "nav.group_main",
      items: [
        { key: "nav.dashboard", path: "/dashboard", icon: LayoutDashboard, label: "Home", color: "text-emerald-500" },
        { key: "nav.scan_crop", path: "/upload", icon: Camera, label: "AI Crop Doctor", color: "text-teal-500" },
        { key: "nav.farm", path: "/farm", icon: Sprout, label: "My Farm", color: "text-emerald-500" },
        { key: "nav.market", path: "/market", icon: TrendingUp, label: "Market", color: "text-amber-500" },
      ]
    },
    ...(hardwareMode ? [{
      title: "My Sensors",
      titleKey: "nav.group_sensors",
      items: [
        { key: "nav.devices", path: "/devices", icon: Cpu, label: "View Sensors", color: "text-sky-500" },
        { key: "nav.node_control", path: "/node-control", icon: Sliders, label: "Sensor Settings", color: "text-indigo-500" },
        { key: "nav.sd_card", path: "/sdcard", icon: HardDrive, label: "MicroSD Storage", color: "text-purple-500" },
      ]
    }] : []),
    {
      title: "Data & Logs",
      titleKey: "nav.group_data",
      items: [
        { key: "nav.scan_history", path: "/history", icon: History, label: "Scan History", color: "text-emerald-500" },
        { key: "nav.telemetry", path: "/analytics", icon: Activity, label: "Telemetry Logs", color: "text-cyan-500" },
      ]
    },
    {
      title: "Help & Settings",
      titleKey: "nav.group_help",
      items: [
        { key: "nav.assistant", path: "/assistant", icon: Bot, label: "AgriShield Chat Assistant", color: "text-emerald-500" },
        { key: "nav.profile", path: "/profile", icon: User, label: "My Profile", color: "text-violet-500" },
        { key: "nav.settings", path: "/settings", icon: SettingsIcon, label: "Settings", color: "text-slate-400" },
      ]
    }
  ];

  return (
    <>
      {/* Mobile Drawer Overlay Backdrop */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-xs lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <aside className={`fixed top-16 bottom-0 left-0 z-40 w-64 border-r border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-[#0a0f1d]/95 backdrop-blur-xl pt-2 transition-transform duration-300 flex flex-col justify-between ${sidebarOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}>
        <nav aria-label="Main Navigation" className="flex-1 px-3 py-4 overflow-y-auto space-y-6">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <p className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-2">
                {group.titleKey ? t(group.titleKey, group.title) : group.title}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isItemAdmin = item.path.startsWith('/admin');
                const isItemProvider = item.path.startsWith('/provider/dashboard');
                const itemTab = isItemAdmin
                  ? (new URLSearchParams(item.path.split('?')[1] || '').get('tab') || 'users')
                  : isItemProvider
                    ? (new URLSearchParams(item.path.split('?')[1] || '').get('tab') || 'fleet')
                    : null;
                const currentProviderTab = searchParams.get('tab') || 'fleet';
                const isActive = isItemAdmin
                  ? (currentPath === '/admin' && currentTab === itemTab)
                  : isItemProvider
                    ? (currentPath === '/provider/dashboard' && currentProviderTab === itemTab)
                    : currentPath === item.path;
                return (
                  <Link
                    key={item.key}
                    to={item.path}
                    onClick={() => {
                      if (window.innerWidth < 1024) setSidebarOpen(false);
                    }}
                    aria-current={isActive ? "page" : undefined}
                    aria-label={t(item.key, item.label)}
                    className={`relative flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold min-h-[44px] transition-all duration-200 stagger-item ${isActive
                        ? 'bg-emerald-600 text-white font-bold shadow-md shadow-emerald-600/25 border-l-4 border-l-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border dark:border-emerald-500/40 dark:border-l-4 dark:border-l-emerald-400'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white hover:translate-x-1'
                      }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`h-5 w-5 transition-colors ${isActive ? 'text-white dark:text-emerald-300' : (item.color || 'text-slate-400')}`} />
                      <span>{t(item.key, item.label)}</span>
                    </div>
                    {isActive && <ChevronRight className="h-4 w-4 text-white dark:text-emerald-300" />}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer System Health Badge — Only for Admin & QA Testers */}
        {(isAdmin || isTester) && (
          <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/60">
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-semibold text-slate-700 dark:text-slate-300">PyTorch AI</span>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold">
                v2.0
              </span>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};

// 8.5 Mobile Bottom Navigation - Clean, Flush, Neatly Aligned Dock
export const BottomNav = () => {
  const location = useLocation();
  const currentPath = location.pathname;
  const { t } = useTranslation();
  const { user } = useAuth();
  const { unreadCount } = useWebSocket() || {};
  const isAdmin = user?.role?.toLowerCase() === 'admin';

  // Admin tabs (Clean 4-tab dock: Dashboard, Alerts, AI Copilot, Settings)
  const adminTabs = [
    {
      key: 'dashboard',
      label: t('nav.dashboard', 'Dashboard'),
      path: '/admin',
      Icon: LayoutDashboard,
      matchPaths: ['/admin'],
    },
    {
      key: 'alerts',
      label: t('nav.alerts_short', 'Alerts'),
      path: '/notifications',
      Icon: Bell,
      matchPaths: ['/notifications'],
      badge: unreadCount > 0 ? unreadCount : null,
    },
    {
      key: 'assistant',
      label: t('nav.chat_assistant', 'Chat Assistant'),
      path: '/assistant',
      Icon: Bot,
      isCenter: true,
      matchPaths: ['/assistant'],
    },
    {
      key: 'settings',
      label: t('nav.settings', 'Settings'),
      path: '/settings',
      Icon: SettingsIcon,
      matchPaths: ['/settings', '/profile'],
    },
  ];

  // Farmer tabs (5 tabs with Camera icon for leaf scan)
  const farmerTabs = [
    {
      key: 'home',
      label: t('nav.home_short', 'Home'),
      path: '/dashboard',
      Icon: LayoutDashboard,
      matchPaths: ['/dashboard'],
    },
    {
      key: 'field',
      label: t('nav.field_short', 'Field'),
      path: '/farm',
      Icon: Activity,
      matchPaths: ['/farm', '/crop-advisory', '/history', '/analytics', '/farm-analytics', '/market', '/reports', '/equipment-booking', '/equipment', '/field-calculator'],
    },
    {
      key: 'scan',
      label: t('nav.scan_short', 'Scan'),
      path: '/scan',
      Icon: Camera,
      isCenter: true,
      matchPaths: ['/scan', '/upload', '/result'],
    },
    {
      key: 'alerts',
      label: t('nav.alerts_short', 'Alerts'),
      path: '/notifications',
      Icon: Bell,
      matchPaths: ['/notifications'],
      badge: unreadCount > 0 ? unreadCount : null,
    },
    {
      key: 'more',
      label: t('nav.more_short', 'More'),
      path: '/more',
      Icon: SettingsIcon,
      matchPaths: ['/more', '/settings', '/profile', '/devices', '/node-control', '/sdcard', '/assistant', '/languages', '/support'],
    },
  ];

  const isEquipmentProvider = user?.role?.toLowerCase() === 'equipment_provider';

  // Equipment Provider tabs (Fleet Hub, AI Copilot, Notifications Inbox, More)
  const providerTabs = [
    {
      key: 'hub',
      label: t('nav.provider_hub', 'Fleet Hub'),
      path: '/provider/dashboard',
      Icon: Truck,
      matchPaths: ['/provider/dashboard', '/provider'],
    },
    {
      key: 'copilot',
      label: t('nav.ai_copilot', 'AI Copilot'),
      path: '/provider/dashboard?tab=copilot',
      Icon: Bot,
      matchPaths: ['/provider/dashboard?tab=copilot', '/assistant'],
    },
    {
      key: 'notifications',
      label: t('nav.notifications', 'Inbox'),
      path: '/notifications',
      Icon: Bell,
      matchPaths: ['/notifications'],
      badge: unreadCount > 0 ? unreadCount : null,
    },
    {
      key: 'more',
      label: t('nav.more_short', 'More'),
      path: '/more',
      Icon: SettingsIcon,
      matchPaths: ['/more', '/settings', '/profile', '/support', '/languages'],
    },
  ];

  const bottomTabs = (isAdmin || currentPath.startsWith('/admin')) ? adminTabs : isEquipmentProvider ? providerTabs : farmerTabs;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 select-none bg-white/95 dark:bg-[#070d19]/95 backdrop-blur-xl border-t border-slate-200/90 dark:border-slate-800/80 shadow-[0_-4px_25px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_30px_rgba(0,0,0,0.6)]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="flex items-center justify-around h-16 max-w-lg mx-auto px-1">
        {bottomTabs.map((tab) => {
          const { Icon } = tab;
          const searchParams = new URLSearchParams(location.search);
          const tabParam = searchParams.get('tab');

          let isActive = false;
          if (isAdmin || currentPath.startsWith('/admin')) {
            if (tab.path.includes('?')) {
              isActive = (location.pathname + location.search) === tab.path;
            } else if (tab.path === '/admin') {
              isActive = location.pathname === '/admin' && (!location.search || location.search === '?tab=overview');
            } else {
              isActive = tab.matchPaths?.some((p) => p === currentPath || currentPath.startsWith(p + '/')) ?? currentPath === tab.path;
            }
          } else if (isEquipmentProvider) {
            if (tab.key === 'copilot') {
              isActive = (location.pathname === '/provider/dashboard' && tabParam === 'copilot') || location.pathname === '/assistant';
            } else if (tab.key === 'hub') {
              isActive = (location.pathname === '/provider/dashboard' && tabParam !== 'copilot') || location.pathname === '/provider';
            } else {
              isActive = tab.matchPaths?.some((p) => p === currentPath || currentPath.startsWith(p + '/')) ?? currentPath === tab.path;
            }
          } else {
            isActive = tab.matchPaths?.some((p) => p === currentPath || currentPath.startsWith(p + '/')) ?? currentPath === tab.path;
          }

          /* ── CENTER ACTION BUTTON (Camera for Farmer, Copilot for Admin) ── */
          if (tab.isCenter) {
            return (
              <Link
                key={tab.key}
                to={tab.path}
                aria-label={tab.label}
                className="flex-1 flex flex-col items-center justify-center py-1 group active:scale-95 transition-transform"
              >
                <div className={`
                  w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-200 shadow-sm
                  ${isActive
                    ? 'bg-gradient-to-tr from-emerald-500 to-teal-400 text-white shadow-emerald-500/40 scale-105 ring-2 ring-emerald-400/40'
                    : 'bg-slate-100 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 border border-slate-200/90 dark:border-slate-700/80 hover:bg-emerald-50 dark:hover:bg-slate-700/80'}
                `}>
                  <Icon className="w-5 h-5 drop-shadow-xs" />
                </div>
                <span className={`text-[10px] font-bold tracking-tight mt-0.5 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
                  }`}>
                  {tab.label}
                </span>
              </Link>
            );
          }

          /* ── BALANCED STANDARD TABS ── */
          return (
            <Link
              key={tab.key}
              to={tab.path}
              aria-label={tab.label}
              className={`
                flex-1 flex flex-col items-center justify-center py-1.5 rounded-xl transition-all duration-150 active:scale-95
                ${isActive ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}
              `}
            >
              <div className="relative flex items-center justify-center">
                <Icon className={`w-5 h-5 transition-transform duration-200 ${isActive ? 'scale-110 text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-400'}`} />
                {tab.badge != null && (
                  <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white dark:border-slate-900 leading-none">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              <span className={`text-[10px] tracking-tight mt-1 leading-none ${isActive ? 'font-extrabold text-emerald-600 dark:text-emerald-400' : 'font-medium text-slate-500 dark:text-slate-400'
                }`}>
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

// 9. Footer Component
export const Footer = () => {
  const { t } = useTranslation();
  const location = useLocation();
  if (location.pathname === '/assistant') return null;

  return (
    <footer className="hidden md:block border-t border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm py-6 mt-auto">
      <div className="mx-auto flex flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6 max-w-7xl">
        <p className="text-center text-xs text-slate-500 dark:text-slate-400 sm:text-left">
          &copy; {new Date().getFullYear()} AgriShield AI Platform. All rights reserved.
        </p>
        <div className="flex items-center gap-4 text-xs text-slate-400 dark:text-slate-500">
          <span>Version 1.0.0</span>
          <span>•</span>
          <span>{t('nav.precision_engine', 'Precision Agriculture Engine')}</span>
        </div>
      </div>
    </footer>
  );
};

// Re-export primitive components for backwards compatibility across older files
export {
  UIPrimitiveSkeleton as Skeleton,
  UIPrimitiveBadge as Badge,
  UIPrimitiveAlert as Alert,
  UIPrimitiveSpinner as Spinner
};
export * from './ui/index';

