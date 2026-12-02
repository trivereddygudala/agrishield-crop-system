import {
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
  FileText,
  Fuel,
  CloudRain,
  Receipt,
  Calendar,
  Activity,
  Users,
  Radio,
  UploadCloud,
  Headphones,
  Cloud,
  MapPin,
  Landmark,
  MessageSquare,
  FlaskConical,
  Scale,
  Compass
} from 'lucide-react';

/**
 * Determine the active portal role strictly matching AppLayout Sidebar & BottomNav
 */
export function resolvePortalRole(user) {
  const rawRole = (user?.role || '').toLowerCase().trim();
  if (rawRole === 'admin') return 'admin';
  if (rawRole === 'equipment_provider' || rawRole === 'provider') return 'provider';
  if (rawRole === 'tester') return 'tester';
  return 'farmer';
}

/**
 * Portal-specific metadata for the Omnibox header badge, placeholder, empty suggestions, and export default
 */
export function getPortalSearchMeta(portalRole, t) {
  const metaMap = {
    farmer: {
      role: 'farmer',
      badgeLabel: t('cmd.portal_farmer', 'Farmer Portal'),
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/70',
      navLabel: t('cmd.nav_search_farmer', 'Search Farm...'),
      placeholder: t('cmd.placeholder_farmer', 'Search crop scans, tractors to hire, mandi prices, farm khata...'),
      emptyHint: t('cmd.empty_farmer', 'Try searching "Scan", "Tractor", "Mandi", "Khata", or "Weather"'),
      exportDefaultType: 'khata',
      showExportHub: true,
    },
    provider: {
      role: 'provider',
      badgeLabel: t('cmd.portal_provider', 'Provider Hub'),
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/70',
      navLabel: t('cmd.nav_search_provider', 'Search Fleet...'),
      placeholder: t('cmd.placeholder_provider', 'Search fleet machines, rental orders, diesel logs, earnings, calendar...'),
      emptyHint: t('cmd.empty_provider', 'Try searching "Fleet", "Orders", "Earnings", "Calendar", or "Copilot"'),
      exportDefaultType: 'fleet',
      showExportHub: true,
    },
    admin: {
      role: 'admin',
      badgeLabel: t('cmd.portal_admin', 'Admin Console'),
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/70',
      navLabel: t('cmd.nav_search_admin', 'Search Admin...'),
      placeholder: t('cmd.placeholder_admin', 'Search users, scan audits, broadcasts, OTA firmware, audit logs...'),
      emptyHint: t('cmd.empty_admin', 'Try searching "Users", "Broadcast", "Firmware", "Logs", or "Storage"'),
      exportDefaultType: 'fleet',
      showExportHub: false,
    },
    tester: {
      role: 'tester',
      badgeLabel: t('cmd.portal_tester', 'QA Tester'),
      badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800/70',
      navLabel: t('cmd.nav_search_tester', 'Search QA...'),
      placeholder: t('cmd.placeholder_tester', 'Search AI scan center, telemetry logs, history, IoT nodes...'),
      emptyHint: t('cmd.empty_tester', 'Try searching "Scan", "Telemetry", "History", "Reports", or "Devices"'),
      exportDefaultType: 'khata',
      showExportHub: false,
    },
  };
  return metaMap[portalRole] || metaMap.farmer;
}

