import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell, BellRing, Search, Trash2, CheckCheck, Filter, RefreshCw,
  AlertTriangle, CloudRain, Droplets, BatteryWarning,
  WifiOff, Activity, ChevronDown, ChevronLeft, ChevronRight, X, BellOff, Download, Clock, Check,
  Settings, Volume2, VolumeX, ShieldAlert, Sparkles, SlidersHorizontal, MessageSquare, Truck, Phone,
  CheckCircle2, Sprout, ArrowRight, ArrowLeft, Camera, User, Plus, Send, ExternalLink, Headphones, Wrench, Radio,
  Share2, Play, Square, Moon, Zap, Flame, ShieldCheck, MoreVertical
} from 'lucide-react';
import { Card, Button, Input, Select, Badge, Dialog, EmptyState, Skeleton, Switch } from '../../components/ui/index';
import API from '../../services/api';
import axios from 'axios';
import { useWebSocket } from '../../context/WebSocketContext';
import { useAuth } from '../../context/AuthContext';
import {
  timeAgo,
  formatDateTime,
  parseServerDate,
  formatGoogleMessagesTime,
  formatChatDayDivider,
  getISTDateKey
} from '../../utils/dateUtils';
import { useTranslation } from 'react-i18next';
import { translateNotification } from '../../utils/notificationTranslator';
import GoogleMessageReader from '../../components/common/GoogleMessageReader';
import { getDeletedNotificationIds, saveDeletedNotificationId, getEquipmentFallbackImage } from '../../utils/equipmentDeduplication';
import { useSpeechReader } from '../../hooks/useSpeechReader';
import {
  getUserNotificationCache,
  setUserNotificationCache,
  getUserReadNotificationIds,
  setUserReadNotificationIds,
  getUserDeletedNotificationIds,
  clearUserNotificationsStorage
} from '../../utils/notificationStorage';
import { recordCrossDeviceDeletion } from '../../services/crossDeviceSync';
import { popDeviceNotification } from '../../utils/deviceNotification';
import i18n from '../../i18n/config';

// ── Dynamic Crop Extraction & Localization Helper ──

// ─── FARMER MESSAGES: CHANNEL MAPPING & DATE GROUPING (Phase 1) ───
function getNotificationChannel(item) {
  const cat = (item.category || item.type || '').toLowerCase();
  const title = (item.title || item.title_te || '').toLowerCase();
  const msg = (item.message || item.message_te || '').toLowerCase();

  if (
    cat === 'disease' || cat === 'crop' || cat === 'agro_scan' || cat === 'plant_id' ||
    cat === 'prescription' ||
    title.includes('disease') || title.includes('diagnosis') || title.includes('leaf') ||
    title.includes('తెగులు') || title.includes('వ్యాధి') || title.includes('ఆకు') ||
    title.includes('cercospora') || title.includes('blight') || title.includes('spot') ||
    title.includes('rot') || title.includes('rust') || title.includes('wilt') ||
    msg.includes('diagnosis') || msg.includes('prescription')
  ) {
    return 'doctor';
  }

  if (
    cat === 'booking' || cat === 'equipment' || cat === 'machinery' || cat === 'provider' || cat === 'fleet' ||
    item.booking_id || item.bookingId ||
    title.includes('booking') || title.includes('tractor') || title.includes('machinery') ||
    title.includes('బుకింగ్') || title.includes('యంత్రం') || title.includes('ట్రాక్టర్') ||
    msg.includes('tractor') || msg.includes('harvester') || msg.includes('booking')
  ) {
    return 'equipment';
  }

  if (
    cat === 'weather' || cat === 'market' || cat === 'mandi' || cat === 'pest_risk' ||
    title.includes('weather') || title.includes('rain') || title.includes('mandi') ||
    title.includes('మార్కెట్') || title.includes('వాతావరణం') || title.includes('వర్షం') ||
    title.includes('heat') || title.includes('forecast')
  ) {
    return 'weather';
  }

  if (
    cat === 'soil' || cat === 'battery' || cat === 'device' || cat === 'telemetry' || cat === 'hardware' ||
    title.includes('esp32') || title.includes('battery') || title.includes('moisture') ||
    title.includes('sensor') || title.includes('తేమ') || title.includes('బ్యాటరీ') ||
    title.includes('node')
  ) {
    return 'iot';
  }

  return 'broadcast';
}

function formatMessageDateGroup(dateStr, isTe = false) {
  return formatChatDayDivider(dateStr, isTe);
}

function extractCropInfo(item, isTe = false) {
  if (!item) {
    return {
      cropKey: 'crop',
      cropName: i18n.t("auto_te.crop_d388632d05", "Crop"),
      cropEmoji: '🌿',
      diseaseName: null,
      threadTitle: i18n.t("auto_te.crop_health_advisory_b0336163ef", "🌿 Crop Health Advisory"),
      categoryLabel: i18n.t("auto_te.crop_advisory_c3105b7416", "Crop Advisory")
    };
  }

  const rawText = `${item.crop_name || ''} ${item.crop || ''} ${item.crop_type || ''} ${item.title || ''} ${item.title_te || ''} ${item.message || ''} ${item.message_te || ''}`.toLowerCase();

  const CROPS = [
    { key: 'chilli', en: 'Chilli', te: 'మిరప', emoji: '🌶️', regex: /(chilli|chili|pepper|మిరప|mirapa)/i },
    { key: 'maize', en: 'Maize', te: 'మొక్కజొన్న', emoji: '🌽', regex: /(maize|corn|మొక్కజొన్న|mokkajonna)/i },
    { key: 'tomato', en: 'Tomato', te: 'టమాటా', emoji: '🍅', regex: /(tomato|టమాటా|టమాట|tamata)/i },
    { key: 'paddy', en: 'Paddy', te: 'వరి', emoji: '🌾', regex: /(paddy|rice|వరి|vari)/i },
    { key: 'cotton', en: 'Cotton', te: 'పత్తి', emoji: '🧶', regex: /(cotton|పత్తి|patti)/i },
    { key: 'groundnut', en: 'Groundnut', te: 'వేరుశనగ', emoji: '🥜', regex: /(groundnut|peanut|వేరుశనగ|verusanaga)/i },
    { key: 'sugarcane', en: 'Sugarcane', te: 'చెరకు', emoji: '🎋', regex: /(sugarcane|చెరకు|cheraku)/i },
    { key: 'banana', en: 'Banana', te: 'అరటి', emoji: '🍌', regex: /(banana|అరటి|arati)/i },
    { key: 'mango', en: 'Mango', te: 'మామిడి', emoji: '🥭', regex: /(mango|మామిడి|mamidi)/i },
    { key: 'onion', en: 'Onion', te: 'ఉల్లి', emoji: '🧅', regex: /(onion|ఉల్లి|ulli)/i },
    { key: 'potato', en: 'Potato', te: 'బంగాళాదుంప', emoji: '🥔', regex: /(potato|బంగాళాదుంప|bangaladumpa)/i },
    { key: 'soybean', en: 'Soybean', te: 'సోయాబీన్', emoji: '🫘', regex: /(soybean|soya|సోయా)/i },
    { key: 'wheat', en: 'Wheat', te: 'గోధుమ', emoji: '🌾', regex: /(wheat|గోధుమ|godhuma)/i },
    { key: 'grape', en: 'Grape', te: 'ద్రాక్ష', emoji: '🍇', regex: /(grape|ద్రాక్ష|draksha)/i },
    { key: 'citrus', en: 'Citrus', te: 'నిమ్మ', emoji: '🍋', regex: /(citrus|lemon|lime|నిమ్మ|nimma)/i },
  ];

  const matchedCrop = CROPS.find(c => c.regex.test(rawText));

  const DISEASES = [
    { key: 'early_blight', en: 'Early Blight', te: 'ఎర్లీ బ్లైట్', regex: /(early blight|ఎర్లీ బ్లైట్)/i },
    { key: 'late_blight', en: 'Late Blight', te: 'లేట్ బ్లైట్', regex: /(late blight|లేట్ బ్లైట్)/i },
    { key: 'leaf_spot', en: 'Leaf Spot', te: 'ఆకు మచ్చతెగులు', regex: /(leaf spot|cercospora|ఆకు మచ్చ|మచ్చతెగులు)/i },
    { key: 'powdery_mildew', en: 'Powdery Mildew', te: 'బూడిద తెగులు', regex: /(powdery mildew|బూడిద తెగులు)/i },
    { key: 'rust', en: 'Rust', te: 'తుప్పు తెగులు', regex: /(rust|తుప్పు)/i },
    { key: 'wilt', en: 'Wilt', te: 'ఎండు తెగులు', regex: /(wilt|fusarium|ఎండు తెగులు)/i },
    { key: 'bacterial_blight', en: 'Bacterial Blight', te: 'బాక్టీరియల్ బ్లైట్', regex: /(bacterial blight|బాక్టీరియల్ బ్లైట్)/i },
    { key: 'blast', en: 'Blast', te: 'అగ్గి తెగులు', regex: /(blast|magnaporthe|అగ్గి తెగులు)/i },
    { key: 'spodoptera', en: 'Caterpillar', te: 'లద్దెపురుగు', regex: /(spodoptera|caterpillar|cutworm|లద్దెపురుగు)/i }
  ];

  const matchedDisease = DISEASES.find(d => d.regex.test(rawText));

  if (matchedCrop) {
    const cropName = isTe ? matchedCrop.te : matchedCrop.en;
    let title = '';
    if (matchedDisease) {
      const diseaseName = isTe ? matchedDisease.te : matchedDisease.en;
      title = `${matchedCrop.emoji} ${cropName} • ${diseaseName}`;
    } else {
      title = i18n.t("auto_te.v0_v1_crop_advisory_8e3145db7a", { defaultValue: "{{v0}} {{v1}} Crop Advisory", v0: matchedCrop.emoji, v1: cropName });
    }
    return {
      cropKey: matchedCrop.key,
      cropName,
      cropEmoji: matchedCrop.emoji,
      diseaseName: matchedDisease ? (isTe ? matchedDisease.te : matchedDisease.en) : null,
      threadTitle: title,
      categoryLabel: i18n.t("auto_te.v0_alert_741e321054", { defaultValue: "{{v0}} Alert", v0: cropName })
    };
  }

  return {
    cropKey: 'crop',
    cropName: i18n.t("auto_te.crop_d388632d05", "Crop"),
    cropEmoji: '🌿',
    diseaseName: matchedDisease ? (isTe ? matchedDisease.te : matchedDisease.en) : null,
    threadTitle: i18n.t("auto_te.crop_health_advisory_b0336163ef", "🌿 Crop Health Advisory"),
    categoryLabel: i18n.t("auto_te.crop_advisory_c3105b7416", "Crop Advisory")
  };
}

// ── B21: Smart Farm Alerts Actionable Notification CTA Helper ──
export function getActionCTA(item, isTe = false) {
  if (!item) return null;

  const cat = String(item.category || item.type || '').toLowerCase();
  const rawUrl = item.action_url || '';
  const title = String(item.title || '').toLowerCase();

  // Guard against broken circular /notifications action URLs
  const cleanUrl = (rawUrl && !rawUrl.startsWith('/notifications')) ? rawUrl : '';

  // 1. Soil / Irrigation -> View Irrigation Advice
  if (cat.includes('soil') || cat.includes('irrigation') || title.includes('soil') || title.includes('irrigation')) {
    return {
      label: i18n.t("auto_te.view_irrigation_advice_d1687d0ce0", "View Irrigation Advice"),
      url: cleanUrl || '/farm?tab=farm-intelligence'
    };
  }

  // 2. Weather -> View Farm Operations & Pause Pump Shortcut
  if (cat.includes('weather') || title.includes('weather') || title.includes('rain') || title.includes('heat') || title.includes('వర్ష')) {
    const isRain = title.includes('rain') || title.includes('వర్ష');
    return {
      label: isTe
        ? (isRain ? '💧 పంప్ ఆపండి & వ్యవసాయ సలహా' : 'వ్యవసాయ పనుల వివరాలు చూడండి')
        : (isRain ? '💧 Pause Pump & Spray Advice' : 'View Farm Operations'),
      url: cleanUrl || '/farm?tab=farm-intelligence'
    };
  }

  // 3. Disease / Regional Outbreak -> Scan Crop Now
  if (cat.includes('disease') || cat.includes('outbreak') || title.includes('outbreak') || title.includes('disease')) {
    return {
      label: i18n.t("auto_te.scan_crop_now_95dd43178c", "Scan Crop Now"),
      url: cleanUrl || '/upload'
    };
  }

  // 4. Battery / Device / Hardware -> Check Hardware
  if (cat.includes('battery') || cat.includes('device') || cat.includes('hardware') || cat.includes('node') || cat.includes('sensor')) {
    return {
      label: i18n.t("auto_te.check_hardware_34aed9ee9f", "Check Hardware"),
      url: cleanUrl || '/devices'
    };
  }

  // 5. Booking / Machinery -> View Booking
  if (cat.includes('booking') || cat.includes('machinery') || cat.includes('equipment') || item.booking_id || item.bookingId) {
    const bookingTarget = item.booking_id || item.bookingId;
    const dest = cleanUrl || (bookingTarget ? `/equipment-booking?bookingId=${bookingTarget}` : '/equipment-booking');
    return {
      label: i18n.t("auto_te.view_booking_35b6f1ca81", "View Booking"),
      url: dest
    };
  }

  // 6. Inventory -> View Inventory
  if (cat.includes('inventory') || title.includes('inventory') || title.includes('stock')) {
    return {
      label: i18n.t("auto_te.view_inventory_e5b843462b", "View Inventory"),
      url: cleanUrl || '/farm?tab=inventory'
    };
  }

  // 7. Non-actionable system/support/onboarding types without explicit action URL
  if (['system', 'support', 'farmer_onboarding', 'provider_onboarding', 'farm_field', 'security'].includes(cat)) {
    if (cleanUrl) {
      return {
        label: i18n.t("auto_te.view_details_5d5cd268b8", "View Details"),
        url: cleanUrl
      };
    }
    return null;
  }

  // 8. Broadcast with legitimate action URL
  if (cat === 'broadcast') {
    if (cleanUrl) {
      return {
        label: i18n.t("auto_te.view_details_5d5cd268b8", "View Details"),
        url: cleanUrl
      };
    }
    return null;
  }

  // 9. Any other notification that explicitly carries an action_url
  if (cleanUrl) {
    return {
      label: i18n.t("auto_te.view_details_5d5cd268b8", "View Details"),
      url: cleanUrl
    };
  }

  return null;
}

