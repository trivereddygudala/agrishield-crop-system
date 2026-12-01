import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  X,
  LayoutDashboard,
  Camera,
  History,
  Truck,
  Sprout,
  BarChart2,
  TrendingUp,
  Cpu,
  HardDrive,
  Bot,
  Bell,
  Settings,
  User,
  Globe,
  HelpCircle,
  ShieldCheck,
  Zap,
  ArrowRight,
  Flame,
  FileSpreadsheet,
  CornerDownLeft,
  FileText,
  Fuel,
  Droplets,
  CloudRain,
  Receipt
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import VoiceInputButton from './VoiceInputButton';
import UniversalExportModal from './UniversalExportModal';

export default function CommandPaletteModal({ isOpen, onClose }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showExportModal, setShowExportModal] = useState(false);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const userRole = (user?.role || '').toLowerCase();

  // Auto focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Master index of searchable screens, actions, and features
  const allCommands = useMemo(() => [
    // --- QUICK ACTIONS ---
    {
      id: 'action-scan',
      title: t('cmd.scan_leaf', 'Diagnose Crop Leaf Photo'),
      subtitle: t('cmd.scan_leaf_sub', 'Upload image or capture with camera for instant AI disease analysis'),
      category: t('cmd.cat_actions', 'Quick Actions'),
      icon: Camera,
      badge: 'Action',
      color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['scan', 'photo', 'camera', 'leaf', 'disease', 'blight', 'ai doctor', 'diagnose', 'ఆకు', 'ఫోటో'],
      perform: () => navigate('/upload'),
    },
    {
      id: 'action-book-equipment',
      title: t('cmd.book_equipment', 'Hire / Book Farm Equipment'),
      subtitle: t('cmd.book_equipment_sub', 'Rent tractors, combine harvesters, rotavators, and sprayers'),
      category: t('cmd.cat_actions', 'Quick Actions'),
      icon: Truck,
      badge: 'Action',
      color: 'text-blue-500 bg-blue-50 dark:bg-blue-950/40',
      keywords: ['book', 'equipment', 'tractor', 'harvester', 'rotavator', 'hire', 'rent', 'ట్రాక్టర్', 'కిరాయి'],
      perform: () => navigate('/equipment'),
    },
    ...(['equipment_provider', 'provider', 'admin'].includes(userRole) ? [{
      id: 'action-provider-hub',
      title: t('cmd.provider_hub', 'Equipment Provider Operations Hub'),
      subtitle: t('cmd.provider_hub_sub', 'Manage machinery fleet, bookings, diesel fuel, and driver expenses'),
      category: t('cmd.cat_actions', 'Quick Actions'),
      icon: Fuel,
      badge: 'Provider',
      color: 'text-amber-500 bg-amber-50 dark:bg-amber-950/40',
      keywords: ['provider', 'fleet', 'diesel', 'fuel', 'wage', 'net profit', 'orders', 'ఖర్చు', 'డీజిల్'],
      perform: () => navigate('/provider'),
    }] : []),
    {
      id: 'action-market-prices',
      title: t('cmd.market_prices', 'Live Mandi Market Commodity Prices'),
      subtitle: t('cmd.market_prices_sub', 'Check real-time APMC mandi rates across Guntur, Kurnool, Warangal'),
      category: t('cmd.cat_actions', 'Quick Actions'),
      icon: TrendingUp,
      badge: 'Market',
      color: 'text-purple-500 bg-purple-50 dark:bg-purple-950/40',
      keywords: ['mandi', 'market', 'price', 'rates', 'chilli', 'cotton', 'paddy', 'ధరలు', 'మార్కెట్'],
      perform: () => navigate('/market'),
    },
    {
      id: 'action-ai-assistant',
      title: t('cmd.ai_copilot', 'AgriShield AI Agronomist Chat'),
      subtitle: t('cmd.ai_copilot_sub', 'Ask multilingual farming questions, dosage rates, and fertilizer advice'),
      category: t('cmd.cat_actions', 'Quick Actions'),
      icon: Bot,
      badge: 'AI Chat',
      color: 'text-teal-500 bg-teal-50 dark:bg-teal-950/40',
      keywords: ['copilot', 'assistant', 'chat', 'bot', 'doctor', 'help', 'dosage', 'సలహా'],
      perform: () => navigate('/assistant'),
    },
    {
      id: 'action-export-hub',
      title: t('cmd.export_hub', 'Reporting & Export Hub (PDF / Excel)'),
      subtitle: t('cmd.export_hub_sub', 'Download official rental vouchers with QR codes, fleet ledgers & Khata CSVs'),
      category: t('cmd.cat_actions', 'Quick Actions'),
      icon: Receipt,
      badge: 'Export',
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['export', 'pdf', 'excel', 'csv', 'voucher', 'receipt', 'ledger', 'khata', 'రసీదు', 'ఖాతా'],
      perform: () => setShowExportModal(true),
    },

    // --- NAVIGATION ---
    {
      id: 'nav-dashboard',
      title: t('nav.dashboard', 'Farm Overview Dashboard'),
      subtitle: t('cmd.dashboard_sub', 'Real-time telemetry, weather summary, and farm health scorecard'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: LayoutDashboard,
      color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['home', 'dashboard', 'overview', 'scorecard', 'weather', 'హోమ్'],
      perform: () => navigate('/dashboard'),
    },
    {
      id: 'nav-history',
      title: t('nav.scan_history', 'Scan & Diagnosis History'),
      subtitle: t('cmd.history_sub', 'Review past field scans, prescriptions, and treatment outcomes'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: History,
      color: 'text-sky-500 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['history', 'scans', 'logs', 'prescriptions', 'records', 'గత రికార్డులు'],
      perform: () => navigate('/history'),
    },
    {
      id: 'nav-farm',
      title: t('nav.farm', 'Farm Parcels & Geo-Boundaries'),
      subtitle: t('cmd.farm_sub', 'Manage field polygons, crop varieties, acreage, and sowing dates'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: Sprout,
      color: 'text-green-500 bg-green-50 dark:bg-green-950/40',
      keywords: ['farm', 'fields', 'parcels', 'acre', 'polygon', 'satellite', 'పొలం'],
      perform: () => navigate('/farm'),
    },
    {
      id: 'nav-analytics',
      title: t('nav.analytics', 'Sensor Analytics & IoT Telemetry'),
      subtitle: t('cmd.analytics_sub', 'Soil moisture, temperature, humidity charts, and risk advisories'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: BarChart2,
      color: 'text-indigo-500 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: ['analytics', 'charts', 'telemetry', 'moisture', 'sensors', 'విశ్లేషణ'],
      perform: () => navigate('/analytics'),
    },
    {
      id: 'nav-crop-advisory',
      title: t('nav.crop_advisory', 'Crop Calendar & Spray Schedule'),
      subtitle: t('cmd.crop_advisory_sub', 'Weekly nutrient application, irrigation routines, and pest warnings'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: CloudRain,
      color: 'text-cyan-500 bg-cyan-50 dark:bg-cyan-950/40',
      keywords: ['advisory', 'calendar', 'spray', 'routine', 'irrigation', 'రొటీన్'],
      perform: () => navigate('/crop-advisory'),
    },
    {
      id: 'nav-devices',
      title: t('nav.devices', 'IoT Edge Nodes & ESP32 Devices'),
      subtitle: t('cmd.devices_sub', 'Bluetooth pairing, WiFi status, battery telemetry, and firmware OTA'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: Cpu,
      color: 'text-amber-500 bg-amber-50 dark:bg-amber-950/40',
      keywords: ['iot', 'devices', 'esp32', 'nodes', 'bluetooth', 'firmware', 'పరికరాలు'],
      perform: () => navigate('/devices'),
    },
    {
      id: 'nav-sdcard',
      title: t('nav.sd_card', 'MicroSD Offline Dumps & Storage'),
      subtitle: t('cmd.sdcard_sub', 'Export sensor CSV logs from physical field hardware cards'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: HardDrive,
      color: 'text-slate-500 bg-slate-50 dark:bg-slate-950/40',
      keywords: ['sdcard', 'storage', 'micro sd', 'dump', 'csv', 'offline logs'],
      perform: () => navigate('/sdcard'),
    },
    {
      id: 'nav-notifications',
      title: t('nav.notifications', 'Notification Alert Center'),
      subtitle: t('cmd.notifications_sub', 'Equipment booking status, fungal alerts, and weather advisories'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: Bell,
      color: 'text-rose-500 bg-rose-50 dark:bg-rose-950/40',
      keywords: ['notifications', 'alerts', 'warnings', 'messages', 'నోటిఫికేషన్లు'],
      perform: () => navigate('/notifications'),
    },
    {
      id: 'nav-languages',
      title: t('nav.languages', 'Vernacular Language Settings'),
      subtitle: t('cmd.languages_sub', 'Switch between 8 Indian regional languages with speech narration'),
      category: t('cmd.cat_nav', 'Settings'),
      icon: Globe,
      color: 'text-blue-500 bg-blue-50 dark:bg-blue-950/40',
      keywords: ['language', 'telugu', 'tamil', 'hindi', 'kannada', 'marathi', 'odia', 'భాష'],
      perform: () => navigate('/languages'),
    },
    {
      id: 'nav-settings',
      title: t('nav.settings', 'Preferences & Biometrics'),
      subtitle: t('cmd.settings_sub', 'Biometric fingerprint login, dark theme, and offline storage'),
      category: t('cmd.cat_nav', 'Settings'),
      icon: Settings,
      color: 'text-slate-500 bg-slate-50 dark:bg-slate-950/40',
      keywords: ['settings', 'preferences', 'biometrics', 'fingerprint', 'theme', 'సెట్టింగులు'],
      perform: () => navigate('/settings'),
    },
    {
      id: 'nav-profile',
      title: t('nav.profile', 'Farmer & Provider Profile'),
      subtitle: t('cmd.profile_sub', 'Contact info, village location, KCC verification, and machine listings'),
      category: t('cmd.cat_nav', 'Settings'),
      icon: User,
      color: 'text-slate-500 bg-slate-50 dark:bg-slate-950/40',
      keywords: ['profile', 'account', 'user', 'kcc', 'aadhaar', 'ప్రొఫైల్'],
      perform: () => navigate('/profile'),
    },
    {
      id: 'nav-reports',
      title: t('nav.reports', 'Diagnostic Reports & Records'),
      subtitle: t('cmd.reports_sub', 'View and download crop diagnosis reports and farm summaries'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: FileText,
      color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['reports', 'pdf', 'summary', 'downloads', 'రిపోర్టులు'],
      perform: () => navigate('/reports'),
    },
    {
      id: 'nav-field-calculator',
      title: t('nav.field_calculator', 'GPS Field Area Calculator'),
      subtitle: t('cmd.field_calc_sub', 'Measure exact farm acreage and boundaries on satellite map'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: Flame,
      color: 'text-lime-600 bg-lime-50 dark:bg-lime-950/40',
      keywords: ['area', 'calculator', 'acres', 'gps', 'land', 'measure', 'విస్తీర్ణం'],
      perform: () => navigate('/field-calculator'),
    },
    {
      id: 'nav-node-control',
      title: t('nav.node_control', 'IoT Node Control & Actuators'),
      subtitle: t('cmd.node_ctrl_sub', 'Control field irrigation pumps, relays, and sampling intervals'),
      category: t('cmd.cat_nav', 'Navigation'),
      icon: Zap,
      color: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/40',
      keywords: ['node', 'control', 'pump', 'relay', 'actuator', 'irrigation'],
      perform: () => navigate('/node-control'),
    },
    {
      id: 'nav-support',
      title: t('nav.support', 'Help & Agronomist Support'),
      subtitle: t('cmd.support_sub', 'FAQs, troubleshooting guides, and farmer helpdesk'),
      category: t('cmd.cat_nav', 'Settings'),
      icon: HelpCircle,
      color: 'text-sky-500 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['help', 'support', 'faq', 'contact', 'సహాయం'],
      perform: () => navigate('/support'),
    },
    // Admin only
    ...(user?.role?.toLowerCase() === 'admin' ? [
      {
        id: 'nav-admin',
        title: t('nav.admin_panel', 'Admin Control Console'),
        subtitle: t('cmd.admin_sub', 'System telemetry, user management, and security audit logs'),
        category: 'Administration',
        icon: ShieldCheck,
        badge: 'Admin',
        color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
        keywords: ['admin', 'users', 'audit', 'telemetry', 'system', 'console'],
        perform: () => navigate('/admin'),
      }
    ] : []),
  ], [t, navigate, user]);

  // Filter commands based on user search query
  const filteredCommands = useMemo(() => {
    if (!query.trim()) return allCommands;
    const q = query.toLowerCase().trim();
    return allCommands.filter((cmd) => {
      const matchTitle = cmd.title.toLowerCase().includes(q);
      const matchSub = cmd.subtitle?.toLowerCase().includes(q);
      const matchCat = cmd.category?.toLowerCase().includes(q);
      const matchKeywords = cmd.keywords?.some((kw) => kw.toLowerCase().includes(q));
      return matchTitle || matchSub || matchCat || matchKeywords;
    });
  }, [allCommands, query]);

  // Handle keyboard arrow navigation & enter selection
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const activeBtn = listRef.current?.querySelector(`[data-cmd-index="${selectedIndex}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredCommands.length > 0) {
        setSelectedIndex((prev) => (prev < filteredCommands.length - 1 ? prev + 1 : 0));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredCommands.length > 0) {
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredCommands.length - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        filteredCommands[selectedIndex].perform();
        onClose();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-3 sm:px-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
        />

        {/* Omnibox Modal Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -10 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-10 flex flex-col max-h-[82vh]"
        >
          {/* Header Search Input */}
          <div className="flex items-center px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 gap-3">
            <Search className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('cmd.placeholder', 'Type a page, crop, tractor, mandi, or feature (e.g. "Tractor", "Tomato")...')}
              className="flex-1 bg-transparent border-0 outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-sm sm:text-base font-medium"
            />
            {/* Vernacular Voice-First Input (Speech-to-Text) */}
            <VoiceInputButton
              onTranscript={(spoken) => setQuery(spoken)}
              size="sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
              ESC
            </kbd>
          </div>

          {/* Results List */}
          <div ref={listRef} className="overflow-y-auto p-2 divide-y divide-slate-100 dark:divide-slate-800/40">
            {filteredCommands.length === 0 ? (
              <div className="py-12 text-center text-slate-400 dark:text-slate-500">
                <Search className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-semibold">{t('cmd.no_results', 'No matches found for')} "{query}"</p>
                <p className="text-xs text-slate-400 mt-1">{t('cmd.no_results_sub', 'Try searching "Scan", "Tractor", "Prices", or "Weather"')}</p>
              </div>
            ) : (
              filteredCommands.map((cmd, idx) => {
                const Icon = cmd.icon || ArrowRight;
                const isSelected = idx === selectedIndex;
                return (
                  <button
                    key={cmd.id}
                    data-cmd-index={idx}
                    type="button"
                    onClick={() => {
                      cmd.perform();
                      onClose();
                    }}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl sm:rounded-2xl text-left transition-all ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 shadow-xs'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`p-2 rounded-xl shrink-0 ${cmd.color || 'bg-slate-100 dark:bg-slate-800 text-slate-600'}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={`text-sm font-bold truncate ${isSelected ? 'text-emerald-900 dark:text-emerald-200' : 'text-slate-900 dark:text-slate-100'}`}>
                            {cmd.title}
                          </p>
                          {cmd.badge && (
                            <span className="px-1.5 py-0.5 text-[10px] font-black rounded-md uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {cmd.badge}
                            </span>
                          )}
                        </div>
                        {cmd.subtitle && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {cmd.subtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      <span className="text-[10px] text-slate-400 font-semibold hidden md:inline">
                        {cmd.category}
                      </span>
                      {isSelected && (
                        <CornerDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Shortcuts Help */}
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">↑↓</kbd> {t('cmd.navigate', 'Navigate')}
              </span>
              <span className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">↵</kbd> {t('cmd.select', 'Select')}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <span>AgriShield Omnibox</span>
            </div>
          </div>
        </motion.div>
      </div>
        )}
      </AnimatePresence>

      {/* Universal Export Modal (PDF / CSV / WhatsApp) — kept mounted outside isOpen guard */}
      <UniversalExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
      />
    </>
  );
}