function readCachedArray(key) {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function getFarmerCommands({ hardwareMode, farms = [], t, navigate, openExportModal }) {
  const catActions = t('cmd.cat_actions', 'Quick Actions');
  const catNav = t('cmd.cat_nav', 'Farm Navigation');
  const catHardware = t('cmd.cat_hardware', 'IoT Sensors');
  const catAccount = t('cmd.cat_account', 'Account & Support');
  const catRecords = t('cmd.cat_my_farms', 'My Farms & Rentals');

  const base = [
    // Quick Actions
    {
      id: 'farmer-scan',
      title: t('cmd.scan_leaf', 'Diagnose Crop Leaf Photo'),
      subtitle: t('cmd.scan_leaf_sub', 'Upload image or capture with camera for instant AI disease analysis'),
      category: catActions,
      icon: Camera,
      badge: 'Scan',
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['scan', 'photo', 'camera', 'leaf', 'disease', 'blight', 'ai doctor', 'diagnose', 'ఆకు', 'ఫోటో'],
      perform: () => navigate('/upload'),
    },
    {
      id: 'farmer-book-equipment',
      title: t('cmd.book_equipment', 'Hire / Book Farm Equipment'),
      subtitle: t('cmd.book_equipment_sub', 'Rent tractors, combine harvesters, rotavators, and sprayers nearby'),
      category: catActions,
      icon: Truck,
      badge: 'Rent',
      color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      keywords: ['book', 'equipment', 'tractor', 'harvester', 'rotavator', 'hire', 'rent', 'ట్రాక్టర్', 'కిరాయి'],
      perform: () => navigate('/equipment-booking'),
    },
    {
      id: 'farmer-market-prices',
      title: t('cmd.market_prices', 'Live Mandi Market Commodity Prices'),
      subtitle: t('cmd.market_prices_sub', 'Check real-time APMC mandi rates across Guntur, Kurnool, Warangal'),
      category: catActions,
      icon: TrendingUp,
      badge: 'Mandi',
      color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
      keywords: ['mandi', 'market', 'price', 'rates', 'chilli', 'cotton', 'paddy', 'ధరలు', 'మార్కెట్'],
      perform: () => navigate('/market'),
    },
    {
      id: 'farmer-ai-assistant',
      title: t('cmd.ai_copilot', 'AgriShield AI Agronomist Chat'),
      subtitle: t('cmd.ai_copilot_sub', 'Ask multilingual farming questions, dosage rates, and fertilizer advice'),
      category: catActions,
      icon: Bot,
      badge: 'AI Chat',
      color: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
      keywords: ['copilot', 'assistant', 'chat', 'bot', 'doctor', 'help', 'dosage', 'సలహా'],
      perform: () => navigate('/assistant'),
    },
    {
      id: 'farmer-export-hub',
      title: t('cmd.farmer_export_hub', 'Farm Khata & Rental Voucher Export (PDF / CSV)'),
      subtitle: t('cmd.farmer_export_sub', 'Download KCC bank-ready Khata sheets and equipment rental receipts'),
      category: catActions,
      icon: Receipt,
      badge: 'Export',
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['export', 'pdf', 'excel', 'csv', 'voucher', 'receipt', 'khata', 'kcc', 'loan', 'రసీదు', 'ఖాతా'],
      perform: () => openExportModal('khata'),
    },

    // Navigation & Sub-tabs
    {
      id: 'farmer-dashboard',
      title: t('nav.dashboard', 'Farm Overview Dashboard'),
      subtitle: t('cmd.dashboard_sub', 'Real-time weather summary, alerts, and farm health scorecard'),
      category: catNav,
      icon: LayoutDashboard,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['home', 'dashboard', 'overview', 'scorecard', 'weather', 'హోమ్'],
      perform: () => navigate('/dashboard'),
    },
    {
      id: 'farmer-farm',
      title: t('nav.farm', 'My Farm Parcels & Geo-Boundaries'),
      subtitle: t('cmd.farm_sub', 'Manage field polygons, crop varieties, acreage, and sowing dates'),
      category: catNav,
      icon: Sprout,
      color: 'text-green-600 bg-green-50 dark:bg-green-950/40',
      keywords: ['farm', 'fields', 'parcels', 'acre', 'polygon', 'పొలం'],
      perform: () => navigate('/farm'),
    },
    {
      id: 'farmer-khata',
      title: t('cmd.farm_khata', 'Farm Khata & Expense Ledger'),
      subtitle: t('cmd.farm_khata_sub', 'Track seeds, fertilizer bills, labor wages, and harvest profits'),
      category: catNav,
      icon: Scale,
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: ['khata', 'expense', 'fertilizer', 'bill', 'profit', 'ledger', 'ఖాతా', 'ఖర్చులు'],
      perform: () => navigate('/farm?tab=farm-khata'),
    },
    {
      id: 'farmer-soil-npk',
      title: t('cmd.soil_npk', 'Soil NPK & Fertilizer Calculator'),
      subtitle: t('cmd.soil_npk_sub', 'Calculate nitrogen, phosphorus, potash dosages by soil test'),
      category: catNav,
      icon: FlaskConical,
      color: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/40',
      keywords: ['soil', 'npk', 'fertilizer', 'urea', 'dap', 'potash', 'మట్టి'],
      perform: () => navigate('/farm?tab=soil-npk'),
    },
    {
      id: 'farmer-schemes',
      title: t('cmd.govt_schemes', 'Government Schemes & Subsidies (PM-KISAN / PMFBY)'),
      subtitle: t('cmd.govt_schemes_sub', 'Check eligibility for state and central agricultural subsidies'),
      category: catNav,
      icon: Landmark,
      color: 'text-orange-600 bg-orange-50 dark:bg-orange-950/40',
      keywords: ['government', 'scheme', 'subsidy', 'pm kisan', 'pmfby', 'insurance', 'loan', 'పథకాలు'],
      perform: () => navigate('/farm?tab=government-schemes'),
    },
    {
      id: 'farmer-whatsapp-diag',
      title: t('cmd.whatsapp_diag', 'WhatsApp Crop Diagnosis Bridge'),
      subtitle: t('cmd.whatsapp_diag_sub', 'Share or analyze leaf scan prescriptions via WhatsApp'),
      category: catNav,
      icon: MessageSquare,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['whatsapp', 'share', 'diagnosis', 'prescription'],
      perform: () => navigate('/farm?tab=whatsapp-diagnosis'),
    },
    {
      id: 'farmer-field-calc',
      title: t('nav.field_calculator', 'GPS Field Area Calculator'),
      subtitle: t('cmd.field_calc_sub', 'Measure exact farm acreage and boundaries on satellite map'),
      category: catNav,
      icon: Compass,
      color: 'text-lime-600 bg-lime-50 dark:bg-lime-950/40',
      keywords: ['area', 'calculator', 'acres', 'gps', 'land', 'measure', 'విస్తీర్ణం'],
      perform: () => navigate('/field-calculator'),
    },
    {
      id: 'farmer-advisory',
      title: t('nav.crop_advisory', 'Crop Calendar & Spray Schedule'),
      subtitle: t('cmd.crop_advisory_sub', 'Weekly nutrient application, irrigation routines, and pest warnings'),
      category: catNav,
      icon: CloudRain,
      color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['advisory', 'calendar', 'spray', 'routine', 'irrigation', 'రొటీన్'],
      perform: () => navigate('/crop-advisory'),
    },
    {
      id: 'farmer-history',
      title: t('nav.scan_history', 'Scan & Diagnosis History'),
      subtitle: t('cmd.history_sub', 'Review past field scans, prescriptions, and treatment outcomes'),
      category: catNav,
      icon: History,
      color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['history', 'scans', 'logs', 'prescriptions', 'records', 'గత రికార్డులు'],
      perform: () => navigate('/history'),
    },
    {
      id: 'farmer-reports',
      title: t('nav.reports', 'Diagnostic Reports & Records'),
      subtitle: t('cmd.reports_sub', 'View and download crop diagnosis reports and farm summaries'),
      category: catNav,
      icon: FileText,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['reports', 'pdf', 'summary', 'downloads', 'రిపోర్టులు'],
      perform: () => navigate('/reports'),
    },
    {
      id: 'farmer-analytics',
      title: t('nav.telemetry', 'Farm & Sensor Analytics'),
      subtitle: t('cmd.analytics_sub', 'Moisture trends, weather risk advisories, and field telemetry charts'),
      category: catNav,
      icon: BarChart2,
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: ['analytics', 'charts', 'telemetry', 'moisture', 'sensors', 'విశ్లేషణ'],
      perform: () => navigate('/analytics'),
    },

    // Conditional Hardware Section
    ...(hardwareMode ? [
      {
        id: 'farmer-devices',
        title: t('nav.devices', 'IoT Edge Nodes & ESP32 Devices'),
        subtitle: t('cmd.devices_sub', 'Bluetooth pairing, WiFi status, and battery telemetry'),
        category: catHardware,
        icon: Cpu,
        color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
        keywords: ['iot', 'devices', 'esp32', 'nodes', 'bluetooth', 'sensors', 'పరికరాలు'],
        perform: () => navigate('/devices'),
      },
      {
        id: 'farmer-node-control',
        title: t('nav.node_control', 'IoT Node Control & Pump Relays'),
        subtitle: t('cmd.node_ctrl_sub', 'Control field irrigation pumps, relays, and sampling intervals'),
        category: catHardware,
        icon: Zap,
        color: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/40',
        keywords: ['node', 'control', 'pump', 'relay', 'actuator', 'irrigation'],
        perform: () => navigate('/node-control'),
      },
      {
        id: 'farmer-sdcard',
        title: t('nav.sd_card', 'MicroSD Offline Dumps & Storage'),
        subtitle: t('cmd.sdcard_sub', 'Export sensor CSV logs from physical field hardware cards'),
        category: catHardware,
        icon: HardDrive,
        color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
        keywords: ['sdcard', 'storage', 'micro sd', 'dump', 'csv'],
        perform: () => navigate('/sdcard'),
      },
    ] : []),

    // Account & Support
    {
      id: 'farmer-notifications',
      title: t('nav.notifications', 'Notification Alert Center'),
      subtitle: t('cmd.notifications_sub', 'Equipment booking updates, fungal alerts, and weather advisories'),
      category: catAccount,
      icon: Bell,
      color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      keywords: ['notifications', 'alerts', 'warnings', 'messages', 'నోటిఫికేషన్లు'],
      perform: () => navigate('/notifications'),
    },
    {
      id: 'farmer-languages',
      title: t('nav.languages', 'Vernacular Language Settings'),
      subtitle: t('cmd.languages_sub', 'Switch between 8 Indian regional languages with speech narration'),
      category: catAccount,
      icon: Globe,
      color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      keywords: ['language', 'telugu', 'tamil', 'hindi', 'kannada', 'marathi', 'odia', 'భాష'],
      perform: () => navigate('/languages'),
    },
    {
      id: 'farmer-profile',
      title: t('nav.profile', 'My Farmer Profile'),
      subtitle: t('cmd.farmer_profile_sub', 'Contact info, village location, KCC status, and farm preferences'),
      category: catAccount,
      icon: User,
      color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
      keywords: ['profile', 'account', 'user', 'kcc', 'ప్రొఫైల్'],
      perform: () => navigate('/profile'),
    },
    {
      id: 'farmer-settings',
      title: t('nav.settings', 'Preferences & 1-Tap Passkeys'),
      subtitle: t('cmd.settings_sub', 'Biometric fingerprint login, dark theme, and offline storage'),
      category: catAccount,
      icon: Settings,
      color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
      keywords: ['settings', 'preferences', 'biometrics', 'passkey', 'fingerprint', 'theme', 'సెట్టింగులు'],
      perform: () => navigate('/settings'),
    },
    {
      id: 'farmer-support',
      title: t('nav.support', 'Help & Agronomist Support'),
      subtitle: t('cmd.support_sub', 'FAQs, troubleshooting guides, and farmer helpdesk'),
      category: catAccount,
      icon: HelpCircle,
      color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['help', 'support', 'faq', 'contact', 'సహాయం'],
      perform: () => navigate('/support'),
    },
  ];

  // Dynamic Farmer Records: Active Farm Sectors
  const dynamicFarms = (Array.isArray(farms) ? farms : []).slice(0, 6).map((farm, i) => ({
    id: `farmer-dyn-farm-${farm.id || farm._id || i}`,
    title: farm.farm_name || `Farm Sector ${i + 1}`,
    subtitle: `${farm.crop_type || 'Mixed Crop'} • ${farm.location || 'My Farm Parcel'}`,
    category: catRecords,
    icon: Sprout,
    badge: 'Farm',
    color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
    keywords: [farm.farm_name || '', farm.crop_type || '', farm.location || '', 'farm', 'sector'],
    perform: () => navigate('/farm'),
  }));

  return [...base, ...dynamicFarms];
}

function getProviderCommands({ t, navigate, openExportModal }) {
  const catHub = t('cmd.cat_provider_hub', 'Fleet & Dispatch Workstations');
  const catAccount = t('cmd.cat_account', 'Provider Account & Tools');
  const catLiveFleet = t('cmd.cat_live_fleet', 'My Fleet & Live Orders');

  const base = [
    {
      id: 'prov-overview',
      title: t('nav.provider_overview', 'Equipment Provider Hub Overview'),
      subtitle: t('cmd.prov_overview_sub', 'Live fleet summary, pending requests, pocket profit, and dispatch KPIs'),
      category: catHub,
      icon: LayoutDashboard,
      badge: 'Hub',
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['overview', 'hub', 'home', 'dashboard', 'kpi', 'profit'],
      perform: () => navigate('/provider/dashboard'),
    },
    {
      id: 'prov-fleet',
      title: t('nav.provider_hub', 'Machinery Fleet Inventory'),
      subtitle: t('cmd.prov_fleet_sub', 'Add tractors, harvesters, drones, manage hourly/acre rates & availability'),
      category: catHub,
      icon: Truck,
      badge: 'Fleet',
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: ['fleet', 'machines', 'tractor', 'harvester', 'rotavator', 'drone', 'add', 'inventory', 'ట్రాక్టర్'],
      perform: () => navigate('/provider/dashboard?tab=fleet'),
    },
    {
      id: 'prov-orders',
      title: t('nav.provider_orders', 'Farmer Rental Orders & Dispatch Queue'),
      subtitle: t('cmd.prov_orders_sub', 'Accept/decline bookings, assign operators, track work completion & UPI payment'),
      category: catHub,
      icon: Calendar,
      badge: 'Orders',
      color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
      keywords: ['orders', 'bookings', 'requests', 'dispatch', 'accept', 'complete', 'payment', 'ఆర్డర్లు'],
      perform: () => navigate('/provider/dashboard?tab=orders'),
    },
    {
      id: 'prov-calendar',
      title: t('cmd.prov_calendar', 'Seasonal Booking Calendar & Blockouts'),
      subtitle: t('cmd.prov_calendar_sub', 'Inspect upcoming scheduled jobs and block maintenance days'),
      category: catHub,
      icon: Calendar,
      badge: 'Schedule',
      color: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/40',
      keywords: ['calendar', 'schedule', 'dates', 'maintenance', 'blockout', 'క్యాలెండర్'],
      perform: () => navigate('/provider/dashboard?tab=calendar'),
    },
    {
      id: 'prov-earnings',
      title: t('nav.provider_earnings', 'Earnings, Diesel & Net Pocket Profit Ledger'),
      subtitle: t('cmd.prov_earnings_sub', 'Log diesel liters, driver wages, and calculate real net pocket profit'),
      category: catHub,
      icon: Fuel,
      badge: 'Ledger',
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['earnings', 'profit', 'net profit', 'diesel', 'fuel', 'driver', 'wage', 'expense', 'డీజిల్', 'ఆదాయం'],
      perform: () => navigate('/provider/dashboard?tab=earnings'),
    },
    {
      id: 'prov-copilot',
      title: t('nav.provider_copilot', 'AI Machinery Operations Copilot'),
      subtitle: t('cmd.prov_copilot_sub', 'AI assistance for rental pricing, fuel efficiency, and maintenance advice'),
      category: catHub,
      icon: Bot,
      badge: 'AI Copilot',
      color: 'text-purple-600 bg-purple-50 dark:bg-purple-950/40',
      keywords: ['copilot', 'ai', 'assistant', 'pricing', 'maintenance', 'help'],
      perform: () => navigate('/provider/dashboard?tab=copilot'),
    },
    {
      id: 'prov-export-hub',
      title: t('cmd.prov_export_hub', 'Fleet Ledger & Rental Voucher Export (PDF / Excel)'),
      subtitle: t('cmd.prov_export_sub', 'Download official rental tax receipts and monthly Excel fleet profit sheets'),
      category: catAccount,
      icon: Receipt,
      badge: 'Export',
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['export', 'pdf', 'excel', 'csv', 'voucher', 'receipt', 'ledger', 'tax', 'రసీదు'],
      perform: () => openExportModal('fleet'),
    },
    {
      id: 'prov-field-calc',
      title: t('nav.field_calculator', 'GPS Field Area Calculator'),
      subtitle: t('cmd.prov_calc_sub', 'Verify farmer acreage on satellite map for accurate per-acre billing'),
      category: catAccount,
      icon: Compass,
      color: 'text-lime-600 bg-lime-50 dark:bg-lime-950/40',
      keywords: ['area', 'calculator', 'acres', 'billing', 'gps', 'measure'],
      perform: () => navigate('/field-calculator'),
    },
    {
      id: 'prov-notifications',
      title: t('nav.notifications', 'Provider Alerts & Booking Inbox'),
      subtitle: t('cmd.prov_notif_sub', 'New booking alerts, cancellation updates, and system messages'),
      category: catAccount,
      icon: Bell,
      color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      keywords: ['notifications', 'alerts', 'inbox', 'booking alerts'],
      perform: () => navigate('/notifications'),
    },
    {
      id: 'prov-profile',
      title: t('more.provider_profile', 'Equipment Provider Profile & UPI'),
      subtitle: t('cmd.prov_profile_sub', 'Hub name, dispatch radius, operator count & payment UPI ID'),
      category: catAccount,
      icon: User,
      color: 'text-violet-600 bg-violet-50 dark:bg-violet-950/40',
      keywords: ['profile', 'upi', 'radius', 'hub', 'operators', 'account'],
      perform: () => navigate('/profile'),
    },
    {
      id: 'prov-settings',
      title: t('nav.settings', 'Hub Settings & 1-Tap Passkeys'),
      subtitle: t('cmd.settings_sub', 'Biometric fingerprint login, theme, and hub preferences'),
      category: catAccount,
      icon: Settings,
      color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
      keywords: ['settings', 'passkey', 'biometrics', 'fingerprint', 'theme'],
      perform: () => navigate('/settings'),
    },
    {
      id: 'prov-languages',
      title: t('nav.languages', 'Vernacular Language Settings'),
      subtitle: t('cmd.languages_sub', 'Switch between 8 Indian regional languages'),
      category: catAccount,
      icon: Globe,
      color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      keywords: ['language', 'telugu', 'hindi', 'tamil', 'kannada', 'భాష'],
      perform: () => navigate('/languages'),
    },
    {
      id: 'prov-support',
      title: t('more.provider_helpdesk', 'Provider Support & Helpdesk'),
      subtitle: t('cmd.prov_support_sub', '24x7 machinery dispatch assistance & payment dispute resolution'),
      category: catAccount,
      icon: HelpCircle,
      color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['support', 'help', 'helpdesk', 'dispute', 'contact'],
      perform: () => navigate('/support'),
    },
  ];

  // Dynamic Fleet Machinery from localStorage cache
  const fleetMachines = [
    ...readCachedArray('agrishield_provider_fleet_inventory'),
    ...readCachedArray('agrishield_custom_equipment_listings'),
  ];
  const seenMachineNames = new Set();
  const dynamicMachines = [];
  for (const m of fleetMachines) {
    const title = m?.title || m?.name || m?.model;
    if (!title || seenMachineNames.has(title)) continue;
    seenMachineNames.add(title);
    dynamicMachines.push({
      id: `prov-dyn-machine-${m.id || m._id || title}`,
      title,
      subtitle: `${m.category || 'Machinery'} • ₹${m.ratePerHour || m.price_per_hour || m.hourly_rate || '--'}/hr`,
      category: catLiveFleet,
      icon: Truck,
      badge: 'Machine',
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: [title, m.category || '', m.location || '', 'machine', 'fleet'],
      perform: () => navigate('/provider/dashboard?tab=fleet'),
    });
    if (dynamicMachines.length >= 6) break;
  }

  // Dynamic Provider Bookings from localStorage cache
  const cachedBookings = readCachedArray('agrishield_equipment_bookings');
  const dynamicBookings = cachedBookings.slice(0, 5).map((b, i) => {
    const code = b.bookingCode || b.booking_id || b.id || `Order #${i + 1}`;
    const machine = b.equipmentTitle || b.equipment_name || b.machineName || 'Machinery Rental';
    const farmer = b.farmerName || b.farmer_name || 'Farmer';
    return {
      id: `prov-dyn-order-${code}-${i}`,
      title: `${code} — ${machine}`,
      subtitle: `${farmer} • ${b.status || 'Pending'}`,
      category: catLiveFleet,
      icon: Calendar,
      badge: b.status || 'Order',
      color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
      keywords: [String(code), machine, farmer, b.status || '', 'order', 'booking'],
      perform: () => navigate('/provider/dashboard?tab=orders'),
    };
  });

  return [...base, ...dynamicMachines, ...dynamicBookings];
}

function getAdminCommands({ t, navigate }) {
  const catAdmin = t('cmd.cat_admin_ops', 'Admin Command Workstations');
  const catServices = t('cmd.cat_admin_services', 'System Services & Account');

  return [
    {
      id: 'admin-overview',
      title: t('cmd.admin_overview', 'Admin Control Center Overview'),
      subtitle: t('cmd.admin_overview_sub', 'Platform-wide user stats, cluster health, and telemetry dashboard'),
      category: catAdmin,
      icon: ShieldCheck,
      badge: 'Overview',
      color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      keywords: ['admin', 'overview', 'console', 'control center', 'home'],
      perform: () => navigate('/admin'),
    },
    {
      id: 'admin-users',
      title: t('nav.admin_users', 'Registered Users & Role Directory'),
      subtitle: t('cmd.admin_users_sub', 'Manage farmers, equipment providers, roles, and credentials'),
      category: catAdmin,
      icon: Users,
      badge: 'Users',
      color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      keywords: ['users', 'directory', 'farmers', 'providers', 'roles', 'accounts'],
      perform: () => navigate('/admin?tab=users'),
    },
    {
      id: 'admin-scans',
      title: t('admin.nav_crop_scans', 'Crop Scan Audits & Pathology'),
      subtitle: t('cmd.admin_scans_sub', 'Inspect farmer leaf scans and verify PyTorch model diagnoses'),
      category: catAdmin,
      icon: History,
      badge: 'Audits',
      color: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
      keywords: ['scans', 'audits', 'pathology', 'pytorch', 'diagnoses'],
      perform: () => navigate('/admin?tab=scans'),
    },
    {
      id: 'admin-activity',
      title: t('nav.admin_activity', 'Daily Activity & Live Sessions'),
      subtitle: t('cmd.admin_activity_sub', 'Monitor daily logins, active sessions, and mobile vs desktop traffic'),
      category: catAdmin,
      icon: Activity,
      badge: 'Activity',
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['activity', 'sessions', 'logins', 'traffic', 'dau'],
      perform: () => navigate('/admin?tab=activity'),
    },
    {
      id: 'admin-broadcast',
      title: t('nav.admin_broadcast', 'Emergency Global Broadcasts'),
      subtitle: t('cmd.admin_broadcast_sub', 'Dispatch instant pest outbreak alerts and system-wide push notices'),
      category: catAdmin,
      icon: Radio,
      badge: 'Broadcast',
      color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
      keywords: ['broadcast', 'emergency', 'alerts', 'push', 'announcement'],
      perform: () => navigate('/admin?tab=broadcast'),
    },
    {
      id: 'admin-geography',
      title: t('nav.admin_geography', 'Farmer Geography Choropleth'),
      subtitle: t('cmd.admin_geography_sub', 'Visualize state & district distribution of farmers and crop fields'),
      category: catAdmin,
      icon: MapPin,
      badge: 'Geo Map',
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: ['geography', 'map', 'districts', 'states', 'choropleth'],
      perform: () => navigate('/admin?tab=geography'),
    },
    {
      id: 'admin-firmware',
      title: t('nav.admin_firmware', 'IoT Firmware OTA Flashing'),
      subtitle: t('cmd.admin_firmware_sub', 'Upload and deploy Over-The-Air binary firmware updates to ESP32 nodes'),
      category: catAdmin,
      icon: UploadCloud,
      badge: 'OTA',
      color: 'text-purple-600 bg-purple-50 dark:bg-purple-950/40',
      keywords: ['firmware', 'ota', 'esp32', 'flash', 'update', 'binary'],
      perform: () => navigate('/admin?tab=firmware'),
    },
    {
      id: 'admin-logs',
      title: t('nav.admin_logs', 'Security & Access Audit Logs'),
      subtitle: t('cmd.admin_logs_sub', 'Real-time audit stream of logins, role changes, and admin actions'),
      category: catAdmin,
      icon: FileText,
      badge: 'Security',
      color: 'text-slate-700 bg-slate-100 dark:bg-slate-800',
      keywords: ['logs', 'security', 'audit', 'access', 'events'],
      perform: () => navigate('/admin?tab=logs'),
    },
    {
      id: 'admin-storage',
      title: t('nav.admin_storage', 'Cloud Storage & Retention'),
      subtitle: t('cmd.admin_storage_sub', 'Live telemetry for object storage buckets and database retention'),
      category: catAdmin,
      icon: Cloud,
      badge: 'Storage',
      color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['storage', 'cloud', 'supabase', 'mongodb', 'retention', 'bucket'],
      perform: () => navigate('/admin?tab=storage'),
    },
    {
      id: 'admin-support',
      title: t('nav.admin_support', 'Farmer Helpdesk & Callbacks'),
      subtitle: t('cmd.admin_support_sub', 'Assist farmers, resolve support tickets, and dispatch callbacks'),
      category: catAdmin,
      icon: Headphones,
      badge: 'Helpdesk',
      color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      keywords: ['support', 'helpdesk', 'tickets', 'callbacks'],
      perform: () => navigate('/admin?tab=support'),
    },
    {
      id: 'admin-assistant',
      title: t('nav.assistant', 'AgriShield Chat Assistant'),
      subtitle: t('cmd.admin_ai_sub', 'Test and inspect multilingual AI assistant responses'),
      category: catServices,
      icon: Bot,
      color: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
      keywords: ['assistant', 'chat', 'ai', 'copilot'],
      perform: () => navigate('/assistant'),
    },
    {
      id: 'admin-notifications',
      title: t('nav.notifications', 'System Notification Center'),
      subtitle: t('cmd.admin_notif_sub', 'View system warnings, outage alerts, and critical events'),
      category: catServices,
      icon: Bell,
      color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      keywords: ['notifications', 'alerts', 'system'],
      perform: () => navigate('/notifications'),
    },
    {
      id: 'admin-languages',
      title: t('nav.languages', 'Interface Languages'),
      subtitle: t('cmd.languages_sub', 'Switch admin interface language across 8 Indian languages'),
      category: catServices,
      icon: Globe,
      color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      keywords: ['language', 'telugu', 'hindi', 'english'],
      perform: () => navigate('/languages'),
    },
    {
      id: 'admin-profile',
      title: t('nav.admin_profile', 'Admin Profile & Credentials'),
      subtitle: t('cmd.admin_profile_sub', 'Manage administrator username, email & password security'),
      category: catServices,
      icon: User,
      color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
      keywords: ['profile', 'admin', 'credentials', 'password'],
      perform: () => navigate('/profile'),
    },
    {
      id: 'admin-settings',
      title: t('nav.settings', 'System Settings & 1-Tap Passkeys'),
      subtitle: t('cmd.settings_sub', 'Biometric passkey enrollment and UI display preferences'),
      category: catServices,
      icon: Settings,
      color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
      keywords: ['settings', 'passkey', 'biometrics', 'fingerprint'],
      perform: () => navigate('/settings'),
    },
  ];
}

function getTesterCommands({ hardwareMode, t, navigate }) {
  const catQA = t('cmd.cat_qa', 'QA & Testing Suite');
  const catHW = t('cmd.cat_hardware', 'Device & Monitoring');
  const catAccount = t('cmd.cat_account', 'Account & Intelligence');

  return [
    {
      id: 'qa-workbench',
      title: t('nav.qa_workbench', 'QA Diagnostics & Outbox'),
      subtitle: 'Inspect offline outbox mutations, simulate alerts, and probe AI cluster',
      category: catQA,
      icon: FlaskConical,
      badge: 'QA',
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: ['qa', 'outbox', 'simulator', 'probe', 'workbench'],
      perform: () => navigate('/qa'),
    },
    {
      id: 'qa-dashboard',
      title: t('nav.dashboard', 'QA Dashboard'),
      subtitle: 'Overview & verification summary',
      category: catQA,
      icon: LayoutDashboard,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['dashboard', 'home', 'qa'],
      perform: () => navigate('/dashboard'),
    },
    {
      id: 'qa-upload',
      title: t('nav.scan_crop', 'AI Scan Center'),
      subtitle: 'Test disease classification, plant ID, and agrochemical OCR',
      category: catQA,
      icon: Camera,
      badge: 'Scan',
      color: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
      keywords: ['scan', 'upload', 'model', 'ai', 'test'],
      perform: () => navigate('/upload'),
    },
    {
      id: 'qa-analytics',
      title: t('nav.analytics', 'Telemetry & Logs'),
      subtitle: 'Inspect sensor analytics and pipeline telemetry',
      category: catQA,
      icon: Activity,
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      keywords: ['telemetry', 'analytics', 'logs'],
      perform: () => navigate('/analytics'),
    },
    {
      id: 'qa-history',
      title: t('nav.scan_history', 'Scan History'),
      subtitle: 'Inspect historical scan test outputs',
      category: catQA,
      icon: History,
      color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
      keywords: ['history', 'scans'],
      perform: () => navigate('/history'),
    },
    {
      id: 'qa-reports',
      title: t('nav.reports', 'Test Reports'),
      subtitle: 'Download diagnostic QA reports',
      category: catQA,
      icon: FileText,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['reports', 'pdf'],
      perform: () => navigate('/reports'),
    },
    ...(hardwareMode ? [
      {
        id: 'qa-devices',
        title: t('nav.devices', 'IoT Devices'),
        subtitle: 'Test ESP32 Bluetooth & WiFi connections',
        category: catHW,
        icon: Cpu,
        color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
        keywords: ['devices', 'iot', 'esp32'],
        perform: () => navigate('/devices'),
      },
      {
        id: 'qa-node-control',
        title: t('nav.node_control', 'Node Control Panel'),
        subtitle: 'Test relay actuation and sampling triggers',
        category: catHW,
        icon: Zap,
        color: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/40',
        keywords: ['node', 'control', 'relay'],
        perform: () => navigate('/node-control'),
      },
      {
        id: 'qa-sdcard',
        title: t('nav.sd_card', 'MicroSD Storage'),
        subtitle: 'Verify offline SD card CSV log dumps',
        category: catHW,
        icon: HardDrive,
        color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
        keywords: ['sdcard', 'storage', 'csv'],
        perform: () => navigate('/sdcard'),
      },
    ] : []),
    {
      id: 'qa-notifications',
      title: t('nav.notifications', 'Notifications'),
      subtitle: 'Verify alert triggers and push payloads',
      category: catAccount,
      icon: Bell,
      color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      keywords: ['notifications', 'alerts'],
      perform: () => navigate('/notifications'),
    },
    {
      id: 'qa-assistant',
      title: t('nav.assistant', 'AgriShield Chat Assistant'),
      subtitle: 'Verify multilingual conversational AI outputs',
      category: catAccount,
      icon: Bot,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      keywords: ['assistant', 'chat', 'ai'],
      perform: () => navigate('/assistant'),
    },
    {
      id: 'qa-profile',
      title: t('nav.profile', 'Profile'),
      subtitle: 'Tester profile and account info',
      category: catAccount,
      icon: User,
      color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
      keywords: ['profile', 'account'],
      perform: () => navigate('/profile'),
    },
    {
      id: 'qa-settings',
      title: t('nav.settings', 'Settings & Passkeys'),
      subtitle: 'Hardware mode toggle, biometrics, and display settings',
      category: catAccount,
      icon: Settings,
      color: 'text-slate-600 bg-slate-100 dark:bg-slate-800',
      keywords: ['settings', 'passkey', 'hardware'],
      perform: () => navigate('/settings'),
    },
  ];
}

/**
 * Build strictly portal-isolated command list for the active user role
 */
export function buildPortalCommands({ portalRole, hardwareMode, farms, t, navigate, openExportModal }) {
  switch (portalRole) {
    case 'admin':
      return getAdminCommands({ t, navigate });
    case 'provider':
      return getProviderCommands({ t, navigate, openExportModal });
    case 'tester':
      return getTesterCommands({ hardwareMode, t, navigate });
    case 'farmer':
    default:
      return getFarmerCommands({ hardwareMode, farms, t, navigate, openExportModal });
  }
}