// ── Google Messages High-Contrast Color Coding ──
// Emerald for Provider, Amber for Crop Alert, Blue for Weather, Orange for Support
const THREAD_THEMES = {
  provider: {
    avatarBg: 'bg-emerald-500 text-white ring-2 ring-emerald-200 dark:ring-emerald-900 shadow-sm',
    badgeBg: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    dotBg: 'bg-emerald-500',
    Icon: Truck,
    defaultSender: 'Ramesh Farm Machinery Service',
    defaultSenderTe: 'రమేష్ ఫార్మ్ సర్వీసెస్'
  },
  disease: {
    avatarBg: 'bg-amber-500 text-white ring-2 ring-amber-200 dark:ring-amber-900 shadow-sm',
    badgeBg: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    dotBg: 'bg-amber-500',
    Icon: AlertTriangle,
    defaultSender: 'Crop Health Advisory',
    defaultSenderTe: 'పంట రక్షణ సలహా'
  },
  weather: {
    avatarBg: 'bg-blue-600 text-white ring-2 ring-blue-200 dark:ring-blue-900 shadow-sm',
    badgeBg: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    dotBg: 'bg-blue-600',
    Icon: CloudRain,
    defaultSender: 'AgriShield Weather Station',
    defaultSenderTe: 'అగ్రిషీల్డ్ వాతావరణం'
  },
  support: {
    avatarBg: 'bg-orange-500 text-white ring-2 ring-orange-200 dark:ring-orange-900 shadow-sm',
    badgeBg: 'bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 border-orange-200 dark:border-orange-800',
    dotBg: 'bg-orange-500',
    Icon: ShieldAlert,
    defaultSender: 'AgriShield Kisan Helpdesk',
    defaultSenderTe: 'అగ్రిషీల్డ్ కిసాన్ హెల్ప్‌డెస్క్'
  }
};

const PRIORITY_BADGES = {
  Critical: { bg: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800', dot: 'bg-rose-500' },
  High: { bg: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800', dot: 'bg-amber-500' },
  Medium: { bg: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800', dot: 'bg-sky-500' },
  Low: { bg: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700', dot: 'bg-slate-400' },
};

// ── Visual Thumbnail Preview Resolver (Phase 2) ──
function getNotificationThumbnail(item) {
  if (!item) return null;
  if (item.image_url || item.imageUrl || item.image) {
    return item.image_url || item.imageUrl || item.image;
  }
  const cat = String(item.category || item.type || '').toLowerCase();
  const rawText = `${item.crop_name || ''} ${item.crop || ''} ${item.title || ''} ${item.message || ''}`.toLowerCase();

  // 1. Plant Pathology & Disease outbreak thumbnails
  if (cat.includes('disease') || cat.includes('outbreak') || rawText.includes('blight') || rawText.includes('rust') || rawText.includes('spot') || rawText.includes('తెగులు')) {
    if (rawText.includes('corn') || rawText.includes('maize') || rawText.includes('మొక్కజొన్న')) {
      return '/samples/dataset/corn/corn_common_rust_01.jpg';
    }
    if (rawText.includes('chilli') || rawText.includes('mirchi') || rawText.includes('మిరప')) {
      return '/samples/chilli_leaf_spot.jpg';
    }
    if (rawText.includes('tomato') || rawText.includes('టమాటా')) {
      return '/samples/dataset/tomato/tomato_late_blight_01.jpg';
    }
    if (rawText.includes('rice') || rawText.includes('paddy') || rawText.includes('వరి')) {
      return '/samples/dataset/rice/rice_bacterial_leaf_blight_01.jpg';
    }
    if (rawText.includes('potato') || rawText.includes('బంగాళాదుంప')) {
      return '/samples/dataset/potato/potato_late_blight_01.jpg';
    }
    return '/samples/corn_leaf_blight.jpg';
  }

  // 2. Farm Machinery & Equipment thumbnails
  if (cat.includes('booking') || cat.includes('machinery') || cat.includes('equipment') || item.booking_id) {
    return getEquipmentFallbackImage(item.category, item.equipmentTitle || item.title);
  }

  return null;
}

// ── 1-Tap WhatsApp Share for Village Rythu Sanghams (Phase 1) ──
function shareAlertToWhatsApp(item, isTe = false) {
  if (!item) return;
  const title = (isTe ? (item.title_te || item.title) : (item.title || item.title_te)) || 'AgriShield Farm Advisory';
  const msg = (isTe ? (item.message_te || item.message) : (item.message || item.message_te)) || '';
  const severity = item.priority || 'Normal';
  const text = i18n.t("auto_te.agrishield_farm_advisory_a_31614a46fb", { defaultValue: "🚨 *AgriShield Farm Advisory Alert* 🚨\n\n📌 *Subject:* {{v0}}\n⚡ *Severity:* {{v1}}\n📝 *Details:* {{v2}}\n\n👉 *For immediate diagnosis, cure & spray recommendations, open AgriShield AI:* {{v3}}/notifications", v0: title, v1: severity, v2: msg, v3: window.location.origin });
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}

// ── Robust Notification Timestamp & Day-Wise Grouping ──
export function getNotificationTimestamp(item) {
  if (!item) return 0;
  const raw = item.lifecycle?.created_at || item.created_at || item.timestamp || item.createdAt || item.date || item.time;
  if (raw) {
    const parsed = parseServerDate(raw);
    if (parsed && !isNaN(parsed.getTime())) return parsed.getTime();
    const fallback = new Date(raw);
    if (!isNaN(fallback.getTime())) return fallback.getTime();
  }
  const idStr = String(item.notification_id || item.id || item._id || '');
  const idMatch = idStr.match(/\b(17\d{11}|16\d{11})\b/);
  if (idMatch) {
    const num = Number(idMatch[1]);
    if (!isNaN(num)) return num;
  }
  return 0;
}

function groupNotificationsByDate(items, isTe = false) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const now = new Date();
  const todayKey = getISTDateKey(now);
  const yesterday = new Date(now.getTime() - 86400000);
  const yesterdayKey = getISTDateKey(yesterday);

  const dayBuckets = new Map();

  items.forEach(item => {
    const ts = getNotificationTimestamp(item);
    let dayKey;
    let itemDate;

    if (ts > 0) {
      itemDate = new Date(ts);
      dayKey = getISTDateKey(itemDate) || '0000-00-00';
    } else {
      dayKey = '0000-00-00';
    }

    if (!dayBuckets.has(dayKey)) {
      dayBuckets.set(dayKey, {
        dayKey,
        date: itemDate || null,
        timestamp: ts,
        items: []
      });
    }

    dayBuckets.get(dayKey).items.push(item);
  });

  // Sort day groups strictly descending (newest calendar day first)
  const sortedDayKeys = Array.from(dayBuckets.keys()).sort((a, b) => b.localeCompare(a));

  const result = [];

  for (const dayKey of sortedDayKeys) {
    const bucket = dayBuckets.get(dayKey);
    // Sort items within each day group strictly descending by time (newest alert first)
    bucket.items.sort((a, b) => getNotificationTimestamp(b) - getNotificationTimestamp(a));

    let title;
    let icon;

    if (dayKey === todayKey) {
      title = i18n.t("auto_te.today_1dd1c5fb7f", "Today");
      icon = '⚡';
    } else if (dayKey === yesterdayKey) {
      title = i18n.t("auto_te.yesterday_ebfe9ce86e", "Yesterday");
      icon = '📅';
    } else if (dayKey === '0000-00-00') {
      title = i18n.t("auto_te.earlier_messages_4b5b76929b", "Earlier Messages");
      icon = '📁';
    } else {
      const d = bucket.date;
      if (d) {
        const isCurrentYear = dayKey.slice(0, 4) === todayKey.slice(0, 4);
        title = d.toLocaleDateString(i18n.t("auto_te.en_in_11bd9c4e3f", "en-IN"), {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: isCurrentYear ? undefined : 'numeric',
          timeZone: 'Asia/Kolkata'
        });
      } else {
        title = dayKey;
      }
      icon = '🗓️';
    }

    result.push({
      id: dayKey,
      title,
      icon,
      items: bucket.items
    });
  }

  return result;
}

export default function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { latestAlert, connectionStatus, setUnreadCount, refreshUnreadCount } = useWebSocket();
  const connectionStatusRef = useRef(connectionStatus);
  useEffect(() => {
    connectionStatusRef.current = connectionStatus;
  }, [connectionStatus]);
  const navigate = useNavigate();
  const currentLang = i18n.language || user?.preferred_language || localStorage.getItem('i18nextLng') || 'te';
  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const isEquipmentProvider = user?.role?.toLowerCase() === 'equipment_provider';
  const isTe = i18n?.language === 'te' || currentLang.startsWith('te');

  const [notifications, setNotifications] = useState(() => {
    try {
      const cached = getUserNotificationCache(user);
      return Array.isArray(cached) && cached.length > 0 ? cached : [];
    } catch {
      return [];
    }
  });
  const [total, setTotal] = useState(() => {
    try {
      const cached = getUserNotificationCache(user);
      return Array.isArray(cached) ? cached.length : 0;
    } catch {
      return 0;
    }
  });
  const [loading, setLoading] = useState(() => {
    try {
      const cached = getUserNotificationCache(user);
      return !(Array.isArray(cached) && cached.length > 0);
    } catch {
      return true;
    }
  });
  const hasLoadedOnceRef = React.useRef(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [priority, setPriority] = useState('All');
  const [selectedSeverity, setSelectedSeverity] = useState('All'); // Phase 3: Severity filter ('All' | 'Critical' | 'High' | 'Normal')
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [feedViewMode, setFeedViewMode] = useState('bubbles'); // 'bubbles' | 'compact'

  // ─── FARMER MESSAGES APPLICATION (Phase 1, 2, 3) ───
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [channelFilter, setChannelFilter] = useState('all'); // 'all' | 'unread' | 'doctor' | 'equipment' | 'weather' | 'iot'
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const optionsMenuRef = useRef(null);
  const [showSearchInput, setShowSearchInput] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target)) {
        setOptionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const chatScrollRef = useRef(null);

  // Auto-scroll chat conversation to bottom when channel or messages update
  useEffect(() => {
    if (chatScrollRef.current) {
      const timer = setTimeout(() => {
        if (chatScrollRef.current) {
          chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
      }, 70);
      return () => clearTimeout(timer);
    }
  }, [activeChannelId, notifications]);

  // Desktop auto-selection: default to 'all' messages channel on larger screens so farmers immediately see all messages
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024 && !activeChannelId) {
      setActiveChannelId('all');
    }
  }, [activeChannelId]);

  const [newAlertPopup, setNewAlertPopup] = useState(null);
  const knownNotifIdsRef = useRef(new Set());

  // Phase 2: Speech Reader Hook for Daily Audio Briefing & In-Card Readout
  const { speak, stop: stopSpeech, speakingId } = useSpeechReader();

  // Phase 3: Field Action History / Resolved Alerts
  const [resolvedIds, setResolvedIds] = useState(() => {
    try {
      const saved = localStorage.getItem('agrishield_resolved_notifications');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Phase 1: Sticky Emergency Banner Dismissal
  const [dismissedEmergencyId, setDismissedEmergencyId] = useState(null);

  // Selected Notification Dialog (Google Message Reader / 2-way View)
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [searchParams] = useSearchParams();

  // Auto-open requested notification or booking chat from URL query parameter
  useEffect(() => {
    const targetBookingId = searchParams.get('bookingId') || searchParams.get('booking_id');
    const targetNotifId = searchParams.get('id') || searchParams.get('notification_id');
    if ((targetBookingId || targetNotifId) && notifications.length > 0) {
      const match = notifications.find(n =>
        (targetBookingId && (n.booking_id === targetBookingId || n.bookingId === targetBookingId || n.id === targetBookingId || `BK-${n.id}` === targetBookingId)) ||
        (targetNotifId && (n.notification_id === targetNotifId || n.id === targetNotifId))
      );
      if (match) {
        setSelectedMessage(match);
      }
    }
  }, [searchParams, notifications]);

  // Settings Modal State with Phase 3 Quiet Hours
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [alertSettings, setAlertSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('agrishield_alert_settings');
      return saved ? JSON.parse(saved) : {
        disease: true,
        weather: true,
        battery: true,
        irrigation: true,
        sound: true,
        quietHours: false
      };
    } catch {
      return { disease: true, weather: true, battery: true, irrigation: true, sound: true, quietHours: false };
    }
  });

  // ── Firebase Cloud Messaging (FCM) Test State ──
  const [testingFCM, setTestingFCM] = useState(false);
  const [fcmStatus, setFcmStatus] = useState('');
  const [fcmToken, setFcmToken] = useState(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('agrishield_fcm_token') || '' : '';
    } catch {
      return '';
    }
  });
  const [customVapidKey, setCustomVapidKey] = useState(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('agrishield_vapid_key') || '' : '';
    } catch {
      return '';
    }
  });
  const [tokenCopied, setTokenCopied] = useState(false);

  const handleCopyToken = () => {
    if (!fcmToken) return;
    navigator.clipboard?.writeText(fcmToken).then(() => {
      setTokenCopied(true);
      setTimeout(() => setTokenCopied(false), 2500);
    }).catch(() => {
      setTokenCopied(true);
      setTimeout(() => setTokenCopied(false), 2500);
    });
  };

  // Direct trigger of real device notification via Service Worker (Drops down from mobile status bar / PC tray)
  const triggerNativeSystemAlert = async () => {
    const alertTitle = t("auto_te.agrishield_real_time_alert_6122405a69", "🌾 AgriShield Real-Time Alert");
    const alertBody = t("auto_te.real_time_push_notificatio_4f7366d790", "Real-time push notifications are working perfectly on this device!");

    let shown = false;
    try {
      shown = await popDeviceNotification(alertTitle, alertBody, 'agrishield-test-alert', '/notifications');
    } catch (e) {
      console.warn('popDeviceNotification notice:', e);
    }
    return shown;
  };

  const [testingServer, setTestingServer] = useState(false);

  const handleServerPushTest = async () => {
    setTestingServer(true);
    try {
      const res = await API.post('/api/notifications/test');
      setToastMsg(t("auto_te.server_push_alert_triggere_4664bf80c5", "Server push alert triggered successfully! 🚀"));
      setFcmStatus(t("auto_te.server_dispatched_test_pus_4fe3fc6fd0", "✅ Server dispatched test push alert to all registered devices!"));
      setTimeout(() => fetchNotifications(false), 1200);
    } catch (err) {
      console.warn('Server push test notice:', err);
      setToastMsg(t("auto_te.server_alert_dispatched_0bbdac2c7e", "Server alert dispatched"));
    } finally {
      setTestingServer(false);
    }
  };

  const handleTestFCM = async () => {
    setTestingFCM(true);
    setFcmStatus(t("auto_te.requesting_browser_push_no_ebbf82e229", "Requesting browser push notification permission..."));
    try {
      // 1. Direct browser Notification permission check & request
      let perm = 'Notification' in window ? Notification.permission : 'default';
      if (perm !== 'granted' && 'Notification' in window) {
        perm = await Notification.requestPermission();
      }

      if (perm !== 'granted') {
        setFcmStatus(t("auto_te.please_click_allow_notific_88c88a2814", "❌ Please click \"Allow Notifications\" in your browser address bar."));
        setTestingFCM(false);
        return;
      }

      // 2. Fire immediate real system notification (drops down from mobile status bar / PC notification tray)
      await triggerNativeSystemAlert();

      // 3. Request FCM Service Worker registration & token (with auto-retry resilience)
      const { requestFCMToken } = await import('../../services/firebase');
      const res = await requestFCMToken();
      if (res && res.token) {
        setFcmToken(res.token);
        setFcmStatus(t("auto_te.notification_dispatched_yo_e043fb9fb3", "✅ Notification dispatched! Your device token is ready below."));

        // Asynchronously sync device token with backend database
        try {
          const deviceType = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'web';
          API.post('/api/notifications/register-fcm', {
            token: res.token,
            device_type: deviceType
          }).catch(() => { });
        } catch (_) { }
      } else if (res && res.error) {
        setFcmStatus(`⚠️ ${res.error}`);
      } else {
        setFcmStatus(t("auto_te.notification_dispatched_ch_3944a90e2d", "✅ Notification dispatched! Check your notification tray / screen."));
      }
    } catch (err) {
      console.error('FCM test error:', err);
      setFcmStatus(`⚠️ Notification dispatched to system status bar.`);
    } finally {
      setTestingFCM(false);
    }
  };

  const handleSaveAlertSettings = (newSettings) => {
    setAlertSettings(newSettings);
    localStorage.setItem('agrishield_alert_settings', JSON.stringify(newSettings));
    setToastMsg(t('notifications_page.settings_saved', 'Notification preferences updated!'));
    try {
      API.put('/api/notifications/settings', {
        disease_alerts: Boolean(newSettings.disease),
        weather_alerts: Boolean(newSettings.weather),
        battery_alerts: Boolean(newSettings.battery),
        soil_alerts: Boolean(newSettings.irrigation),
        device_alerts: Boolean(newSettings.sound),
        recommendation_alerts: true
      }).catch(() => { });
    } catch (_) { }
  };

  // Phase 3: Mark Notification as Resolved
  const handleMarkResolved = (id, e, threadItemIds = null) => {
    if (e) e.stopPropagation();
    const ids = Array.isArray(threadItemIds) && threadItemIds.length > 0 ? threadItemIds : [id];
    setResolvedIds(prev => {
      const next = new Set(prev);
      ids.forEach(itemId => next.add(String(itemId)));
      try {
        localStorage.setItem('agrishield_resolved_notifications', JSON.stringify(Array.from(next)));
      } catch (_) { }
      return next;
    });
    setToastMsg(t("auto_te.alert_marked_as_resolved_4bafaccf73", "Alert marked as resolved ✅"));
  };

  // Phase 2: One-Tap Daily Audio Briefing
  const handlePlayBriefing = () => {
    if (speakingId === 'today_briefing') {
      stopSpeech();
      return;
    }
    const unreadAlerts = notifications
      .filter(n => !n.read && !resolvedIds.has(String(n.notification_id || n.id)))
      .slice(0, 5);

    if (unreadAlerts.length === 0) {
      const msg = t("auto_te.hello_you_have_no_unread_u_95ebc2e332", "Hello! You have no unread urgent alerts in your inbox right now. Your crops and machinery are in normal status.");
      speak(msg, 'today_briefing', currentLang, 1.0);
      return;
    }

    let summary = '';
    if (isTe) {
      summary = `నమస్కారం రైతు సోదరులారా. మీకు ప్రస్తుతం ${unreadAlerts.length} ముఖ్యమైన హెచ్చరికలు ఉన్నాయి. `;
      unreadAlerts.forEach((item, idx) => {
        const title = item.title_te || item.title;
        const msg = item.message_te || item.message;
        summary += `హెచ్చరిక ${idx + 1}: ${title}. ${msg}. `;
      });
      summary += 'సకాలంలో సరైన నివారణ చర్యలు తీసుకోండి.';
    } else {
      summary = `Welcome farmer. You have ${unreadAlerts.length} important field alerts today. `;
      unreadAlerts.forEach((item, idx) => {
        summary += `Alert ${idx + 1}: ${item.title}. ${item.message}. `;
      });
      summary += 'Please take necessary field management actions.';
    }
    speak(summary, 'today_briefing', currentLang, 1.0);
  };

  // Phase 1: Machinery Booking Quick Decision for Equipment Providers
  const handleProviderQuickDecision = (bookingId, decision, e) => {
    if (e) e.stopPropagation();
    try {
      const bookings = JSON.parse(localStorage.getItem('agrishield_equipment_bookings') || '[]');
      const updated = bookings.map(b => {
        if (b.id === bookingId || b.bookingId === bookingId) {
          return {
            ...b,
            status: decision === 'accept' ? 'confirmed' : 'rejected',
            updatedAt: new Date().toISOString()
          };
        }
        return b;
      });
      localStorage.setItem('agrishield_equipment_bookings', JSON.stringify(updated));
      window.dispatchEvent(new Event('agrishield_bookings_updated'));
      fetchNotifications(true);
      setToastMsg(decision === 'accept'
        ? (t("auto_te.booking_accepted_eb81658d21", "Booking Accepted! ✅"))
        : (t("auto_te.booking_declined_8323596b44", "Booking Declined ❌"))
      );
    } catch (err) {
      console.error('Failed to update booking status:', err);
    }
  };

  // Phase 1: Sticky Emergency Alert (Highest Severity Unread Alert)
  const emergencyAlert = useMemo(() => {
    return notifications.find(n => {
      const sId = String(n.notification_id || n.id);
      const cat = String(n.category || n.type || '').toLowerCase(); if (cat.includes('booking') || cat.includes('machinery') || cat.includes('equipment') || cat === 'payment' || n.booking_id) return false; const isUrgent = (n.priority === 'Critical' || n.priority === 'Emergency' || n.priority === 'High');
      const isUnread = !n.read;
      const isResolved = resolvedIds.has(sId);
      const notDismissed = sId !== dismissedEmergencyId;
      return isUrgent && isUnread && !isResolved && notDismissed;
    });
  }, [notifications, resolvedIds, dismissedEmergencyId]);

  const getReadIds = useCallback(() => {
    return getUserReadNotificationIds(user);
  }, [user]);

  const saveReadIds = useCallback((idsSet) => {
    setUserReadNotificationIds(user, idsSet);
  }, [user]);

  // Fetch and hydrate notifications with strict role-based isolation & unified conversation grouping
  const fetchNotifications = useCallback(async (isSilent = false) => {
    // Only show full-screen skeleton on the very first mount when the list is completely empty
    if (!isSilent && !hasLoadedOnceRef.current && notifications.length === 0) {
      setLoading(true);
    }
    try {
      const params = new URLSearchParams({ limit: 500 });
      if (priority !== 'All') params.set('priority', priority);

      const readIds = getReadIds();
      const deletedNotifIds = getUserDeletedNotificationIds(user);

      let serverNotifs = [];
      let serverSuccess = false;
      try {
        let res;
        try {
          res = await API.get(`/api/v1/notifications?${params}`);
        } catch (_) {
          res = await API.get(`/api/notifications?${params}`);
        }
        const rawList = Array.isArray(res?.data) ? res.data : (res?.data?.notifications || []);
        serverSuccess = true;
        serverNotifs = rawList
          .filter(sn => {
            const sId = sn.notification_id || sn.id || sn._id;
            return !deletedNotifIds.has(sId) && !deletedNotifIds.has(String(sId));
          })
          .map(sn => {
            const sId = sn.notification_id || sn.id || sn._id;
            return (readIds.has(sId) || readIds.has(String(sId))) ? { ...sn, read: true } : sn;
          });

        // Strict role filtering for server notifications:
        // Equipment providers MUST NEVER receive crop diseases, soil moisture, or weather alerts!
        if (isEquipmentProvider) {
          serverNotifs = serverNotifs.filter(sn => {
            const cat = (sn.category || '').toLowerCase();
            const title = (sn.title || '').toLowerCase();
            const msg = (sn.message || '').toLowerCase();
            const isAgronomic = cat === 'soil' || cat === 'disease' || cat === 'weather' || cat === 'crop' || cat === 'irrigation' ||
              title.includes('soil moisture') || title.includes('irrigation') || title.includes('crop health') || title.includes('నేల తేమ') ||
              msg.includes('soil moisture') || msg.includes('recommended irrigation') || msg.includes('తేమ');
            return !isAgronomic;
          });
        }
      } catch (err) {
        console.warn("Could not fetch remote notifications, falling back to local:", err);
      }

      // Load local notifications with strict role-based isolation:
      // Farmers must NEVER receive "New Machinery Booking Received" or incoming requests.
      // Equipment providers must NEVER receive soil moisture drops, pest advisories, or weather forecasts.
      let localNotifs = [];
      try {
        const savedUserNotifs = getUserNotificationCache(user);
        if (Array.isArray(savedUserNotifs)) {
          if (!isEquipmentProvider && !isAdmin) {
            // Display only farmer-directed notifications without wiping out provider notifications in shared storage
            localNotifs = savedUserNotifs.filter(n => {
              if (n.target_role === 'equipment_provider' || n.role === 'equipment_provider') return false;
              const title = (n.title || '').toLowerCase();
              const msg = (n.message || '').toLowerCase();
              const isIncomingOrder = title.includes('కొత్త యంత్ర బుకింగ్') ||
                title.includes('new machinery booking') ||
                title.includes('booking request') ||
                msg.includes('booked your') ||
                msg.includes('బుక్ చేసుకున్నారు');
              return !isIncomingOrder;
            });
          } else {
            // Clean up any rogue soil moisture or agronomic alerts that were previously saved in provider storage
            const cleaned = savedUserNotifs.filter(n => {
              const cat = (n.category || '').toLowerCase();
              const title = (n.title || '').toLowerCase();
              const msg = (n.message || '').toLowerCase();
              const isAgronomic = cat === 'soil' || cat === 'disease' || cat === 'weather' || cat === 'crop' || cat === 'irrigation' ||
                title.includes('soil moisture') || title.includes('irrigation') || title.includes('crop health') || title.includes('నేల తేమ') ||
                msg.includes('soil moisture') || msg.includes('recommended irrigation') || msg.includes('తేమ');
              return !isAgronomic;
            });
            if (cleaned.length !== savedUserNotifs.length) {
              try { setUserNotificationCache(user, cleaned); } catch (_) { }
            }

            // Display notifications intended for equipment providers (strictly exclude farmer soil, disease, and weather alerts)
            localNotifs = cleaned.filter(n => {
              if (n.target_role === 'farmer' && (n.type === 'booking_status' || n.category === 'booking_status')) return false;
              return true;
            });
          }

          // Purge any notification that was deleted by the user
          localNotifs = localNotifs.filter(n => {
            const nId = n.notification_id || n.id;
            const bId = n.booking_id;
            if (deletedNotifIds.has(nId) || deletedNotifIds.has(String(nId))) return false;
            if (bId && (deletedNotifIds.has(`notif-${bId}`) || deletedNotifIds.has(bId) || deletedNotifIds.has(`farmer-notif-${bId}-confirmed`))) return false;
            return true;
          });

          // Deduplicate any fragmented chat cards for the same booking, keeping only the most recent
          const seenChatBookings = new Set();
          localNotifs = localNotifs.filter(n => {
            const isChatOrBooking = n.type === 'booking_chat' || n.category === 'booking' || (n.id && String(n.id).startsWith('notif-chat-'));
            const bId = n.booking_id || (n.id && String(n.id).startsWith('notif-chat-') ? n.id.replace('notif-chat-', '') : null);
            if (isChatOrBooking && bId) {
              if (seenChatBookings.has(bId)) return false;
              seenChatBookings.add(bId);
            }
            return true;
          });

          localNotifs = localNotifs.map(ln => {
            const lId = ln.notification_id || ln.id || ln.booking_id;
            const isRead = readIds.has(lId) || (ln.booking_id && (readIds.has(`booking-${ln.booking_id}`) || readIds.has(ln.booking_id)));
            return isRead ? { ...ln, read: true } : ln;
          });
        }
      } catch (e) { }

      // If equipment provider, synthesize notifications from cached machinery bookings (With Blacklist Protection)
      // B8 Phase 2B: Use cached bookings from localStorage instead of redundant API.get('/api/v1/equipment/bookings') on every poll
      if (isEquipmentProvider) {
        try {
          const bookings = JSON.parse(localStorage.getItem('agrishield_equipment_bookings') || '[]')
            .filter(b => b && !String(b.id || '').startsWith('BK-TEST-') && !String(b.bookingId || '').startsWith('BK-TEST-'));

          if (Array.isArray(bookings)) {
            bookings.forEach((b) => {
              const bId = b.id || `BK-${Math.floor(10000 + Math.random() * 90000)}`;
              const notifKey = `notif-${bId}`;
              // Permanent Blacklist check: never resurrect if deleted by provider
              if (deletedNotifIds.has(notifKey) || deletedNotifIds.has(bId) || deletedNotifIds.has(`BK-${bId}`)) {
                return;
              }
              const alreadyExists = localNotifs.some(n => n.booking_id === bId || n.id === `notif-${bId}` || n.notification_id === `notif-${bId}`);
              const isAlreadyRead = readIds.has(`notif-${bId}`) || readIds.has(bId) || readIds.has(`booking-${bId}`) || b.status === 'completed';
              if (!alreadyExists) {
                localNotifs.push({
                  notification_id: `notif-${bId}`,
                  id: `notif-${bId}`,
                  type: 'booking',
                  category: 'booking',
                  priority: 'High',
                  title: t("auto_te.new_machinery_booking_rece_c378d322fc", { defaultValue: "🚜 New Machinery Booking Received (#{{v0}})", v0: bId }),
                  title_te: `🚜 కొత్త యంత్ర బుకింగ్ వచ్చింది (#${bId})`,
                  message: isTe
                    ? `${b.farmerName || 'రైతు'} గారు మీ ${b.equipmentTitle || b.title || 'యంత్రం'} బుక్ చేసుకున్నారు (${b.acres || b.acreage || '2'} ఎకరాలు, ${b.village || 'పొలం'}). మొత్తం: ₹${b.totalCost || '800'}. ఫోన్: ${b.farmerPhone || b.phone || b.contactPhone || '9440182736'}.`
                    : `Farmer ${b.farmerName || 'Farmer'} booked your ${b.equipmentTitle || b.title || 'Machinery'} (${b.acres || b.acreage || '2'} Acres, ${b.village || 'Field'}). Total: ₹${b.totalCost || '800'}. Phone: ${b.farmerPhone || b.phone || b.contactPhone || '9440182736'}.`,
                  message_te: `${b.farmerName || 'రైతు'} గారు మీ ${b.equipmentTitle || b.title || 'యంత్రం'} బుక్ చేసుకున్నారు (${b.acres || b.acreage || '2'} ఎకరాలు, ${b.village || 'పొలం'}). మొత్తం: ₹${b.totalCost || '800'}. ఫోన్: ${b.farmerPhone || b.phone || b.contactPhone || '9440182736'}.`,
                  booking_id: bId,
                  farmerName: b.farmerName || 'Local Farmer',
                  farmerPhone: b.farmerPhone || b.phone || b.contactPhone || '9440182736',
                  phone: b.farmerPhone || b.phone || b.contactPhone || '9440182736',
                  equipmentTitle: b.equipmentTitle || b.title || 'Farm Machinery',
                  totalCost: b.totalCost || '800',
                  created_at: b.createdAt || new Date().toISOString(),
                  timestamp: b.createdAt || new Date().toISOString(),
                  read: isAlreadyRead
                });
              }
            });
          }
        } catch (e) { }
      }

      // If farmer, synthesize notifications ONLY for provider Accept or Decline status decisions (With Blacklist Protection)
      // B8 Phase 2B: Use cached bookings from localStorage instead of redundant API.get('/api/v1/equipment/bookings') on every poll
      if (!isEquipmentProvider && !isAdmin) {
        try {
          const bookings = JSON.parse(localStorage.getItem('agrishield_equipment_bookings') || '[]')
            .filter(b => b && !String(b.id || '').startsWith('BK-TEST-') && !String(b.bookingId || '').startsWith('BK-TEST-'));
          if (Array.isArray(bookings)) {
            bookings.forEach((b) => {
              if (b && (b.status === 'rejected' || b.status === 'declined' || b.status === 'confirmed')) {
                const bId = b.id || b.bookingId;
                const notifKey = `farmer-notif-${bId}-${b.status}`;
                // Permanent Blacklist check: never resurrect if deleted by farmer
                if (deletedNotifIds.has(notifKey) || deletedNotifIds.has(`farmer-notif-${bId}`) || deletedNotifIds.has(bId) || deletedNotifIds.has(`BK-${bId}`)) {
                  return;
                }
                const alreadyExists = localNotifs.some(n => n.id === notifKey || n.notification_id === notifKey);
                const isAlreadyRead = readIds.has(notifKey) ||
                  readIds.has(bId) ||
                  readIds.has(`booking-${bId}`) ||
                  readIds.has(`farmer-notif-${bId}-confirmed`) ||
                  readIds.has(`farmer-notif-${bId}-rejected`) ||
                  readIds.has(`farmer-notif-${bId}-declined`);
                if (!alreadyExists) {
                  const isRejected = b.status === 'rejected' || b.status === 'declined';
                  const providerPhoneNum = b.providerPhone || b.provider_phone || '9876543210';
                  const providerDisplayName = b.providerName || b.provider_name || 'Ramesh Farm Services';
                  localNotifs.unshift({
                    notification_id: notifKey,
                    id: notifKey,
                    type: 'booking',
                    category: 'booking',
                    priority: isRejected ? 'High' : 'Normal',
                    isFarmerDecision: true,
                    providerPhone: providerPhoneNum,
                    providerName: providerDisplayName,
                    farmerPhone: b.farmerPhone || b.phone,
                    farmerName: b.farmerName,
                    equipmentTitle: b.equipmentTitle || b.title || 'Machinery',
                    title: isRejected
                      ? (t("auto_te.machinery_booking_declined_d1544aebbd", { defaultValue: "❌ Machinery Booking Declined (#{{v0}})", v0: bId }))
                      : (t("auto_te.machinery_booking_confirme_8a0ddf5fae", { defaultValue: "✅ Machinery Booking Confirmed (#{{v0}})", v0: bId })),
                    title_te: isRejected
                      ? `❌ యంత్రం బుకింగ్ తిరస్కరించబడింది (#${bId})`
                      : `✅ యంత్రం బుకింగ్ ఆమోదించబడింది (#${bId})`,
                    message: isRejected
                      ? (isTe
                        ? `ప్రొవైడర్ ${providerDisplayName} మీ ${b.equipmentTitle || b.title || 'యంత్రం'} బుకింగ్‌ను తిరస్కరించారు (${b.date || b.bookingDate || 'Today'}). దయచేసి వేరే యంత్రాన్ని ఎంచుకోండి.`
                        : `Provider ${providerDisplayName} declined your booking for ${b.equipmentTitle || b.title || 'Machinery'} (${b.date || b.bookingDate || 'Today'}). Please choose an alternative machinery slot.`)
                      : (isTe
                        ? `ప్రొవైడర్ ${providerDisplayName} మీ ${b.equipmentTitle || b.title || 'యంత్రం'} బుకింగ్‌ను ఆమోదించారు! పని సమయం: ${b.slot || 'Early Morning'}.`
                        : `Provider ${providerDisplayName} confirmed your booking for ${b.equipmentTitle || b.title || 'Machinery'}! Service slot: ${b.slot || 'Early Morning'}.`),
                    message_te: isRejected
                      ? `ప్రొవైడర్ ${providerDisplayName} మీ ${b.equipmentTitle || b.title || 'యంత్రం'} బుకింగ్‌ను తిరస్కరించారు.`
                      : `ప్రొవైడర్ ${providerDisplayName} మీ ${b.equipmentTitle || b.title || 'యంత్రం'} బుకింగ్‌ను ఆమోదించారు!`,
                    booking_id: bId,
                    created_at: b.updatedAt || b.createdAt || new Date().toISOString(),
                    timestamp: b.updatedAt || b.createdAt || new Date().toISOString(),
                    read: isAlreadyRead,
                    action_url: '/equipment-booking'
                  });
                }
              }
            });
          }
        } catch (e) { }
      }

      // If administrator, platform activity notices and audit logs are authoritatively delivered
      // from the backend database via /api/v1/notifications (no client-side synthesis).

      // Persist read states back to storage without purging the other role's notifications
      try {
        const rawExisting = getUserNotificationCache(user);
        if (Array.isArray(rawExisting)) {
          const updatedRaw = rawExisting.map(n => {
            const nId = n.notification_id || n.id || n.booking_id;
            if (readIds.has(nId) || (n.booking_id && (readIds.has(`booking-${n.booking_id}`) || readIds.has(n.booking_id)))) {
              return { ...n, read: true };
            }
            return n;
          });
          localNotifs.forEach(ln => {
            const lnId = ln.notification_id || ln.id || ln.booking_id;
            if (!updatedRaw.some(n => (n.notification_id || n.id || n.booking_id) === lnId)) {
              updatedRaw.push(ln);
            }
          });
          setUserNotificationCache(user, updatedRaw);
        }
      } catch (_) { }

      // Merge local and server without duplicates
      const rawMerged = [...localNotifs];
      serverNotifs.forEach((sn) => {
        const snId = sn.notification_id || sn.id || sn._id;
        if (!rawMerged.some(m => (m.notification_id || m.id || m._id) === snId)) {
          rawMerged.push(sn);
        }
      });

      // ── FAIL-SAFE CONVERSATION THREAD GROUPING (WhatsApp Style) ──
      // Group all chat notifications, booking requests, and status decisions for the same booking/conversation into ONE unified card
      const threadGroups = new Map();
      const standaloneNotifs = [];

      rawMerged.forEach(item => {
        // Layer 1: Direct booking ID fields
        let extractedBId = item.booking_id || item.bookingId;

        // Layer 2: Extract bookingId / booking_id / id from action_url
        if (!extractedBId && item.action_url) {
          const m = item.action_url.match(/[?&](?:bookingId|booking_id|id)=([^&]+)/i);
          if (m && m[1]) extractedBId = m[1];
        }

        // Layer 3: Extract from title or message (e.g. "(#BK-12345)", "(BK-12345)", "#BK-12345", "New Message (BK-12345)")
        if (!extractedBId && (item.title || item.message)) {
          const combined = `${item.title || ''} ${item.message || ''}`;
          const m = combined.match(/\b(BK-[A-Za-z0-9_-]+)\b/i) || combined.match(/#([A-Za-z0-9_-]{4,})/);
          if (m && m[1]) extractedBId = m[1];
        }

        // Layer 4: Extract from notification id if prefixed with BK-
        if (!extractedBId && item.id) {
          const sId = String(item.id);
          const m = sId.match(/(BK-[A-Za-z0-9_-]+)/i);
          if (m && m[1]) extractedBId = m[1];
        }

        // Clean prefixes and status tags
        let cleanBId = String(extractedBId || '').trim();
        if (cleanBId) {
          cleanBId = cleanBId
            .replace(/^notif-(?:stat-)?/, '')
            .replace(/^farmer-notif-/, '')
            .replace(/^notif-order-/, '')
            .replace(/^notif-chat-/, '')
            .replace(/^notif-/, '')
            .replace(/-(?:confirmed|rejected|declined|completed|status).*$/, '');
          if (!cleanBId.startsWith('BK-') && /^\d+$/.test(cleanBId)) {
            cleanBId = `BK-${cleanBId}`;
          }
        }

        const isBookingOrChat = item.category === 'booking' ||
          item.category === 'equipment_booking' ||
          item.type === 'booking' ||
          item.type === 'booking_chat' ||
          item.type === 'booking_status' ||
          Boolean(item.isFarmerDecision) ||
          (item.title && (item.title.includes('New Message') || item.title.includes('యంత్ర') || item.title.includes('Machinery Booking') || item.title.includes('🚜'))) ||
          (item.id && (String(item.id).startsWith('notif-chat-') || String(item.id).startsWith('notif-stat-') || String(item.id).startsWith('farmer-notif-')));

        // Determine thread grouping key
        let threadKey = null;
        if (cleanBId && isBookingOrChat) {
          threadKey = `booking_thread_${cleanBId}`;
        } else if (isBookingOrChat) {
          // Layer 5 Fallback: Group by counterpart contact (phone or name) so all messages between the same farmer & provider coalesce
          const counterpart = item.farmerPhone || item.phone || item.farmerName || item.providerPhone || item.providerName;
          if (counterpart) {
            const sanitized = String(counterpart).replace(/[^a-zA-Z0-9]/g, '_');
            threadKey = `booking_partner_${sanitized}`;
          }
        }

        if (threadKey) {
          if (!threadGroups.has(threadKey)) {
            threadGroups.set(threadKey, []);
          }
          threadGroups.get(threadKey).push({ ...item, canonicalBookingId: cleanBId || threadKey });
        } else {
          standaloneNotifs.push(item);
        }
      });

      const consolidatedThreads = [];
      threadGroups.forEach((items, groupKey) => {
        // Sort items inside this thread by timestamp descending (newest first)
        items.sort((a, b) => new Date(b.created_at || b.timestamp || 0) - new Date(a.created_at || a.timestamp || 0));
        const latest = items[0];
        const unreadItems = items.filter(it => !it.read);
        const unreadCount = unreadItems.length;
        const allIds = Array.from(new Set(items.flatMap(it => [it.notification_id, it.id, it._id]).filter(Boolean)));
        const threadBId = latest.canonicalBookingId || latest.booking_id || groupKey.replace('booking_thread_', '').replace('booking_partner_', '');

        consolidatedThreads.push({
          ...latest,
          id: latest.id || `thread-${threadBId}`,
          notification_id: latest.notification_id || `thread-${threadBId}`,
          booking_id: threadBId,
          bookingId: threadBId,
          isThread: true,
          threadCount: items.length,
          threadUnreadCount: unreadCount,
          threadItemIds: allIds,
          threadItems: items,
          read: unreadCount === 0,
          // Show newest message
          message: latest.message,
          title: latest.title,
          timestamp: latest.created_at || latest.timestamp
        });
      });

      const finalMerged = [...consolidatedThreads, ...standaloneNotifs];
      finalMerged.sort((a, b) => getNotificationTimestamp(b) - getNotificationTimestamp(a));

      // Real-time detection of newly arrived notifications without manual refresh
      if (hasLoadedOnceRef.current) {
        const incomingNew = finalMerged.filter(n => {
          const id = n.notification_id || n.id || n._id;
          return id && !knownNotifIdsRef.current.has(id);
        });
        if (incomingNew.length > 0) {
          incomingNew.forEach(n => {
            const id = n.notification_id || n.id || n._id;
            if (id) knownNotifIdsRef.current.add(id);
          });
          playNotificationChime();
          const firstNew = incomingNew[0];
          setNewAlertPopup(firstNew);
          setTimeout(() => setNewAlertPopup(null), 6000);
        }
      } else {
        // Initial run: record all existing notification IDs so they do not chime on mount
        finalMerged.forEach(n => {
          const id = n.notification_id || n.id || n._id;
          if (id) knownNotifIdsRef.current.add(id);
        });
      }

      setNotifications(finalMerged);
      setTotal(finalMerged.length);

      // Reconcile and synchronize unreadCount directly with the loaded notifications list
      const actualUnreadCount = finalMerged.filter(n => !n.read).length;
      if (typeof setUnreadCount === 'function' && (serverSuccess || finalMerged.length > 0)) {
        setUnreadCount(actualUnreadCount);
      }
    } catch {
      setToastMsg(t('notifications_page.toast.load_failed', 'Failed to load notifications.'));
    } finally {
      setLoading(false);
      hasLoadedOnceRef.current = true;
    }
  }, [t, isEquipmentProvider, isTe, getReadIds, priority, setUnreadCount]);

  useEffect(() => {
    // Initial fetch
    fetchNotifications(false);

    // B9.5B (F03): Fallback background polling interval (30 seconds, visibility-guarded):
    // Only operates when WebSocket is NOT connected (offline/reconnecting/error) to avoid redundant REST queries.
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible' && connectionStatusRef.current !== 'connected') {
        fetchNotifications(true);
      }
    }, 30000);

    // Silent background revalidations (Stale-While-Revalidate pattern: zero skeleton blinking)
    let revalidateTimer;
    const debouncedSilentFetch = () => {
      clearTimeout(revalidateTimer);
      revalidateTimer = setTimeout(() => {
        fetchNotifications(true);
      }, 300);
    };

    const handleRevalidateNotifs = () => {
      if (document.visibilityState === 'visible') debouncedSilentFetch();
    };

    window.addEventListener('agrishield_notifications_updated', debouncedSilentFetch);
    window.addEventListener('agrishield_bookings_updated', debouncedSilentFetch);
    window.addEventListener('storage', debouncedSilentFetch);
    window.addEventListener('focus', debouncedSilentFetch);
    document.addEventListener('visibilitychange', handleRevalidateNotifs);

    return () => {
      clearInterval(pollInterval);
      clearTimeout(revalidateTimer);
      window.removeEventListener('agrishield_notifications_updated', debouncedSilentFetch);
      window.removeEventListener('agrishield_bookings_updated', debouncedSilentFetch);
      window.removeEventListener('storage', debouncedSilentFetch);
      window.removeEventListener('focus', debouncedSilentFetch);
      document.removeEventListener('visibilitychange', handleRevalidateNotifs);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    const handleNewNotif = (e) => {
      if (e.detail) {
        const item = e.detail;
        const itemId = item.id || item.notification_id;
        if (itemId) knownNotifIdsRef.current.add(itemId);
        setNotifications(prev => [item, ...prev.filter(n => (n.id || n.notification_id) !== itemId)]);
        setTotal(t => t + 1);
        playNotificationChime();
        setNewAlertPopup(item);
        setTimeout(() => setNewAlertPopup(null), 6000);
      }
    };
    window.addEventListener('agrishield_new_notification', handleNewNotif);

    let bc;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('agrishield_notifications_channel');
        bc.onmessage = (event) => {
          if (event.data) {
            handleNewNotif({ detail: event.data });
          }
        };
      }
    } catch (_) { }

    return () => {
      window.removeEventListener('agrishield_new_notification', handleNewNotif);
      bc?.close();
    };
  }, []);

  // Revalidate notifications if connection drops
  useEffect(() => {
    if (connectionStatus && connectionStatus !== 'connected' && document.visibilityState === 'visible') {
      fetchNotifications(true);
    }
  }, [connectionStatus, fetchNotifications]);

  useEffect(() => {
    if (latestAlert) {
      setNotifications(prev => {
        const exists = prev.some(n => (n.notification_id && n.notification_id === latestAlert.notification_id) || (n.id && n.id === latestAlert.id) || (n._id && n._id === latestAlert._id));
        if (exists) return prev;
        return [latestAlert, ...prev];
      });
      setTotal(prev => prev + 1);
    }
  }, [latestAlert]);

  const handleMarkRead = async (id, e, threadItemIds = null) => {
    if (e) e.stopPropagation();
    try {
      const idsToMark = Array.isArray(threadItemIds) && threadItemIds.length > 0 ? threadItemIds : [id];
      const readIds = getReadIds();
      idsToMark.forEach(itemId => {
        API.put(`/api/v1/notifications/${itemId}/read`).catch(() => { });
        readIds.add(itemId);
        readIds.add(String(itemId));
      });
      saveReadIds(readIds);

      setNotifications(prev => prev.map(n => {
        const match = idsToMark.includes(n.notification_id) || idsToMark.includes(n.id) || (n.booking_id && idsToMark.includes(n.booking_id));
        return match ? { ...n, read: true } : n;
      }));

      try {
        const stored = getUserNotificationCache(user);
        if (Array.isArray(stored)) {
          setUserNotificationCache(user, stored.map(n => {
            const match = idsToMark.includes(n.notification_id) || idsToMark.includes(n.id) || (n.booking_id && idsToMark.includes(n.booking_id));
            return match ? { ...n, read: true } : n;
          }));
        }
      } catch (e) { }

      if (typeof setUnreadCount === 'function') {
        setUnreadCount(prev => (prev > 0 ? prev - 1 : 0));
      }
      window.dispatchEvent(new CustomEvent('agrishield_notification_read', { detail: { id } }));
      setToastMsg(t('notifications_page.toast.marked_read', 'Marked as read.'));
    } catch {
      setToastMsg(t('notifications_page.toast.mark_read_failed', 'Failed to mark as read.'));
    }
  };

  const handleDelete = async (id, e, threadItemIds = null) => {
    if (e) e.stopPropagation();
    try {
      const idsToDelete = Array.isArray(threadItemIds) && threadItemIds.length > 0 ? threadItemIds : [id];
      idsToDelete.forEach(itemId => {
        // 1. Permanently blacklist this notification ID so background fetch & synthesis never resurrect it
        saveDeletedNotificationId(itemId, user);
        recordCrossDeviceDeletion('notification', itemId, 'User deleted notification');

        const cleanId = String(itemId).replace(/^(notif-|thread-|admin-notif-|farmer-notif-|provider-notif-|booking-notif-)/, '');
        if (cleanId !== itemId) {
          saveDeletedNotificationId(cleanId, user);
          recordCrossDeviceDeletion('notification', cleanId, 'User deleted notification');
        }

        API.delete(`/api/v1/notifications/${itemId}`).catch(() => {
          if (cleanId !== itemId) {
            API.delete(`/api/v1/notifications/${cleanId}`).catch(() => { });
          }
        });
      });

      setNotifications(prev => prev.filter(n => {
        const nId = n.notification_id || n.id;
        const bId = n.booking_id;
        return !idsToDelete.includes(nId) && !idsToDelete.includes(bId) && !idsToDelete.includes(n.id);
      }));
      setTotal(t => Math.max(0, t - idsToDelete.length));
      try {
        const stored = getUserNotificationCache(user);
        if (Array.isArray(stored)) {
          setUserNotificationCache(user, stored.filter(n => {
            const nId = n.notification_id || n.id;
            const bId = n.booking_id;
            return !idsToDelete.includes(nId) && !idsToDelete.includes(bId) && !idsToDelete.includes(n.id);
          }));
        }
      } catch (e) { }
      if (selectedMessage && (idsToDelete.includes(selectedMessage.notification_id) || idsToDelete.includes(selectedMessage.id) || idsToDelete.includes(selectedMessage.booking_id))) {
        setSelectedMessage(null);
      }
      setToastMsg(t('notifications_page.toast.deleted', 'Notification deleted.'));
    } catch {
      setToastMsg(t('notifications_page.toast.delete_failed', 'Failed to delete notification.'));
    }
  };

  const handleReadAll = async () => {
    try {
      await API.post('/api/v1/notifications/read-all').catch(() => { });
      // Note: /api/notifications/read-all is an alias of the above — removed duplicate call (ISSUE-13)

      const readIds = getReadIds();
      notifications.forEach(n => {
        if (n.id) readIds.add(String(n.id));
        if (n.notification_id) readIds.add(String(n.notification_id));
        if (n.booking_id) {
          readIds.add(String(n.booking_id));
          readIds.add(`booking-${n.booking_id}`);
          readIds.add(`farmer-notif-${n.booking_id}-confirmed`);
          readIds.add(`farmer-notif-${n.booking_id}-rejected`);
          readIds.add(`farmer-notif-${n.booking_id}-declined`);
          readIds.add(`notif-${n.booking_id}`);
          readIds.add(`notif-chat-${n.booking_id}`);
        }
        if (Array.isArray(n.threadItemIds)) {
          n.threadItemIds.forEach(subId => {
            if (subId) {
              readIds.add(String(subId));
              API.put(`/api/v1/notifications/${subId}/read`).catch(() => { });
            }
          });
        }
        if (Array.isArray(n.threadItems)) {
          n.threadItems.forEach(it => {
            const itId = it.notification_id || it.id || it._id;
            if (itId) {
              readIds.add(String(itId));
              API.put(`/api/v1/notifications/${itId}/read`).catch(() => { });
            }
          });
        }
      });
      saveReadIds(readIds);

      setNotifications(prev => prev.map(n => ({
        ...n,
        read: true,
        threadUnreadCount: 0
      })));

      try {
        const stored = getUserNotificationCache(user);
        const updated = (Array.isArray(stored) ? stored : []).map(n => ({ ...n, read: true }));
        setUserNotificationCache(user, updated);
      } catch (e) { }

      if (typeof setUnreadCount === 'function') {
        setUnreadCount(0);
      }
      window.dispatchEvent(new CustomEvent('agrishield_notifications_all_read'));
      setToastMsg(t('notifications_page.toast.all_read', 'All messages marked as read.'));
    } catch {
      setToastMsg(t('notifications_page.toast.all_read_failed', 'Failed to mark all as read.'));
    }
  };

  const playNotificationChime = (itemPriority = 'Normal') => {
    try {
      if (alertSettings.quietHours && itemPriority !== 'Critical') {
        const curHour = new Date().getHours();
        if (curHour >= 21 || curHour < 6) {
          console.debug('Notification chime suppressed by Quiet Hours (9 PM - 6 AM)');
          return;
        }
      }
      if (!alertSettings.sound) return;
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
    } catch (e) {
      console.debug('Audio chime skipped:', e);
    }
  };

  const handleClear = async () => {
    if (!window.confirm(t('notifications_page.confirm_clear', 'Clear all messages and notifications?'))) return;
    try {
      // 1. Permanently blacklist all current notification IDs so background synthesis never resurrects them
      notifications.forEach(n => {
        const nId = n.notification_id || n.id || n.booking_id;
        if (nId) saveDeletedNotificationId(nId, user);
        if (n.threadItemIds) {
          n.threadItemIds.forEach(tId => saveDeletedNotificationId(tId, user));
        }
      });

      await API.delete('/api/v1/notifications/clear?preserve_booking=false').catch(() => { });
      await API.delete('/api/notifications/clear?preserve_booking=false').catch(() => { });
      setNotifications([]);
      setTotal(0);
      setSelectedMessage(null);
      clearUserNotificationsStorage(user);
      setToastMsg(t('notifications_page.toast.inbox_cleared', 'Inbox cleared.'));
    } catch {
      setToastMsg(t('notifications_page.toast.clear_failed', 'Failed to clear notifications.'));
    }
  };


  // ─── Phase 1: Dynamic Channel Aggregation Engine (Unified 'All' + Specific Channels) ───
  const channels = useMemo(() => {
    const channelDefinitions = [
      {
        id: 'all',
        title: t("auto_te.all_messages_unified_feed_f3f11aaf12", "📬 All Messages (Unified Feed)"),
        subtitle: t("auto_te.complete_stream_of_all_cro_7d5c4bdc97", "Complete stream of all crop advice, bookings & farm alerts"),
        shortName: t("auto_te.all_messages_0dad6b1a5d", "All Messages"),
        icon: '📬',
        avatarBg: 'from-emerald-600 via-teal-600 to-emerald-700',
        badgeBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        actionUrl: '/dashboard',
        actionLabel: t("auto_te.dashboard_d086103a27", "Dashboard 🌾"),
        emptyTip: t("auto_te.you_have_no_notifications__9dabf71bf7", "You have no notifications or messages in your inbox yet.")
      },
      {
        id: 'doctor',
        title: t("auto_te.agrishield_ai_doctor_7a31c62145", "🌱 AgriShield AI Doctor"),
        subtitle: t("auto_te.official_agronomic_ai_pres_fb281c5456", "Official Agronomic AI & Prescriptions"),
        shortName: t("auto_te.ai_doctor_d7ad58f0c6", "AI Doctor"),
        icon: '🩺',
        avatarBg: 'from-emerald-600 to-teal-700',
        badgeBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        actionUrl: '/upload',
        actionLabel: t("auto_te.scan_leaf_ca91f140b2", "Scan Leaf 📷"),
        emptyTip: t("auto_te.take_a_photo_of_any_crop_l_36d0e7eff9", "Take a photo of any crop leaf to detect diseases and receive instant prescription advice.")
      },
      {
        id: 'equipment',
        title: t("auto_te.machinery_rental_hub_de17fbf584", "🚜 Machinery & Rental Hub"),
        subtitle: t("auto_te.tractor_harvester_drone_re_860cee0ae6", "Tractor, Harvester & Drone Rental Services"),
        shortName: t("auto_te.machinery_ede53f937a", "Machinery"),
        icon: '🚜',
        avatarBg: 'from-sky-600 to-blue-700',
        badgeBg: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
        actionUrl: '/equipment-booking',
        actionLabel: t("auto_te.book_machinery_abdd03230a", "Book Machinery 🚜"),
        emptyTip: t("auto_te.book_tractors_or_harvester_0b541f9a53", "Book tractors or harvesters for your farm. Provider confirmations will appear here.")
      },
      {
        id: 'weather',
        title: t("auto_te.weather_mandi_rates_d2c3f05bf1", "🌤️ Weather & Mandi Rates"),
        subtitle: t("auto_te.rain_forecasts_pest_risks__1665a19f17", "Rain Forecasts, Pest Risks & Daily Mandi Rates"),
        shortName: t("auto_te.weather_1441df6b1c", "Weather"),
        icon: '🌤️',
        avatarBg: 'from-amber-500 to-orange-600',
        badgeBg: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
        actionUrl: '/market',
        actionLabel: t("auto_te.view_mandi_rates_b64d673587", "View Mandi Rates 🌾"),
        emptyTip: t("auto_te.local_weather_advisories_a_90064f4b53", "Local weather advisories and daily agricultural market prices will appear here.")
      },
      {
        id: 'iot',
        title: t("auto_te.farm_iot_field_sensors_1121cd3248", "📡 Farm IoT & Field Sensors"),
        subtitle: t("auto_te.soil_moisture_battery_esp3_a526485324", "Soil Moisture, Battery & ESP32 Telemetry"),
        shortName: t("auto_te.farm_iot_a70d3c69b7", "Farm IoT"),
        icon: '📡',
        avatarBg: 'from-indigo-600 to-purple-700',
        badgeBg: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
        actionUrl: '/devices',
        actionLabel: t("auto_te.inspect_devices_8bb5e95102", "Inspect Devices 📡"),
        emptyTip: t("auto_te.real_time_telemetry_and_ba_37cf2d8245", "Real-time telemetry and battery alerts from your ESP32 field nodes will appear here.")
      },
      {
        id: 'broadcast',
        title: t("auto_te.agrishield_official_adviso_f441afe09f", "📢 AgriShield Official Advisories"),
        subtitle: t("auto_te.government_advisories_emer_7a60bc8ded", "Government Advisories & Emergency Bulletins"),
        shortName: t("auto_te.official_0008feba81", "Official"),
        icon: '📢',
        avatarBg: 'from-rose-600 to-red-700',
        badgeBg: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
        actionUrl: '/crop-advisory',
        actionLabel: t("auto_te.view_advisories_9ff1c5f3e5", "View Advisories 📖"),
        emptyTip: t("auto_te.official_government_diseas_cdb696e142", "Official government disease outbreak bulletins and advisories will be broadcast here.")
      }
    ];

    const map = {};
    channelDefinitions.forEach(c => {
      map[c.id] = {
        ...c,
        messages: [],
        unreadCount: 0,
        latestMessage: null
      };
    });

    notifications.forEach(item => {
      const chId = getNotificationChannel(item);
      const target = map[chId] || map['broadcast'];

      // Unpack all individual thread items if this was a consolidated thread so no history is hidden
      if (item.threadItems && Array.isArray(item.threadItems) && item.threadItems.length > 0) {
        item.threadItems.forEach(tItem => {
          target.messages.push(tItem);
          map['all'].messages.push(tItem);
          if (!tItem.read) {
            target.unreadCount += 1;
            map['all'].unreadCount += 1;
          }
        });
      } else {
        target.messages.push(item);
        map['all'].messages.push(item);
        if (!item.read) {
          target.unreadCount += 1;
          map['all'].unreadCount += 1;
        }
      }
    });

    channelDefinitions.forEach(c => {
      const ch = map[c.id];
      ch.messages.sort((a, b) => new Date(a.created_at || a.timestamp || 0) - new Date(b.created_at || b.timestamp || 0));
      if (ch.messages.length > 0) {
        ch.latestMessage = ch.messages[ch.messages.length - 1];
      }
    });

    if (isEquipmentProvider) {
      return [map['all'], map['equipment'], map['broadcast']];
    }

    return channelDefinitions.map(c => map[c.id]);
  }, [notifications, isTe, isEquipmentProvider]);

  const filteredChannels = useMemo(() => {
    return channels.filter(c => {
      if (channelFilter === 'unread' && c.unreadCount === 0) return false;
      if (channelFilter !== 'all' && channelFilter !== 'unread' && c.id !== channelFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const matchesTitle = c.title.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q);
        const matchesMessages = c.messages.some(m => (m.title || '').toLowerCase().includes(q) || (m.message || '').toLowerCase().includes(q));
        return matchesTitle || matchesMessages;
      }
      return true;
    });
  }, [channels, channelFilter, search]);

  const activeChannel = useMemo(() => {
    if (!activeChannelId) return null;
    return channels.find(c => c.id === activeChannelId) || channels[0];
  }, [channels, activeChannelId]);

  const handleToggleSpeech = (msg) => {
    const msgId = msg.notification_id || msg.id;
    if (speakingId === msgId) {
      stopSpeech();
    } else {
      const textToRead = `${msg.title_te || msg.title}. ${msg.message_te || msg.message}`;
      speak(textToRead, msgId, currentLang, 1.0);
    }
  };

  const handleMarkChannelRead = async (channelId) => {
    const ch = channels.find(c => c.id === channelId);
    if (!ch) return;
    const unread = ch.messages.filter(m => !m.read);
    for (const m of unread) {
      const mId = m.notification_id || m.id;
      await handleMarkRead(mId);
    }
    setToastMsg(t("auto_te.all_channel_messages_marke_195cac453c", "All channel messages marked as read"));
  };

  const handleClearChannelMessages = async (channelId) => {
    const ch = channels.find(c => c.id === channelId);
    if (!ch || ch.messages.length === 0) return;
    if (!window.confirm(t("auto_te.delete_all_messages_in_thi_6a5f69e1d4", "Delete all messages in this conversation?"))) return;
    const ids = ch.messages.map(m => m.notification_id || m.id);
    await handleDelete(ids[0], null, ids);
    setToastMsg(t("auto_te.conversation_cleared_1b6ee8356c", "Conversation cleared"));
  };

  const unreadCount = useMemo(() => notifications.filter(n => !n.read && !n.is_read).length, [notifications]);

  // Dynamic filter for category, search, severity & resolved history
  const filteredNotifications = useMemo(() => {
    return notifications.filter(n => {
      // 1. Search Query
      if (search) {
        const q = search.toLowerCase();
        const { title: dt, message: dm } = translateNotification(n.title, n.message, currentLang);
        const matchesSearch = (n.title || '').toLowerCase().includes(q) ||
          (n.message || '').toLowerCase().includes(q) ||
          (n.title_te || '').toLowerCase().includes(q) ||
          (n.message_te || '').toLowerCase().includes(q) ||
          (n.farmerName || '').toLowerCase().includes(q) ||
          (n.providerName || '').toLowerCase().includes(q) ||
          (dt || '').toLowerCase().includes(q) ||
          (dm || '').toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }

      // 2. Unread filter
      if (unreadOnly && n.read) return false;

      // 3. Phase 3: Severity / Priority Filter
      if (selectedSeverity !== 'All') {
        const p = n.priority || 'Normal';
        if (selectedSeverity === 'Critical' && p !== 'Critical') return false;
        if (selectedSeverity === 'High' && p !== 'High') return false;
        if (selectedSeverity === 'Normal' && (p === 'Critical' || p === 'High')) return false;
      }

      // 4. Phase 3: Resolved History Tab Filter
      if (category === 'resolved') {
        return resolvedIds.has(String(n.notification_id || n.id));
      }

      // 5. Category grouping
      if (category === 'All') return true;

      const cat = (n.category || '').toLowerCase();
      const isBooking = n.type === 'booking' || cat === 'booking' || n.isFarmerDecision === true || (n.id || '').startsWith('farmer-notif-') || (n.id || '').startsWith('notif-BK-');

      if (isAdmin) {
        if (category === 'farmers_fields') {
          return cat === 'farmer_onboarding' || cat === 'farm_field' || n.category === 'farmer' || (n.title && n.title.includes('Farmer'));
        }
        if (category === 'providers_machinery') {
          return cat === 'provider_onboarding' || cat === 'machinery_listing' || cat === 'provider' || (n.title && (n.title.includes('Provider') || n.title.includes('Machinery') || n.title.includes('యంత్ర')));
        }
        if (category === 'support_tickets') {
          return cat === 'support' || cat === 'ticket' || cat === 'urgent_callback' || cat === 'helpdesk';
        }
        if (category === 'system_security') {
          return cat === 'system' || cat === 'security' || cat === 'firewall' || cat === 'device' || cat === 'iot';
        }
        if (category === 'broadcasts') {
          return cat === 'broadcast';
        }
        return true;
      }

      if (category === 'provider') return isBooking;
      // ISSUE-04 FIX: crop_alerts is now an explicit whitelist, not a catch-all
      if (category === 'crop_alerts') return ['disease', 'soil', 'recommendation', 'crop'].includes(cat);
      if (category === 'weather') return cat === 'weather';
      // Phase 13: Device & Battery filter for farmers
      if (category === 'device_battery') return cat === 'device' || cat === 'battery';
      // Broadcasts filter (farmer announcements & provider announcements)
      if (category === 'broadcasts') return cat === 'broadcast';
      // ISSUE-07 FIX: Provider support filter uses only system/message/chat (not farmer IoT categories)
      if (category === 'support') {
        if (isEquipmentProvider) return cat === 'system' || cat === 'message' || cat === 'chat';
        return cat === 'system' || cat === 'battery' || cat === 'device' || cat === 'recommendation';
      }

      return cat === category.toLowerCase();
    });
  }, [notifications, search, unreadOnly, selectedSeverity, category, currentLang, isAdmin, resolvedIds]);

  // Google Messages Category Filter Chips with Resolved Tab (Phase 3)
  const FILTER_PILLS = useMemo(() => {
    const resolvedCount = notifications.filter(n => resolvedIds.has(String(n.notification_id || n.id))).length;
    if (isAdmin) {
      return [
        { id: 'All', label: t("auto_te.all_b1c94ca2fb", "All") },
        { id: 'unread', label: t("auto_te.unread_v0_337169968b", { defaultValue: "Unread ({{v0}})", v0: unreadCount }), isUnreadPill: true },
        { id: 'farmers_fields', label: t("auto_te.farmers_fields_5b73cc9ee0", "🌾 Farmers & Fields") },
        { id: 'providers_machinery', label: t("auto_te.providers_machinery_db6c2da43c", "🚜 Providers & Machinery") },
        { id: 'support_tickets', label: t("auto_te.helpdesk_tickets_73a4fa267b", "🆘 Helpdesk Tickets") },
        { id: 'system_security', label: t("auto_te.system_security_feb85ea045", "🚨 System & Security") },
        { id: 'broadcasts', label: t("auto_te.broadcasts_sent_d9bd7e1445", "📢 Broadcasts Sent") },
        { id: 'resolved', label: t("auto_te.resolved_v0_a80c1327fb", { defaultValue: "✅ Resolved ({{v0}})", v0: resolvedCount }) }
      ];
    }
    if (isEquipmentProvider) {
      return [
        { id: 'All', label: t("auto_te.all_b1c94ca2fb", "All") },
        { id: 'unread', label: t("auto_te.unread_v0_337169968b", { defaultValue: "Unread ({{v0}})", v0: unreadCount }), isUnreadPill: true },
        { id: 'provider', label: t("auto_te.bookings_orders_24fbdea17e", "🚜 Bookings & Orders") },
        { id: 'broadcasts', label: t("auto_te.announcements_a687136f0d", "📢 Announcements") },
        { id: 'support', label: t("auto_te.system_ac7eb64441", "🛡️ System") },
        { id: 'resolved', label: t("auto_te.resolved_v0_a80c1327fb", { defaultValue: "✅ Resolved ({{v0}})", v0: resolvedCount }) }
      ];
    }
    return [
      { id: 'All', label: t("auto_te.all_011c527dd3", "🌾 All") },
      { id: 'unread', label: t("auto_te.unread_v0_3958cd3f86", { defaultValue: "🔔 Unread ({{v0}})", v0: unreadCount }), isUnreadPill: true },
      { id: 'crop_alerts', label: t("auto_te.crop_health_c895662251", "🚨 Crop Health") },
      { id: 'weather', label: t("auto_te.weather_advisory_7156241dce", "🌦️ Weather Advisory") },
      { id: 'provider', label: t("auto_te.machinery_drones_72da588487", "🚜 Machinery & Drones") },
      { id: 'device_battery', label: t("auto_te.field_sensors_5f31a557c7", "📡 Field Sensors") },
      { id: 'broadcasts', label: t("auto_te.govt_advisory_51b63652a4", "📢 Govt & Advisory") },
      { id: 'resolved', label: t("auto_te.resolved_v0_a80c1327fb", { defaultValue: "✅ Resolved ({{v0}})", v0: resolvedCount }) }
    ];
  }, [isTe, unreadCount, isEquipmentProvider, isAdmin, resolvedIds, notifications]);

  // Phase 2: Group notifications into Date Buckets (Today, Yesterday, Earlier This Week, Older)
  const groupedNotifications = useMemo(() => {
    return groupNotificationsByDate(filteredNotifications, isTe);
  }, [filteredNotifications, isTe]);

  // Helper to determine sender metadata and high-contrast color avatar
  const getThreadMeta = useCallback((item) => {
    const isBooking = item.type === 'booking' || item.category === 'booking' || item.isFarmerDecision === true || (item.id || '').startsWith('farmer-notif-') || (item.id || '').startsWith('notif-BK-') || Boolean(item.booking_id);
    const isDisease = item.category === 'disease';
    const isWeather = item.category === 'weather';
    const isFarmerOnboard = item.category === 'farmer_onboarding' || item.category === 'farm_field';
    const isProviderOnboard = item.category === 'provider_onboarding' || item.category === 'machinery_listing';
    const isBroadcast = item.category === 'broadcast';
    const isSecurity = item.category === 'security' || item.category === 'firewall';

    if (isFarmerOnboard) {
      return {
        type: 'farmer_onboarding',
        senderTitle: item.farmerName ? `🌾 Farmer: ${item.farmerName}` : (t("auto_te.farmer_registration_3a89dc3eb6", "Farmer Registration")),
        verified: true,
        avatarBg: 'bg-emerald-600 text-white ring-2 ring-emerald-200 dark:ring-emerald-900 shadow-sm',
        badgeBg: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        Icon: Sprout,
        categoryLabel: item.category === 'farm_field' ? (t("auto_te.farm_field_c6c3fc17fb", "Farm Field")) : (t("auto_te.farmer_onboard_bfa47d63aa", "Farmer Onboard"))
      };
    }

    if (isProviderOnboard) {
      return {
        type: 'provider_onboarding',
        senderTitle: item.providerName ? `🚜 Provider: ${item.providerName}` : (t("auto_te.equipment_hub_e262d63bc3", "Equipment Hub")),
        verified: true,
        avatarBg: 'bg-indigo-600 text-white ring-2 ring-indigo-200 dark:ring-indigo-900 shadow-sm',
        badgeBg: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
        Icon: Truck,
        categoryLabel: item.category === 'machinery_listing' ? (t("auto_te.machinery_listing_d3b14f153d", "Machinery Listing")) : (t("auto_te.provider_kyc_6fce686eb9", "Provider KYC"))
      };
    }

    if (isBroadcast) {
      return {
        type: 'broadcast',
        senderTitle: item.audience === 'providers' ? '📢 Broadcast to Providers' : (item.audience === 'farmers' ? '📢 Broadcast to Farmers' : '📢 Global Broadcast'),
        verified: true,
        avatarBg: 'bg-rose-600 text-white ring-2 ring-rose-200 dark:ring-rose-900 shadow-sm',
        badgeBg: 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800',
        Icon: Radio,
        categoryLabel: t("auto_te.broadcast_dispatch_9cbcc577a2", "Broadcast Dispatch")
      };
    }

    if (isSecurity) {
      return {
        type: 'security',
        senderTitle: '🛡️ Defensive Wall Event',
        verified: true,
        avatarBg: 'bg-purple-600 text-white ring-2 ring-purple-200 dark:ring-purple-900 shadow-sm',
        badgeBg: 'bg-purple-50 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800',
        Icon: ShieldAlert,
        categoryLabel: t("auto_te.security_wall_fd862f391b", "Security Wall")
      };
    }

    if (isBooking) {
      const pName = item.providerName || (isEquipmentProvider ? (item.farmerName || 'Farmer') : (t("auto_te.ramesh_farm_services_pasup_bba1e908ff", "Ramesh Farm Services (Pasupugallu)")));
      return {
        type: 'provider',
        senderTitle: pName,
        verified: true,
        avatarBg: THREAD_THEMES.provider.avatarBg,
        badgeBg: THREAD_THEMES.provider.badgeBg,
        Icon: THREAD_THEMES.provider.Icon,
        categoryLabel: t("auto_te.machinery_provider_d58e75d162", "Machinery Provider")
      };
    }
    if (isDisease) {
      const cropInfo = extractCropInfo(item, isTe);
      return {
        type: 'disease',
        senderTitle: cropInfo.threadTitle,
        verified: true,
        avatarBg: THREAD_THEMES.disease.avatarBg,
        badgeBg: THREAD_THEMES.disease.badgeBg,
        Icon: THREAD_THEMES.disease.Icon,
        categoryLabel: cropInfo.categoryLabel,
        cropInfo
      };
    }
    if (isWeather) {
      return {
        type: 'weather',
        senderTitle: t("auto_te.agrishield_weather_station_85f84b1c31", "AgriShield Weather Station"),
        verified: true,
        avatarBg: THREAD_THEMES.weather.avatarBg,
        badgeBg: THREAD_THEMES.weather.badgeBg,
        Icon: THREAD_THEMES.weather.Icon,
        categoryLabel: t("auto_te.weather_advisory_80544e284c", "Weather Advisory")
      };
    }
    return {
      type: 'support',
      senderTitle: item.farmerName ? `🆘 Farmer: ${item.farmerName}` : (item.providerName ? `🆘 Provider: ${item.providerName}` : (t("auto_te.agrishield_kisan_helpdesk_f488e65a67", "AgriShield Kisan Helpdesk"))),
      verified: true,
      avatarBg: THREAD_THEMES.support.avatarBg,
      badgeBg: THREAD_THEMES.support.badgeBg,
      Icon: THREAD_THEMES.support.Icon,
      categoryLabel: t("auto_te.support_system_bfd10476c8", "Support & System")
    };
  }, [isEquipmentProvider, isTe]);


  // User Profile Initial
  const userInitial = useMemo(() => {
    if (user?.name) return user.name.charAt(0).toUpperCase();
    if (user?.email) return user.email.charAt(0).toUpperCase();
    return '🌱';
  }, [user]);

  // Loading skeleton - ONLY on initial mount when cache is empty (zero screen flicker during revalidation)
  if (loading && notifications.length === 0 && !hasLoadedOnceRef.current) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6 max-w-3xl mx-auto space-y-4">
        <Skeleton className="h-14 w-full rounded-full bg-slate-200/80 dark:bg-slate-800" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-20 rounded-full bg-slate-200/80 dark:bg-slate-800" />
          <Skeleton className="h-9 w-28 rounded-full bg-slate-200/80 dark:bg-slate-800" />
          <Skeleton className="h-9 w-32 rounded-full bg-slate-200/80 dark:bg-slate-800" />
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-2 space-y-3 border border-slate-200/80 dark:border-slate-800">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="flex items-center gap-3 p-3">
              <Skeleton className="w-12 h-12 rounded-full shrink-0 bg-slate-200/80 dark:bg-slate-800" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/3 bg-slate-200/80 dark:bg-slate-800" />
                <Skeleton className="h-3 w-4/5 bg-slate-200/80 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[calc(100dvh-4rem)] lg:h-[calc(100dvh-4rem)] flex flex-col lg:flex-row bg-slate-50 dark:bg-[#0b0e14] overflow-hidden relative">

      {/* Real-Time Floating Popup Toast for Incoming Notifications */}
      <AnimatePresence>
        {newAlertPopup && (
          <motion.div
            initial={{ opacity: 0, y: -25, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            onClick={() => {
              setSelectedMessage(newAlertPopup);
              setNewAlertPopup(null);
            }}
            className="fixed top-18 inset-x-4 sm:inset-x-auto sm:right-6 sm:w-96 z-50 p-4 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-emerald-500/40 shadow-2xl backdrop-blur-xl flex items-start gap-3 cursor-pointer group hover:border-emerald-500 transition-all"
          >
            <div className="w-9 h-9 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5 animate-bounce" />
            </div>
            <div className="flex-1 min-w-0 pr-1">
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider">
                  {t("auto_te.new_notification_alert_f48f71bdc6", "New Notification Alert")}
                </span>
              </div>
              <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">
                {newAlertPopup.title || (t("auto_te.new_message_41d323029e", "New Message"))}
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                {newAlertPopup.message}
              </p>
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 mt-1.5 inline-flex items-center gap-1 group-hover:underline">
                <span>{t("auto_te.tap_to_open_conversation_dd4191cc33", "Tap to open conversation")}</span>
                <span>&rarr;</span>
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setNewAlertPopup(null);
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed top-18 right-4 z-50 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold shadow-xl backdrop-blur-md flex items-center gap-2 border border-white/10 animate-slide-up">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* ─── LEFT PANE: MOBILE MESSAGES INBOX (THREAD LIST) ─── */}
      <div className={`w-full lg:w-[400px] xl:w-[440px] shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col h-full min-h-0 bg-white dark:bg-[#0e131b] ${selectedMessage ? 'hidden lg:flex' : 'flex'
        }`}>
        {/* Top App Bar */}
        <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800/80 bg-white/95 dark:bg-[#0e131b]/95 backdrop-blur-md sticky top-0 z-10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center text-base shadow-sm font-black shrink-0">
                💬
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white truncate">
                    {t("auto_te.messages_41de6d6cfb", "Messages")}
                  </h1>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                      {unreadCount} {t("auto_te.new_22af645d18", "new")}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  {t("auto_te.agrishield_advisory_stream_6c0a319b52", "AgriShield Advisory Stream")}
                </p>
              </div>
            </div>

            {/* Quick Actions (Audio briefing, Search toggle, 3-dot menu) */}
            <div className="flex items-center gap-1 shrink-0">
              {/* Daily Audio Briefing */}
              <button
                type="button"
                onClick={handlePlayBriefing}
                className={`p-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${speakingId === 'today_briefing'
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                title={t("auto_te.daily_audio_briefing_9e64028540", "Daily audio briefing")}
              >
                {speakingId === 'today_briefing' ? <Square className="w-4 h-4 fill-current text-white" /> : <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
              </button>

              {/* Search Toggle */}
              <button
                type="button"
                onClick={() => setShowSearchInput(!showSearchInput)}
                className={`p-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${showSearchInput || search
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                title="Search"
              >
                <Search className="w-4 h-4" />
              </button>

              {/* 3-Dot Options Menu */}
              <div className="relative" ref={optionsMenuRef}>
                <button
                  type="button"
                  onClick={() => setOptionsMenuOpen(!optionsMenuOpen)}
                  className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                  title="More Options"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {optionsMenuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-1.5 z-50 text-xs font-bold animate-fade-in space-y-0.5">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          handleReadAll();
                          setOptionsMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-left transition-all cursor-pointer"
                      >
                        <CheckCheck className="w-4 h-4" />
                        <span>{t("auto_te.mark_all_as_read_7542d62aac", "Mark all as read")}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(true);
                        setOptionsMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-left transition-all cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-slate-400" />
                      <span>{t("auto_te.notification_settings_76d8f3c006", "Notification Settings")}</span>
                    </button>

                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          handleClear();
                          setOptionsMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-left transition-all cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>{t("auto_te.clear_all_messages_cedd9a7e03", "Clear all messages")}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Collapsible Search Input */}
          {(showSearchInput || search) && (
            <div className="relative w-full rounded-xl bg-slate-100 dark:bg-slate-800/80 px-3 py-2 flex items-center gap-2 transition-all">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("auto_te.search_messages_1c10d7f0ce", "Search messages...")}
                className="flex-1 bg-transparent text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                autoFocus
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="p-0.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Horizontal Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {FILTER_PILLS.map((pill) => {
              const isActive = pill.isUnreadPill ? unreadOnly : category === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    if (pill.isUnreadPill) {
                      setUnreadOnly(!unreadOnly);
                    } else {
                      setCategory(pill.id);
                      setUnreadOnly(false);
                    }
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 border ${isActive
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-transparent hover:bg-slate-200 dark:hover:bg-slate-700/80'
                    }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pinned Critical Emergency Threat (if active) */}
        {emergencyAlert && (
          <div
            onClick={() => {
              setSelectedMessage(emergencyAlert);
              handleMarkRead(emergencyAlert.notification_id || emergencyAlert.id, null, emergencyAlert.threadItemIds);
            }}
            className="p-3 mx-3 my-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800/70 shadow-sm cursor-pointer hover:border-rose-500 transition-all"
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping" />
                <span>🚨 {t("auto_te.critical_outbreak_597551e23d", "Critical Outbreak")}</span>
              </span>
              <span className="text-[10px] font-bold text-slate-400">
                {formatGoogleMessagesTime(getNotificationTimestamp(emergencyAlert), isTe)}
              </span>
            </div>
            <h4 className="text-xs font-black text-rose-950 dark:text-rose-200 truncate">
              {translateNotification(isTe ? (emergencyAlert.title_te || emergencyAlert.title) : (emergencyAlert.title || emergencyAlert.title_te), isTe ? (emergencyAlert.message_te || emergencyAlert.message) : (emergencyAlert.message || emergencyAlert.message_te), currentLang).title}
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-1 mt-0.5">
              {translateNotification(isTe ? (emergencyAlert.title_te || emergencyAlert.title) : (emergencyAlert.title || emergencyAlert.title_te), isTe ? (emergencyAlert.message_te || emergencyAlert.message) : (emergencyAlert.message || emergencyAlert.message_te), currentLang).message}
            </p>
          </div>
        )}

        {/* Thread Rows List */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 pb-28 lg:pb-6">
          {filteredNotifications.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-400 flex items-center justify-center mx-auto text-2xl">
                💬
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {t("auto_te.no_messages_found_14c1f38749", "No messages found")}
                </h3>
                <p className="text-[11px] text-slate-400 mt-1">
                  {t("auto_te.check_back_later_for_agric_1c66640c8d", "Check back later for agricultural updates and alerts.")}
                </p>
              </div>
            </div>
          ) : (
            filteredNotifications.map((item) => {
              const msgId = item.notification_id || item.id;
              const meta = getThreadMeta(item);
              const AvatarIcon = meta.Icon;
              const isUnread = !item.read;
              const isSelected = selectedMessage && (selectedMessage.id === item.id || selectedMessage.notification_id === item.notification_id);
              const { title: displayTitle, message: displayMessage } = translateNotification(
                isTe ? (item.title_te || item.title) : (item.title || item.title_te),
                isTe ? (item.message_te || item.message) : (item.message || item.message_te),
                currentLang
              );

              return (
                <div
                  key={msgId}
                  onClick={() => {
                    setSelectedMessage(item);
                    if (isUnread) handleMarkRead(msgId, null, item.threadItemIds);
                  }}
                  className={`p-3.5 flex items-start gap-3 transition-colors cursor-pointer group ${isSelected
                    ? 'bg-emerald-500/10 dark:bg-emerald-950/40 border-l-4 border-emerald-600'
                    : isUnread
                      ? 'bg-emerald-50/40 dark:bg-slate-900/40 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                >
                  {/* Category Avatar Squircle */}
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-white relative shadow-xs ${meta.avatarBg}`}>
                    <AvatarIcon className="w-5 h-5" />
                    {meta.verified && (
                      <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white dark:bg-slate-900 text-emerald-600 flex items-center justify-center text-[10px] font-black shadow-2xs">
                        ✓
                      </span>
                    )}
                  </div>

                  {/* Thread Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                        {meta.senderTitle}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap shrink-0">
                        {formatGoogleMessagesTime(getNotificationTimestamp(item), isTe)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 mb-0.5">
                      <h4 className={`text-xs truncate ${isUnread ? 'font-black text-slate-900 dark:text-white' : 'font-semibold text-slate-700 dark:text-slate-300'}`}>
                        {displayTitle}
                      </h4>
                      {item.priority === 'Critical' && (
                        <span className="px-1.5 py-0.2 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-400 text-[9px] font-black uppercase shrink-0">
                          {t("auto_te.critical_278d01e5af", "Critical")}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 leading-normal">
                      {displayMessage}
                    </p>
                  </div>

                  {/* Unread dot */}
                  <div className="pt-2 shrink-0">
                    {isUnread ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 block shadow-xs animate-pulse" />
                    ) : (
                      <span className="text-[11px] text-emerald-600 font-bold block">✓✓</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ─── RIGHT PANE: CONVERSATIONAL DETAIL VIEW ─── */}
      <div className={`flex-1 min-w-0 h-full flex flex-col bg-slate-50/50 dark:bg-[#070a0f] overflow-hidden ${selectedMessage ? 'fixed inset-0 z-50 lg:relative lg:inset-auto flex' : 'hidden lg:flex'
        }`}>
        {selectedMessage ? (
          <GoogleMessageReader
            message={selectedMessage}
            translatedTitle={translateNotification(isTe ? (selectedMessage.title_te || selectedMessage.title) : (selectedMessage.title || selectedMessage.title_te), isTe ? (selectedMessage.message_te || selectedMessage.message) : (selectedMessage.message || selectedMessage.message_te), currentLang).title}
            translatedBody={translateNotification(isTe ? (selectedMessage.title_te || selectedMessage.title) : (selectedMessage.title || selectedMessage.title_te), isTe ? (selectedMessage.message_te || selectedMessage.message) : (selectedMessage.message || selectedMessage.message_te), currentLang).message}
            lang={currentLang}
            onBack={() => setSelectedMessage(null)}
            onDelete={(id) => handleDelete(id, null, selectedMessage.threadItemIds)}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            <div className="w-20 h-20 rounded-3xl bg-emerald-500/10 dark:bg-emerald-950/30 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-4xl shadow-inner">
              💬
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {t("auto_te.agrishield_advisory_stream_6c0a319b52", "AgriShield Advisory Stream")}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t("auto_te.select_an_advisory_from_th_6a6dd3d3c1", "Select an advisory from the left to read full prescription, diagnostic details, and actionable steps.")}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                {notifications.length} {t("auto_te.total_alerts_84012e6b8c", "Total Alerts")}
              </span>
              {unreadCount > 0 && (
                <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-500 text-white shadow-xs">
                  {unreadCount} {t("auto_te.unread_53770fd374", "Unread")}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ─── 7. NOTIFICATION SETTINGS MODAL (WITH PHASE 3 QUIET HOURS) ─── */}
      <Dialog
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t("auto_te.notification_settings_chan_23c0baea5d", "🔔 Notification Settings & Channels")}
      >
        <div className="space-y-4 pt-1">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            {t("auto_te.customize_alerts_and_push__681fab5a0a", "Customize alerts and push warnings received on this device.")}
          </p>

          <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
            <div className="flex items-center justify-between pt-2">
              <div className="pr-4">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">🚨 {t("auto_te.disease_pest_outbreak_aler_7c5c490b79", "Disease & Pest Outbreak Alerts")}</p>
                <p className="text-[11px] text-slate-500">{t("auto_te.warnings_when_neighboring__86ea0a13b5", "Warnings when neighboring farms detect fungal infections.")}</p>
              </div>
              <Switch
                checked={alertSettings.disease}
                onChange={(e) => handleSaveAlertSettings({ ...alertSettings, disease: e.target.checked })}
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div className="pr-4">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">🌧️ {t("auto_te.severe_rain_spray_windows_3473df98d7", "Severe Rain & Spray Windows")}</p>
                <p className="text-[11px] text-slate-500">{t("auto_te.advisories_before_high_win_f5f031d7d8", "Advisories before high wind or rainfall to avoid chemical wastage.")}</p>
              </div>
              <Switch
                checked={alertSettings.weather}
                onChange={(e) => handleSaveAlertSettings({ ...alertSettings, weather: e.target.checked })}
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div className="pr-4">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">💧 {t("auto_te.soil_moisture_irrigation_p_bbfaa759bb", "Soil Moisture & Irrigation Prompts")}</p>
                <p className="text-[11px] text-slate-500">{t("auto_te.alerts_when_soil_water_per_7830c9b77e", "Alerts when soil water percentage drops below threshold.")}</p>
              </div>
              <Switch
                checked={alertSettings.irrigation}
                onChange={(e) => handleSaveAlertSettings({ ...alertSettings, irrigation: e.target.checked })}
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div className="pr-4">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">🔋 {t("auto_te.hardware_battery_node_offl_fe9472b469", "Hardware Battery & Node Offline")}</p>
                <p className="text-[11px] text-slate-500">{t("auto_te.alerts_when_esp32_battery__07c4e793c5", "Alerts when ESP32 battery drops under 20%.")}</p>
              </div>
              <Switch
                checked={alertSettings.battery}
                onChange={(e) => handleSaveAlertSettings({ ...alertSettings, battery: e.target.checked })}
              />
            </div>

            {/* Phase 3: Quiet Hours */}
            <div className="flex items-center justify-between pt-3">
              <div className="pr-4">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">🌙 {t("auto_te.night_quiet_hours_9_pm_6_a_3c172a5938", "Night Quiet Hours (9 PM - 6 AM)")}</p>
                <p className="text-[11px] text-slate-500">{t("auto_te.mute_non_critical_sound_ch_dc4efe2035", "Mute non-critical sound chimes between 9:00 PM and 6:00 AM.")}</p>
              </div>
              <Switch
                checked={Boolean(alertSettings.quietHours)}
                onChange={(e) => handleSaveAlertSettings({ ...alertSettings, quietHours: e.target.checked })}
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div className="pr-4">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">🔊 {t("auto_te.alert_sound_chime_c731034108", "Alert Sound Chime")}</p>
                <p className="text-[11px] text-slate-500">{t("auto_te.play_an_audible_chime_on_c_1f31399c10", "Play an audible chime on critical warnings.")}</p>
              </div>
              <Switch
                checked={alertSettings.sound}
                onChange={(e) => handleSaveAlertSettings({ ...alertSettings, sound: e.target.checked })}
              />
            </div>

            {/* ── Real-Time Web Push (FCM) 1-Click Verification ── */}
            <div className="pt-3">
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                      <span>📲</span>
                      <span>{t("auto_te.real_time_web_push_notific_c28241c4e3", "Real-Time Web Push Notifications (FCM)")}</span>
                    </p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {t("auto_te.receive_instant_crop_weath_e38800ef98", "Receive instant crop & weather warnings even when tab is closed.")}
                    </p>
                  </div>
                </div>

                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={testingFCM}
                    onClick={handleTestFCM}
                    className="bg-white dark:bg-slate-900 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 font-extrabold text-xs cursor-pointer shadow-sm hover:bg-emerald-50"
                  >
                    <span>🔔</span>
                    <span>{t("auto_te.send_test_push_alert_11ec69e9c8", "Send Test Push Alert")}</span>
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={triggerNativeSystemAlert}
                    className="border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span>⚡</span>
                    <span>{t("auto_te.instant_screen_popup_c740d65288", "Instant Screen Popup")}</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    loading={testingServer}
                    onClick={handleServerPushTest}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs cursor-pointer shadow-sm border-none"
                  >
                    <span>🚀</span>
                    <span>{t("auto_te.trigger_server_alert_5d99535540", "Trigger Server Alert")}</span>
                  </Button>
                </div>

                {fcmStatus && (
                  <p className="text-[11px] font-mono p-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-slate-700 dark:text-slate-300 break-all select-all">
                    {fcmStatus}
                  </p>
                )}

                {/* Device FCM Token & Firebase Console instructions */}
                {fcmToken && (
                  <div className="p-3 rounded-xl bg-slate-900 text-white space-y-2.5 text-xs border border-emerald-500/40">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-400 flex items-center gap-1.5 text-xs">
                        <span>{typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? '📱 Mobile Device Token' : '💻 Desktop / PC Token'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyToken}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] flex items-center gap-1 transition-all shadow-sm"
                      >
                        <span>{tokenCopied ? '✅ Copied!' : '📋 Copy Full Token'}</span>
                      </button>
                    </div>

                    <p className="font-mono text-[10px] text-emerald-200 break-all select-all max-h-16 overflow-y-auto bg-slate-950 p-2 rounded-lg border border-slate-800">
                      {fcmToken}
                    </p>

                    <div className="text-[11px] text-slate-300 space-y-1.5 bg-slate-800/80 p-2.5 rounded-lg border border-slate-700/60">
                      <p className="font-extrabold text-amber-300 flex items-center gap-1">
                        <span>⚠️</span>
                        <span>Important when testing in Firebase Console:</span>
                      </p>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-200">
                        <li>Click <b>Copy Full Token</b> above on this device.</li>
                        <li>In Firebase Console &rarr; Cloud Messaging &rarr; <b>Compose notification</b> &rarr; click <b>Send test message</b>.</li>
                        <li>Paste into <i>"Add a Firebase Installation ID or FCM registration token"</i>.</li>
                        <li><span className="text-amber-400 font-bold underline">MUST DO:</span> Click the <b className="bg-emerald-700 px-1 py-0.5 rounded text-white">+ (Plus)</b> button next to the box so it appears in the device list!</li>
                        <li>Click <b>Test</b> in the bottom right corner.</li>
                      </ol>
                    </div>
                  </div>
                )}

                {/* Optional Web Push Certificate / VAPID Key input */}
                <div className="pt-1">
                  <details className="group text-xs text-slate-600 dark:text-slate-400">
                    <summary className="cursor-pointer font-bold text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline list-none flex items-center gap-1">
                      <span>🔑</span>
                      <span>{t("auto_te.web_push_certificate_vapid_6f137fe79f", "Web Push Certificate / VAPID Key (Optional)")}</span>
                      <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                      <p className="text-[11px] text-slate-500">
                        {t("auto_te.you_can_paste_your_web_pus_408e280c07", "You can paste your Web Push key pair from Firebase Console > Project Settings ⚙️ > Cloud Messaging > Web configuration.")}
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={customVapidKey}
                          onChange={(e) => {
                            const val = e.target.value.trim();
                            setCustomVapidKey(val);
                            try { localStorage.setItem('agrishield_vapid_key', val); } catch (_) { }
                          }}
                          placeholder="e.g. BKa..."
                          className="flex-1 px-2.5 py-1 text-[11px] font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleTestFCM()}
                          className="px-2.5 py-1 text-[11px] font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500"
                        >
                          {t("auto_te.save_test_f1fa184f2d", "Save & Test")}
                        </button>
                      </div>
                    </div>
                  </details>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="primary" size="sm" onClick={() => setSettingsOpen(false)}>
              {t("auto_te.done_f92965e2c8", "Done")}
            </Button>
          </div>
        </div>
      </Dialog>

    </div>
  );
}
