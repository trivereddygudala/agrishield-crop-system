import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sprout, MapPin, Droplets, Cpu, Bell, Save, Navigation,
  Check, AlertCircle, RefreshCw, ShieldCheck, Thermometer, Radio, Archive, Layers,
  Calendar, Leaf, ScanLine, Clock, ChevronRight, ChevronLeft, Sun, CloudRain, TrendingUp, Eye, Maximize2,
  Plus, Trash2, Settings, Camera, Activity, CheckCircle2, Sparkles, Share2, Compass, Shield, AlertTriangle
} from 'lucide-react';
import { useMaintenanceMode } from '../../components/common/MaintenanceModeBanner';
import { useAuth } from '../../context/AuthContext';
import { useFarm } from '../../context/FarmContext';
import { Card, Button, Input, Select, Switch, Badge, Skeleton } from '../../components/ui/index';
import API from '../../services/api';
import { INDIA_STATES, getDistricts, getMandals, getVillages, getCoordinatesForLocation, geocodeLocationAsync } from '../../data/indiaLocations';
import { getSoilOptions, getLocalizedSoilName, SOIL_TYPES_DATABASE } from '../../data/indiaSoilTypes';
import { useTranslation } from 'react-i18next';
import { translateCrop } from '../../utils/diseaseAdvisoryData';
import FarmRoutineWidget from '../../components/intelligence/FarmRoutineWidget';
import SoilNPKCalculatorModal from '../../components/farm/SoilNPKCalculatorModal';
import DigitalFarmKhata from '../../components/farm/DigitalFarmKhata';
import GovernmentSchemeNavigator from '../../components/farm/GovernmentSchemeNavigator';
import WhatsAppDiagnosisHub from '../../components/farm/WhatsAppDiagnosisHub';
import CropGrowthTimeline from '../../components/farm/CropGrowthTimeline';
import SmartIrrigationScheduler from '../../components/farm/SmartIrrigationScheduler';
import FarmInventoryManager from '../../components/farm/FarmInventoryManager';
import HarvestSeasonManager from '../../components/farm/HarvestSeasonManager';
import SmartFarmerActionCenter from '../../components/farm/SmartFarmerActionCenter';
import SprayWeatherRadarCard from '../../components/farm/SprayWeatherRadarCard';
import WidgetErrorBoundary from '../../components/WidgetErrorBoundary';

export const INDIAN_CROPS_LIST = [
  { id: 'Rice', name: 'Rice / Paddy', emoji: '🌾', duration: 120 },
  { id: 'Cotton', name: 'Cotton', emoji: '🧶', duration: 160 },
  { id: 'Chilli', name: 'Chilli / Mirchi', emoji: '🌶️', duration: 150 },
  { id: 'Corn', name: 'Maize / Corn', emoji: '🌽', duration: 100 },
  { id: 'Tomato', name: 'Tomato', emoji: '🍅', duration: 90 },
  { id: 'Groundnut', name: 'Groundnut / Peanut', emoji: '🥜', duration: 110 },
  { id: 'Sugarcane', name: 'Sugarcane', emoji: '🎋', duration: 330 },
  { id: 'Wheat', name: 'Wheat', emoji: '🌾', duration: 120 },
  { id: 'Mango', name: 'Mango', emoji: '🥭', duration: 180 },
  { id: 'Onion', name: 'Onion', emoji: '🧅', duration: 120 },
  { id: 'Potato', name: 'Potato', emoji: '🥔', duration: 100 },
  { id: 'Soybean', name: 'Soybean', emoji: '🫘', duration: 95 },
  { id: 'Banana', name: 'Banana', emoji: '🍌', duration: 300 },
  { id: 'Citrus', name: 'Citrus / Lemon', emoji: '🍊', duration: 240 },
  { id: 'Cucumber', name: 'Cucumber', emoji: '🥒', duration: 60 }
];

export const CROP_STAGES = [
  { id: 'Sowing', labelEn: 'Sowing / Nursery', labelTe: 'విత్తనం / నారుమడి', icon: '🌱', descEn: 'Germination & seedling establishment (0–20 days)', descTe: 'మొలక దశ & నారు ఎదుగుదల' },
  { id: 'Vegetative', labelEn: 'Vegetative / Branching', labelTe: 'శాకీయ / కొమ్మల పెరుగుదల', icon: '🌿', descEn: 'Active root & canopy foliage development (21–45 days)', descTe: 'వేర్లు & ఆకుల విస్తరణ' },
  { id: 'Flowering', labelEn: 'Flowering / Bloom', labelTe: 'పూత దశ / పుష్పించడం', icon: '🌸', descEn: 'Flower bud initiation & pollination (46–70 days)', descTe: 'పూత & పరాగ సంపర్కం' },
  { id: 'Fruiting', labelEn: 'Fruiting / Grain Fill', labelTe: 'కాయ / గింజ పాలుపోసుకునే దశ', icon: '🍅', descEn: 'Fruit setting, pod formation & grain filling (71–100 days)', descTe: 'కాయ ఎదుగుదల & పాలుపోసుకోవడం' },
  { id: 'Maturity', labelEn: 'Maturity / Harvest Ready', labelTe: 'పక్వత / కోత దశ', icon: '🌾', descEn: 'Physiological ripening & ready for harvest (100+ days)', descTe: 'పంట కోతకు సిద్ధం' }
];

const FarmPage = () => {
  const { user, updateProfile } = useAuth();
  const navigate = useNavigate();
  const { isMaintenanceMode, maintenanceMessage, estimatedMinutes } = useMaintenanceMode();
  const { t, i18n } = useTranslation();
  const currentLang = (i18n?.language || 'en').split('-')[0].toLowerCase();
  const {
    activeFarm, farms, archivedFarms, createFarm,
    updateFarm: saveFarmEdit, deleteFarm, unarchiveFarm,
    setActiveFarm: selectActiveFarm,
    loading: contextLoading,
    refreshFarms
  } = useFarm();

  const fetchFarmData = useCallback(async () => {
    if (refreshFarms) {
      await refreshFarms();
    }
  }, [refreshFarms]);

  useEffect(() => {
    if (refreshFarms) {
      refreshFarms();
    }
  }, [refreshFarms]);

  const [loading, setLoading] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const isTe = currentLang.startsWith('te');

  const [quickTasks, setQuickTasks] = useState([
    { id: 1, titleEn: 'Morning Drip: 45 mins canal water', titleTe: 'ఉదయపు నీటి పారుదల: 45 నిమిషాలు', completed: true, icon: '💧' },
    { id: 2, titleEn: 'Foliar Zinc Spray: 7:30 AM – 10:30 AM', titleTe: 'జింక్ పోషకాల స్ప్రే: ఉదయం వేళ', completed: false, icon: '🌿' },
    { id: 3, titleEn: 'Leaf & stem borer inspection', titleTe: 'కాండం తొలిచే పురుగు పరిశీలన', completed: false, icon: '🔍' },
  ]);

  const toggleQuickTask = (id) => {
    setQuickTasks(prev => prev.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  const VALID_FARM_TABS = [
    'modules',
    'my-fields',
    'field-setup',
    'soil-npk',
    'smart-actions',
    'crop-lifecycle',
    'harvest-season',
    'farm-khata',
    'farm-inventory',
    'farm-intelligence',
    'government-schemes',
    'whatsapp-diagnosis'];

  const FARM_NAV_TABS = [
    { id: 'modules', labelEn: 'Field Dashboard', labelTe: 'పొలం డ్యాష్‌బోర్డ్', icon: '🌿' },
    { id: 'smart-actions', labelEn: 'Field Tasks', labelTe: 'పనుల జాబితా', icon: '⚡' },
    { id: 'crop-lifecycle', labelEn: 'Crop Journey', labelTe: 'పంట దశలు', icon: '🌱' },
    { id: 'soil-npk', labelEn: 'Fertilizer NPK', labelTe: 'ఎరువుల లెక్క', icon: '💊' },
    { id: 'farm-khata', labelEn: 'Farm Khata', labelTe: 'ఫార్మ్ ఖాతా', icon: '💰' },
  ];

  const SUBTAB_METAS = {
    'my-fields': { labelEn: 'My Fields', labelTe: 'నా పొలాలు', icon: '🌾' },
    'field-setup': { labelEn: 'Field Setup', labelTe: 'పొలం వివరాలు', icon: '📍' },
    'harvest-season': { labelEn: 'Harvest & Yield', labelTe: 'దిగుబడి & సీజన్', icon: '🧺' },
    'farm-inventory': { labelEn: 'Stock & Inventory', labelTe: 'స్టాక్ ఇన్వెంటరీ', icon: '📦' },
    'government-schemes': { labelEn: 'Govt Schemes', labelTe: 'ప్రభుత్వ పథకాలు', icon: '🏛️' },
    'whatsapp-diagnosis': { labelEn: 'WhatsApp Bot', labelTe: 'వాట్సాప్ బాట్', icon: '💬' },
    'farm-intelligence': { labelEn: 'Smart Irrigation', labelTe: 'నీటి పారుదల', icon: '💧' },
  };

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') || 'modules';
  const initialValidTab = VALID_FARM_TABS.includes(urlTab) ? urlTab : 'modules';
  const [activeTab, setActiveTabState] = useState(initialValidTab);
  const tabRefs = useRef({});

  const displayNavTabs = useMemo(() => {
    const isStandardTab = FARM_NAV_TABS.some(t => t.id === activeTab);
    if (!isStandardTab && SUBTAB_METAS[activeTab]) {
      return [...FARM_NAV_TABS, { id: activeTab, ...SUBTAB_METAS[activeTab] }];
    }
    return FARM_NAV_TABS;
  }, [activeTab]);

  // Auto-scroll the active tab into view in horizontal strip
  useEffect(() => {
    if (tabRefs.current[activeTab]) {
      try {
        tabRefs.current[activeTab].scrollIntoView({
          behavior: 'smooth',
          inline: 'center',
          block: 'nearest'
        });
      } catch (_) {}
    }
  }, [activeTab]);

  // Synchronize state on search parameter changes (back/forward, direct link, refresh)
  useEffect(() => {
    const currentTab = searchParams.get('tab') || 'modules';
    const resolved = VALID_FARM_TABS.includes(currentTab) ? currentTab : 'modules';
    if (resolved !== activeTab) {
      setActiveTabState(resolved);
    }
  }, [searchParams]);

  const setActiveTab = useCallback((tab) => {
    const resolved = VALID_FARM_TABS.includes(tab) ? tab : 'modules';
    setActiveTabState(resolved);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (resolved === 'modules') {
        next.delete('tab');
      } else {
        next.set('tab', resolved);
      }
      return next;
    }, { replace: false });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [setSearchParams]);

  // Farm Info
  const [farmName, setFarmName] = useState('');
  const [farmSize, setFarmSize] = useState('');
  const [farmUnit, setFarmUnit] = useState('acres');
  const [fieldsCount, setFieldsCount] = useState(1);
  const [boundaryCoordinates, setBoundaryCoordinates] = useState([]);
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [mandal, setMandal] = useState('');
  const [village, setVillage] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [irrigationMethod, setIrrigationMethod] = useState('Manual');
  const [waterSource, setWaterSource] = useState('Rain Water');
  const [soilType, setSoilType] = useState('red_loamy');

  // Derived cascading options
  const availableDistricts = getDistricts(state);
  const availableMandals = getMandals(state, district);
  const availableVillages = getVillages(state, district, mandal);
  const [customVillage, setCustomVillage] = useState(false);

  // Crop Management
  const [cropName, setCropName] = useState('');
  const [cropVariety, setCropVariety] = useState('');
  const [growthStage, setGrowthStage] = useState('Vegetative');
  const [plantingDate, setPlantingDate] = useState('');
  const [editingFarmId, setEditingFarmId] = useState(activeFarm?.id || 'new');

  // Calculate days since planting
  const calculatedDaysOld = useMemo(() => {
    if (!plantingDate) return 0;
    try {
      const p = new Date(plantingDate);
      const t = new Date();
      return Math.max(0, Math.floor((t - p) / (1000 * 60 * 60 * 24)));
    } catch (_) {
      return 0;
    }
  }, [plantingDate]);

  // IoT Hardware
  const [deviceId, setDeviceId] = useState('');
  const [availableDevices, setAvailableDevices] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [firmwareVersion, setFirmwareVersion] = useState('v2.5.0');

  // Alert Preferences
  const [notifications, setNotifications] = useState({
    disease: true,
    rain: true,
    battery: true,
    deviceOffline: true,
    irrigation: true,
    recommendation: true,
    sms: true
  });

  const loadFarmIntoForm = useCallback((farm) => {
    if (!farm || farm === 'new') {
      setFarmName(`Field Sector ${farms.length + 1}`);
      setFarmSize('2.0');
      setFarmUnit('acres');
      setFieldsCount(1);
      setCropName('');
      setCropVariety('');
      setGrowthStage('Vegetative');
      setPlantingDate(new Date().toISOString().split('T')[0]);
      setState(activeFarm?.state || 'Andhra Pradesh');
      setDistrict(activeFarm?.district || '');
      setMandal(activeFarm?.mandal || '');
      setVillage(activeFarm?.village || '');
      setLatitude(activeFarm?.latitude ? String(activeFarm.latitude) : '');
      setLongitude(activeFarm?.longitude ? String(activeFarm.longitude) : '');
      setIrrigationMethod('Drip');
      setWaterSource('Borewell');
      setSoilType('red_loamy');
      setDeviceId('');
      setBoundaryCoordinates([]);
    } else {
      setFarmName(farm.farm_name || '');
      setFarmSize(farm.farm_size ? String(farm.farm_size) : '');
      setFarmUnit(farm.farm_unit || 'acres');
      setFieldsCount(farm.fields_count || 1);
      setCropName(farm.crop_name || '');
      setCropVariety(farm.crop_variety || '');
      setGrowthStage(farm.growth_stage || 'Vegetative');
      setPlantingDate(farm.planting_date || '');
      const farmState = farm.state || '';
      const farmDist = farm.district || '';
      setState(farmState);
      setDistrict(farmDist);
      setMandal(farm.mandal || '');
      setVillage(farm.village || '');

      let initialLat = farm.latitude !== undefined && farm.latitude !== null ? farm.latitude.toString() : '';
      let initialLng = farm.longitude !== undefined && farm.longitude !== null ? farm.longitude.toString() : '';

      if ((!initialLat || !initialLng) && (farmDist || farmState)) {
        if (farmDist !== 'NT R' && farmDist !== 'Krishna') {
          const [dLat, dLng] = getCoordinatesForLocation(farmState, farmDist);
          initialLat = dLat.toFixed(6);
          initialLng = dLng.toFixed(6);
        }
      }

      setLatitude(initialLat);
      setLongitude(initialLng);
      setIrrigationMethod(farm.irrigation_method || 'Manual');
      setWaterSource(farm.water_source || 'Rain Water');
      setSoilType(farm.soil_type || 'red_loamy');
      setDeviceId(farm.device_id || '');
      setBoundaryCoordinates(farm.boundary_coordinates || []);
    }
  }, [activeFarm, farms.length]);

  // Synchronize form when editing target or active farm changes
  useEffect(() => {
    if (editingFarmId && editingFarmId !== 'new') {
      const target = farms.find(f => (f.id === editingFarmId || f._id === editingFarmId));
      if (target) {
        loadFarmIntoForm(target);
      }
    } else if (editingFarmId === 'new') {
      loadFarmIntoForm('new');
    } else if (activeFarm) {
      const fid = activeFarm.id || activeFarm._id;
      setEditingFarmId(fid);
      loadFarmIntoForm(activeFarm);
    }
  }, [editingFarmId, activeFarm, farms, loadFarmIntoForm]);

  useEffect(() => {
    const fetchDevices = async () => {
      try {
        const res = await API.get('/api/v1/devices/status');
        setAvailableDevices(res.data || []);
      } catch (err) {
        console.warn("Failed to fetch available devices:", err);
      }
    };
    fetchDevices();
  }, []);

  // Compute dynamic farmer center coordinates: use manual/GPS coordinates if valid, else resolve from village/mandal/district/state
  const [districtDefaultLat, districtDefaultLng] = getCoordinatesForLocation(state, district, mandal, village);
  const effectiveLat = latitude && !isNaN(parseFloat(latitude)) ? parseFloat(latitude) : districtDefaultLat;
  const effectiveLng = longitude && !isNaN(parseFloat(longitude)) ? parseFloat(longitude) : districtDefaultLng;

  const handleFetchGeolocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported by your browser.');
      return;
    }
    setGeoLoading(true);
    setErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));
        setGeoLoading(false);
      },
      (err) => {
        setGeoLoading(false);
        setErrorMsg('Unable to retrieve location. Please grant location permission.');
      },
      { timeout: 8000 }
    );
  };

  const handleSaveFarm = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    setToastMsg('');

    try {
      const payload = {
        farm_name: farmName.trim() || 'My Farm Sector',
        farm_size: parseFloat(farmSize) > 0 ? parseFloat(farmSize) : 1.0,
        farm_unit: farmUnit || 'acres',
        number_of_fields: parseInt(fieldsCount) || 1,
        crop_name: cropName ? cropName.trim() : null,
        crop_variety: cropVariety ? cropVariety.trim() : 'Standard',
        growth_stage: growthStage || 'Vegetative',
        planting_date: plantingDate || new Date().toISOString().split('T')[0],
        state: state || 'Andhra Pradesh',
        district: district || '',
        mandal: mandal || '',
        village: village || '',
        latitude: effectiveLat,
        longitude: effectiveLng,
        irrigation_method: irrigationMethod || 'Manual',
        water_source: waterSource || 'Rain Water',
        soil_type: soilType || 'red_loamy',
        device_id: deviceId || '',
        boundary_coordinates: boundaryCoordinates && boundaryCoordinates.length >= 3 ? boundaryCoordinates : undefined
      };

      if (editingFarmId && editingFarmId !== 'new') {
        await saveFarmEdit(editingFarmId, payload);
      } else {
        const created = await createFarm(payload);
        if (created?.id) {
          setEditingFarmId(created.id);
          if (selectActiveFarm) await selectActiveFarm(created.id);
        }
      }

      try {
        const savedFP = JSON.parse(localStorage.getItem('agrishield_farmer_profile') || '{}');
        savedFP.total_acres = String(payload.farm_size || savedFP.total_acres || '2.5');
        savedFP.acres = savedFP.total_acres;
        savedFP.soil_type = payload.soil_type || savedFP.soil_type;
        savedFP.irrigation_source = payload.irrigation_method || savedFP.irrigation_source;
        if (payload.crop_name && !savedFP.selected_crops?.includes(payload.crop_name)) {
          savedFP.selected_crops = [payload.crop_name, ...(savedFP.selected_crops || [])];
        }
        localStorage.setItem('agrishield_farmer_profile', JSON.stringify(savedFP));
      } catch (_) {}

      setToastMsg(t('farm_page.saved_success', 'Farm & Agronomic details saved successfully!'));
    } catch (err) {
      console.error("Save farm error:", err);
      let msg = t('farm_page.save_failed', 'Failed to save farm details.');
      if (typeof err.response?.data?.detail === 'string') {
        msg = err.response.data.detail;
      } else if (Array.isArray(err.response?.data?.detail)) {
        msg = err.response.data.detail.map(d => `${d.loc?.join('.') || 'field'}: ${d.msg}`).join('; ');
      } else if (err.message) {
        msg = err.message;
      }
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

      const AGRONOMIC_MODULES = [
    {
      id: 'smart-actions',
      title: t("auto_te.field_operations_tasks_2bf4cad13b", "Field Operations & Tasks"),
      subtitle: t("auto_te.daily_action_checklist_irr_4fa54f5b52", "Daily action checklist, irrigation & safe spray hours"),
      icon: '⚡',
      badge: t("auto_te.active_tasks_5c0a2c1c14", "Active Tasks"),
      badgeCls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300/40',
      borderHover: 'hover:border-emerald-500',
      bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
    },
    {
      id: 'crop-lifecycle',
      title: t("auto_te.crop_timeline_milestones_9b15f9c8a1", "Crop Timeline & Milestones"),
      subtitle: t("auto_te.5_stage_crop_growth_journe_f13e36409d", "5-stage crop growth journey from seed to harvest"),
      icon: '🌱',
      badge: activeFarm?.growth_stage ? `${activeFarm.growth_stage}` : (t("auto_te.growth_stage_b5236a5bc8", "Growth Stage")),
      badgeCls: 'bg-lime-100 text-lime-800 dark:bg-lime-950 dark:text-lime-300 border-lime-300/40',
      borderHover: 'hover:border-lime-500',
      bg: 'bg-lime-500/10 text-lime-600 dark:text-lime-400'
    },
    {
      id: 'soil-npk',
      title: t("auto_te.fertilizer_npk_calculator_d766ed1d12", "Fertilizer & NPK Calculator"),
      subtitle: t("auto_te.exact_urea_dap_potash_bag__70d5eaaf91", "Exact Urea, DAP & Potash bag recommendations tailored for your acres"),
      icon: '💊',
      badge: t("auto_te.custom_bags_07b2132030", "Custom Bags"),
      badgeCls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300/40',
      borderHover: 'hover:border-emerald-500',
      bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
    },
    {
      id: 'harvest-season',
      title: t("auto_te.harvest_yield_forecaster_b30f7e5865", "Harvest & Yield Forecaster"),
      subtitle: t("auto_te.target_harvest_date_yield__0ff3a8b86c", "Target harvest date, yield estimation & estimated mandi revenue"),
      icon: '🧺',
      badge: t("auto_te.yield_forecast_e1a9afe327", "Yield Forecast"),
      badgeCls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300/40',
      borderHover: 'hover:border-amber-500',
      bg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
    },
    {
      id: 'farm-intelligence',
      title: t("auto_te.smart_irrigation_pump_b04fb1224f", "Smart Irrigation & Pump"),
      subtitle: t("auto_te.crop_water_schedule_drip_t_675ec2dc6a", "Crop water schedule, drip timer & motor running hours"),
      icon: '💧',
      badge: t("auto_te.water_schedule_cdb4175bda", "Water Schedule"),
      badgeCls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border-sky-300/40',
      borderHover: 'hover:border-sky-500',
      bg: 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
    }
  ];

  const COMMERCE_MODULES = [
    {
      id: 'farm-khata',
      title: t("auto_te.digital_farm_khata_d0dc705b58", "Digital Farm Khata"),
      subtitle: t("auto_te.track_cultivation_expenses_93f9295ef1", "Track cultivation expenses, harvest sales & net profit per acre"),
      icon: '💰',
      badge: t("auto_te.profit_loss_4bfafef594", "₹ Profit & Loss"),
      badgeCls: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300/40',
      borderHover: 'hover:border-blue-500',
      bg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
    },
    {
      id: 'farm-inventory',
      title: t("auto_te.farm_stock_inventory_2b5482bdce", "Farm Stock & Inventory"),
      subtitle: t("auto_te.track_seed_bags_fertilizer_7a8dbec682", "Track seed bags, fertilizers, sprays & low-stock alerts"),
      icon: '📦',
      badge: t("auto_te.stock_tracker_b54e73bb47", "Stock Tracker"),
      badgeCls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300/40',
      borderHover: 'hover:border-emerald-500',
      bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
    },
    {
      id: 'government-schemes',
      title: t("auto_te.govt_schemes_subsidies_451465b25a", "Govt Schemes & Subsidies"),
      subtitle: t("auto_te.pm_kisan_status_90_drip_su_8bf14b8d86", "PM-Kisan status, 90% drip subsidy eligibility & crop insurance"),
      icon: '🏛️',
      badge: t("auto_te.pm_kisan_drip_eb11951a01", "PM-Kisan & Drip"),
      badgeCls: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 border-orange-300/40',
      borderHover: 'hover:border-orange-500',
      bg: 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
    },
    {
      id: 'whatsapp-diagnosis',
      title: t("auto_te.whatsapp_diagnosis_bot_467b291381", "WhatsApp Diagnosis Bot"),
      subtitle: t("auto_te.send_leaf_photo_on_whatsap_f73a1b02d2", "Send leaf photo on WhatsApp for instant AI medicine advisory"),
      icon: '💬',
      badge: t("auto_te.whatsapp_ai_b9228cac79", "WhatsApp AI"),
      badgeCls: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300 border-teal-300/40',
      borderHover: 'hover:border-teal-500',
      bg: 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
    },
    {
      id: 'field-setup',
      title: t("auto_te.field_setup_gps_map_0a1593131b", "Field Setup & GPS Map"),
      subtitle: t("auto_te.field_boundary_polygon_soi_a7297c382e", "Field boundary polygon, soil type, sowing date & irrigation source"),
      icon: '📍',
      badge: activeFarm?.village ? activeFarm.village : (t("auto_te.settings_f4f70727dc", "Settings")),
      badgeCls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300/40',
      borderHover: 'hover:border-amber-500',
      bg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
    },
    {
      id: 'my-fields',
      title: t("auto_te.my_fields_sectors_9d1714ec04", "My Fields & Sectors"),
      subtitle: t("auto_te.switch_between_manage_all__a0300088f0", { defaultValue: "Switch between & manage all {{v0}} registered field sectors", v0: farms.length }),
      icon: '🌾',
      badge: `${farms.length} ${farms.length === 1 ? (t("auto_te.field_6f16a5f8ff", "Field")) : (t("auto_te.fields_a4ca5edd20", "Fields"))}`,
      badgeCls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300/40',
      borderHover: 'hover:border-emerald-500',
      bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
    }
  ];

  const FIELD_MODULES = [...AGRONOMIC_MODULES, ...COMMERCE_MODULES];

  if (contextLoading && farms.length === 0) {
    return (
      <div className="space-y-6 max-w-5xl mx-auto w-full pb-28 sm:pb-16">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 dark:border-white/10 pb-4">
          <Skeleton className="h-10 w-64 rounded-xl animate-pulse" />
          <Skeleton className="h-4.5 w-96 rounded-xl mt-2 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto w-full pb-28 sm:pb-16">

      {/* Platform Maintenance Mode Alert Banner for Farm Page */}
      {isMaintenanceMode && (
        <div className="p-4 rounded-3xl bg-amber-500/10 border-2 border-amber-500/30 text-amber-900 dark:text-amber-200 flex items-start sm:items-center gap-3 shadow-xs">
          <div className="p-2.5 rounded-2xl bg-amber-500 text-white shrink-0 animate-pulse">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="text-xs">
            <p className="font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Platform Maintenance Active (~{estimatedMinutes}m remaining)
            </p>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
              {maintenanceMessage || "Platform mutations, farm field registration, and IoT adjustments are temporarily frozen for scheduled system maintenance."}
            </p>
          </div>
        </div>
      )}

      {/* ═══════ P2: Horizontally Scrollable Mobile/Desktop Farm Tab Strip ═══════ */}
      <div className="relative w-full">
        {/* Subtle scroll cues gradient shadows on narrow screens */}
        <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-6 bg-gradient-to-r from-slate-100/90 dark:from-slate-950 to-transparent z-10 sm:hidden" />
        <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-6 bg-gradient-to-l from-slate-100/90 dark:from-slate-950 to-transparent z-10 sm:hidden" />

        <div
          role="tablist"
          aria-label="Farm Management Tabs"
          className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-x-auto scrollbar-none overscroll-x-contain"
        >
          {displayNavTabs.map((tab) => {
            const isTabActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => (tabRefs.current[tab.id] = el)}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition-all cursor-pointer select-none ${
                  isTabActive
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/25 font-black'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 font-bold'
                }`}
                aria-selected={isTabActive}
                role="tab"
              >
                <span>{tab.icon}</span>
                <span className="whitespace-nowrap">{tab.id ? t(`farm_tools.tab_${tab.id}`, tab.labelEn) : tab.labelEn}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dedicated Fresh Page Header for Sub-Tabs */}
      {activeTab !== 'modules' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-4 mb-2">
          <button
            type="button"
            onClick={() => setActiveTab('modules')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-400 transition-all cursor-pointer w-fit"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{t('farm_tools.back_to_overview', 'Back to Overview')}</span>
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-[11px] font-bold px-2.5 py-1 bg-white/70 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
              🌱 {activeFarm?.farm_name || 'My Farm'}
            </Badge>
            {(activeTab === 'field-setup' || activeTab === 'crop-lifecycle') && (
              <Button size="sm" onClick={handleSaveFarm} isLoading={loading} leftIcon={<Save className="w-3.5 h-3.5" />}>
                {t('farm_page.save_changes', 'Save All Changes')}
              </Button>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {toastMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* ═══════ QUICK FIELD SECTOR SWITCHER & 1-TAP GPS MAP ═══════ */}
      {activeTab === 'modules' && farms.length > 0 && (
        <div className="flex items-center justify-between gap-2 p-3 px-4 rounded-3xl bg-white/95 dark:bg-[#07111e]/95 backdrop-blur-xl border-2 border-slate-200/90 dark:border-slate-800 shadow-sm overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {t("auto_te.active_field_376c783fc2", "🌾 Active Field:")}
            </span>
            {farms.map((f) => {
              const isSelected = f.id === activeFarm?.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={async () => {
                    if (selectActiveFarm && !isSelected) {
                      await selectActiveFarm(f.id);
                      setToastMsg(t("auto_te.switched_to_v0_dccfe668d5", { defaultValue: "Switched to {{v0}}!", v0: f.farm_name }));
                      setTimeout(() => setToastMsg(''), 3000);
                    }
                  }}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm shadow-emerald-600/30 font-black'
                      : 'bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                  }`}
                >
                  <span>{f.farm_name || 'Field'}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              type="button"
              onClick={() => setActiveTab('field-setup')}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
              title={t("auto_te.view_gps_boundary_map_1ff21cbca6", "View GPS Boundary Map")}
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t("auto_te.gps_map_172dc380ec", "GPS Map")}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('my-fields')}
              className="text-xs font-black text-emerald-600 dark:text-emerald-400 hover:underline shrink-0 cursor-pointer flex items-center gap-1"
            >
              <span>{t("auto_te.add_field_fd035cbb46", "+ Add Field")}</span>
            </button>
          </div>
        </div>
      )}

      {/* ═══════ PREMIUM FARM HERO BANNER — Only on Overview Tab ═══════ */}
      {activeTab === 'modules' && (() => {
        const displayFarm = activeFarm || (farms && farms.length > 0 ? farms[0] : null);

        if (!displayFarm) {
          if (contextLoading) {
            return (
              <div className="rounded-3xl p-6 bg-slate-100 dark:bg-slate-800 animate-pulse border border-slate-200 dark:border-slate-700">
                <h1 className="sr-only">{t('farm_tools.my_farm_default', 'My Farm')}</h1>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-300 dark:bg-slate-700" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 bg-slate-300 dark:bg-slate-700 rounded w-1/3" />
                    <div className="h-3 bg-slate-200 dark:bg-slate-700/60 rounded w-1/4" />
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div className="rounded-3xl p-6 bg-gradient-to-br from-emerald-600/10 via-teal-600/10 to-slate-100 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-slate-900 border border-emerald-500/20 shadow-sm text-center">
              <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-emerald-500/15 flex items-center justify-center text-3xl">
                🌾
              </div>
              <h1 className="text-base font-black text-slate-900 dark:text-slate-100 mb-1">
                {t('farm_tools.welcome_title', 'Welcome to Your Farm Hub')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mb-4">
                {t('farm_tools.welcome_desc', 'Register your field sector to access AI disease detection, growth timeline tracking, fertilizer calculators, and farm ledger.')}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('field-setup')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs shadow-md shadow-emerald-600/20 hover:bg-emerald-700 transition-all cursor-pointer"
              >
                <span>+ {t('farm_tools.register_field_btn', 'Register First Field Sector')}</span>
              </button>
            </div>
          );
        }

        const plantDate = displayFarm.planting_date ? new Date(displayFarm.planting_date) : null;
        const today = new Date();
        const daysSincePlanting = plantDate ? Math.max(0, Math.floor((today - plantDate) / (1000 * 60 * 60 * 24))) : 0;
        const cropEmoji = {
          'Tomato': '🍅', 'Potato': '🥔', 'Corn': '🌽', 'Rice': '🌾', 'Wheat': '🌾',
          'Cotton': '🧶', 'Chilli': '🌶️', 'Sugarcane': '🎋', 'Soybean': '🫘',
          'Onion': '🧅', 'Grape': '🍇', 'Apple': '🍎', 'Mango': '🥭', 'Banana': '🍌',
          'Citrus': '🍊', 'Strawberry': '🍓', 'Peach': '🍑', 'Cucumber': '🥒'
        }[displayFarm.crop_name] || '🌱';
        const growthPercent = plantDate ? Math.min(100, Math.round((daysSincePlanting / 120) * 100)) : 0;
        const soilLabel = displayFarm.soil_type ? getLocalizedSoilName(displayFarm.soil_type, i18n.language) : t('farm_tools.soil_red_loamy', 'Red Loamy');

        return (
          <div className="space-y-4">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className="rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900"
          >
            {/* Gradient Hero Card */}
            <div className="relative bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 dark:from-emerald-900 dark:via-teal-900 dark:to-emerald-950 p-5 pb-4">
              <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/4" />
              <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/5 rounded-full translate-y-1/3 -translate-x-1/4" />

              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center text-2xl shadow-lg shadow-black/10">
                      {cropEmoji}
                    </div>
                    <div>
                      <h1 className="text-lg font-black text-white leading-tight">
                        {displayFarm.farm_name || t('farm_tools.my_farm_default', 'My Farm')}
                      </h1>
                      <p className="text-xs text-white/70 font-medium mt-0.5">
                        {displayFarm.village && `${displayFarm.village}, `}{displayFarm.district || ''}
                      </p>
                    </div>
                  </div>
                  {plantDate && (
                    <div className="flex items-center gap-2">
                      <div className="bg-white/15 backdrop-blur-sm rounded-xl px-3 py-2 text-center shadow-lg">
                        <span className="text-xl font-black text-white leading-none block">{daysSincePlanting}</span>
                        <span className="text-[9px] font-bold text-white/80 uppercase tracking-wide">
                          {t("auto_te.days_old_ccf3d662ea", "Days Old")}
                        </span>
                      </div>
                      <div className="bg-white/15 backdrop-blur-sm rounded-xl px-3 py-2 text-center shadow-lg">
                        <span className="text-xl font-black text-amber-200 leading-none block">{Math.max(0, 120 - daysSincePlanting)}</span>
                        <span className="text-[9px] font-bold text-amber-100/90 uppercase tracking-wide">
                          {t("auto_te.to_harvest_bc26ef8de1", "To Harvest")}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {plantDate && (
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-white/70 mb-1.5">
                      <span className="flex items-center gap-1">
                        <Sprout className="w-3 h-3" />
                        {t('farm_tools.growth_progress', 'Growth Progress')}
                      </span>
                      <span className="text-white/90">{growthPercent}%</span>
                    </div>
                    <div className="h-2 bg-white/15 rounded-full overflow-hidden backdrop-blur-sm">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${growthPercent}%` }}
                        transition={{ duration: 1.2, ease: 'easeOut', delay: 0.3 }}
                        className="h-full bg-gradient-to-r from-lime-300 via-green-300 to-emerald-200 rounded-full shadow-sm"
                      />
                    </div>
                    <div className="flex justify-between text-[9px] font-semibold text-white/50 mt-1">
                      <span>{t('farm_tools.planted', 'Planted')}</span>
                      <span className="text-white/70">{displayFarm.growth_stage || 'Vegetative'}</span>
                      <span>{t('farm_tools.harvest', 'Harvest')}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 3 Balanced White Metric Cards */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 p-3 sm:p-4 bg-slate-50/80 dark:bg-slate-900/40 rounded-b-3xl">
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-3.5 shadow-sm border border-slate-100 dark:border-slate-800 flex flex-col justify-between h-full">
                <div className="flex items-center gap-1.5 mb-2">
                  <div className="w-6 h-6 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
                    <Leaf className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {t('farm_tools.crop_upper', 'CROP')}
                  </span>
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    {displayFarm.crop_name ? translateCrop(displayFarm.crop_name, i18n.language) : t('farm_tools.no_crop_set', 'Crop Not Set')}
                  </p>
                  <div className="mt-1 flex items-center min-h-[20px]">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                      {displayFarm.crop_variety || 'Standard'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-3.5 shadow-sm border border-slate-100 dark:border-slate-800 flex flex-col justify-between h-full">
                <div className="flex items-center gap-1.5 mb-2">
                  <div className="w-6 h-6 rounded-lg bg-sky-500/10 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  </div>
                  <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {t('farm_tools.stage_upper', 'STAGE')}
                  </span>
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    {displayFarm.growth_stage || 'Vegetative'}
                  </p>
                  <div className="mt-1 flex items-center min-h-[20px]">
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200/50 dark:border-emerald-800/50">
                      <Check className="w-2.5 h-2.5" />{t('farm_tools.healthy', 'Healthy')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-3.5 shadow-sm border border-slate-100 dark:border-slate-800 flex flex-col justify-between h-full">
                <div className="flex items-center gap-1.5 mb-2">
                  <div className="w-6 h-6 rounded-lg bg-amber-500/10 flex items-center justify-center shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  </div>
                  <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {t('farm_tools.land_upper', 'LAND')}
                  </span>
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    {displayFarm.farm_size || '1'} {displayFarm.farm_unit || 'Acres'}
                  </p>
                  <div className="mt-1 flex items-center min-h-[20px]">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                      {soilLabel}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Action Row */}
            <div className="flex gap-2.5 p-3.5 pt-0">
              <button
                type="button"
                onClick={() => setActiveTab('field-setup')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-all active:scale-[0.98] cursor-pointer shadow-xs"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{t("auto_te.gps_boundary_4acc19f9fb", "GPS Boundary")}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('crop-lifecycle')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-lime-50 dark:bg-lime-950/40 border border-lime-200/60 dark:border-lime-800/40 text-lime-700 dark:text-lime-300 text-xs font-bold hover:bg-lime-100 dark:hover:bg-lime-900/60 transition-all active:scale-[0.98] cursor-pointer shadow-xs"
              >
                <Leaf className="w-3.5 h-3.5" />
                <span>{t("auto_te.crop_timeline_ee21d97875", "Crop Timeline")}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/upload')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200/60 dark:border-sky-800/40 text-sky-700 dark:text-sky-300 text-xs font-bold hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-all active:scale-[0.98] cursor-pointer shadow-xs"
              >
                <ScanLine className="w-3.5 h-3.5" />
                <span>{t("auto_te.ai_scan_a33bcf890b", "AI Scan")}</span>
              </button>
            </div>
          </motion.div>

          {/* ═══════ THREE-PILLAR LIVE FIELD HEALTH HUD ═══════ */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Pillar 1: Soil Water */}
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-xl shrink-0 text-sky-600 dark:text-sky-400">
                💧
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                  {t("auto_te.soil_water_9be30ba63d", "Soil Water")}
                </span>
                <span className="text-sm font-black text-slate-900 dark:text-white block mt-0.5">
                  68% • {t("auto_te.optimal_cb61fef1e5", "Optimal")}
                </span>
              </div>
            </div>

            {/* Pillar 2: Soil Nutrition */}
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xl shrink-0 text-emerald-600 dark:text-emerald-400">
                💊
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                  {t("auto_te.soil_nutrition_49a9d20657", "Soil Nutrition")}
                </span>
                <span className="text-sm font-black text-slate-900 dark:text-white block mt-0.5">
                  {t("auto_te.balanced_npk_a61b17150a", "Balanced NPK")}
                </span>
              </div>
            </div>

            {/* Pillar 3: Crop Defense */}
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xl shrink-0 text-emerald-600 dark:text-emerald-400">
                🛡️
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                  {t("auto_te.crop_defense_14bf6bff67", "Crop Defense")}
                </span>
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 block mt-0.5">
                  {t("auto_te.low_risk_safe_03f0b9e925", "Low Risk (Safe)")}
                </span>
              </div>
            </div>
          </div>

          {/* ═══════ TODAY'S 3 CRITICAL FIELD ACTIONS (1-Tap Checklist) ═══════ */}
          <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <span className="text-base">⚡</span>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  {t("auto_te.today_s_3_critical_field_t_93580b7a62", "Today's 3 Critical Field Tasks")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('smart-actions')}
                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer flex items-center gap-1"
              >
                <span>{t("auto_te.full_schedule_cc9e8a523a", "Full Schedule →")}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {quickTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => toggleQuickTask(task.id)}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    task.completed
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-400/60 text-emerald-900 dark:text-emerald-200'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:border-emerald-400/40'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-base shrink-0">{task.icon}</span>
                    <span className={`text-xs font-bold leading-tight ${task.completed ? 'line-through opacity-75' : ''}`}>
                      {isTe ? task.titleTe : task.titleEn}
                    </span>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border transition-all ${
                    task.completed
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700'
                  }`}>
                    {task.completed && <Check className="w-3 h-3 stroke-[3]" />}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* ═══════ FOUR INSTANT ACTION BUTTONS (Thumb Dock) ═══════ */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/upload')}
              className="p-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black text-xs shadow-md shadow-emerald-600/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>{t("auto_te.scan_leaf_61326344a5", "Scan Leaf")}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('soil-npk')}
              className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-emerald-400 font-bold text-xs shadow-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <span>💊</span>
              <span>{t("auto_te.npk_calculator_d8cb3b2cb9", "NPK Calculator")}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('farm-khata')}
              className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-emerald-400 font-bold text-xs shadow-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <span>💰</span>
              <span>{t("auto_te.add_expense_48f4ee0d13", "Add Expense")}</span>
            </button>

            <a
              href="tel:18001801551"
              className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-black text-xs shadow-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <span>📞</span>
              <span>{t("auto_te.kisan_call_1800_2bdb8919fe", "Kisan Call 1800")}</span>
            </a>
          </div>
          </div>
        );
      })()}

      {/* ═══════ FIELD MODULES — Thematic 2-Section Responsive Grid with Live Status Badges ═══════ */}
      {activeTab === 'modules' && (
        <div className="space-y-6 pt-1">
          {/* Module: Spray-Weather Radar Card (Delta-T & Optimum Spraying Hours) */}
          <WidgetErrorBoundary name="Spray Weather Radar">
            <SprayWeatherRadarCard
              temperature={28}
              humidity={65}
              windSpeed={8}
              windDeg={85}
              rainProbability={12}
              cropName={cropName || activeFarm?.crop_name || 'Tomato'}
              locationName={activeFarm?.location || activeFarm?.village || 'Guntur, Andhra Pradesh'}
              isTelugu={isTe}
            />
          </WidgetErrorBoundary>

          {/* Section 1: Active Field & Agronomic Operations */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span className="text-base">🌾</span>
                <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  {t('farm_tools.section_agronomy', 'Field Operations & Agronomy')}
                </h3>
              </div>
              <span className="text-[11px] font-bold text-slate-400">
                {AGRONOMIC_MODULES.length} {t('farm_tools.tools_count', 'Tools')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {AGRONOMIC_MODULES.map((mod, idx) => (
                <motion.button
                  key={mod.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: idx * 0.04 }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setActiveTab(mod.id)}
                  className={`p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs hover:shadow-md ${mod.borderHover} transition-all text-left flex flex-col justify-between group cursor-pointer relative overflow-hidden`}
                >
                  <div className="flex items-center justify-between w-full mb-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl shadow-xs shrink-0 ${mod.bg}`}>
                        {mod.icon}
                      </div>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${mod.badgeCls}`}>
                        {mod.badge}
                      </span>
                    </div>
                    <div className="w-7 h-7 rounded-full bg-slate-50 dark:bg-slate-800/80 flex items-center justify-center group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950 transition-colors">
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                  <div>
                    <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors leading-tight">
                      {mod.title}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed font-medium">
                      {mod.subtitle}
                    </p>
                  </div>
                </motion.button>
              ))}
            </div>
          </div>

          {/* Section 2: Farm Commerce, Stock & Support */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span className="text-base">💼</span>
                <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  {t('farm_tools.section_commerce', 'Farm Business, Stock & Subsidies')}
                </h3>
              </div>
              <span className="text-[11px] font-bold text-slate-400">
                {COMMERCE_MODULES.length} {t('farm_tools.tools_count', 'Tools')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {COMMERCE_MODULES.map((mod, idx) => (
                <motion.button
                  key={mod.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: 0.15 + idx * 0.04 }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setActiveTab(mod.id)}
                  className={`p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs hover:shadow-md ${mod.borderHover} transition-all text-left flex flex-col justify-between group cursor-pointer relative overflow-hidden`}
                >
                  <div className="flex items-center justify-between w-full mb-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl shadow-xs shrink-0 ${mod.bg}`}>
                        {mod.icon}
                      </div>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${mod.badgeCls}`}>
                        {mod.badge}
                      </span>
                    </div>
                    <div className="w-7 h-7 rounded-full bg-slate-50 dark:bg-slate-800/80 flex items-center justify-center group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950 transition-colors">
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                  <div>
                    <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors leading-tight">
                      {mod.title}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed font-medium">
                      {mod.subtitle}
                    </p>
                  </div>
                </motion.button>
              ))}
            </div>
          </div>
        </div>
      )}

            {/* ═══════ DRILL: My Fields & Sectors ═══════ */}
      {activeTab === 'my-fields' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-5">
          {/* Farm Portfolio KPI Banner */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <span className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-wider block">
                {t('farm_tools.total_fields', 'Total Fields')}
              </span>
              <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5">
                {farms.length} <span className="text-xs font-bold text-slate-400">{t("auto_te.fields_a4ca5edd20", "Fields")}</span>
              </p>
            </div>
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider block">
                {t('farm_tools.total_acreage', 'Total Cultivated')}
              </span>
              <p className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                {farms.reduce((sum, f) => sum + (parseFloat(f.farm_size ?? f.total_area) || 0), 0).toFixed(1)}{' '}
                <span className="text-xs font-bold text-slate-400">{t("auto_te.acres_038e8e8687", "Acres")}</span>
              </p>
            </div>
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <span className="text-[10px] font-black uppercase text-sky-600 dark:text-sky-400 tracking-wider block">
                {t('farm_tools.primary_crops', 'Active Crops')}
              </span>
              <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5 truncate">
                {Array.from(new Set(farms.map(f => f.crop_name).filter(Boolean))).join(', ') || t('farm_tools.none_set', 'Not Set')}
              </p>
            </div>
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <span className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400 tracking-wider block">
                {t("auto_te.monitoring_423e555c5e", "Monitoring")}
              </span>
              <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white mt-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {t("auto_te.live_monitored_cf3a1e3979", "Live Monitored")}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Sprout className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {t("auto_te.my_registered_fields_a1103a2be1", "My Registered Fields")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('farm_tools.registered_fields_desc', { count: farms.length, defaultValue: `You have ${farms.length} registered field sectors. Tap any field to switch active profile.` })}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingFarmId('new');
                setActiveTab('field-setup');
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer shadow-xs"
            >
              {t('farm_tools.add_new_field', '+ Register New Field Sector')}
            </Button>
          </div>

          {/* List of Registered Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {farms.map((farm) => {
              const isActive = farm.id === activeFarm?.id;
              const farmCropEmoji = {
                'Tomato': '🍅', 'Potato': '🥔', 'Corn': '🌽', 'Rice': '🌾', 'Wheat': '🌾',
                'Cotton': '🧶', 'Chilli': '🌶️', 'Sugarcane': '🎋', 'Soybean': '🫘',
                'Onion': '🧅', 'Grape': '🍇', 'Apple': '🍎', 'Mango': '🥭', 'Banana': '🍌',
                'Citrus': '🍊', 'Strawberry': '🍓', 'Peach': '🍑', 'Cucumber': '🥒'
              }[farm.crop_name] || '🌱';

              return (
                <Card
                  key={farm.id}
                  glass
                  className={`p-4 sm:p-5 relative transition-all duration-200 ${
                    isActive
                      ? 'border-2 border-emerald-500 dark:border-emerald-400 ring-4 ring-emerald-500/10 shadow-md shadow-emerald-500/10'
                      : 'border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-xl flex items-center justify-center shrink-0">
                        {farmCropEmoji}
                      </div>
                      <div>
                        <h3 className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          {farm.farm_name || 'Unnamed Field'}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {farm.village ? `${farm.village}, ` : ''}{farm.district || 'Location pending'}
                        </p>
                      </div>
                    </div>
                    {isActive ? (
                      <Badge variant="glow-emerald" className="text-[11px] font-black shrink-0 px-2.5 py-1">
                        ✓ {t('farm_tools.active_field_badge', 'Active Field')}
                      </Badge>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          if (selectActiveFarm) {
                            await selectActiveFarm(farm.id);
                            setToastMsg(t('farm_tools.switched_active_field', { name: farm.farm_name, defaultValue: `Switched active field to ${farm.farm_name}!` }));
                            setTimeout(() => setToastMsg(''), 3000);
                          }
                        }}
                        className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 px-2.5 py-1 rounded-xl hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
                      >
                        {t('farm_tools.switch_active_btn', 'Switch Active')}
                      </button>
                    )}
                  </div>

                  {/* Field Specs Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/50 dark:border-slate-700/50 text-xs mb-3">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">{t('farm_tools.crop_label', 'Crop')}</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate block">
                        {farm.crop_name || t('farm_tools.no_crop_set', 'Not set')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">{t('farm_tools.stage_label', 'Stage')}</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 truncate block">
                        {farm.growth_stage || 'Vegetative'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">{t('farm_tools.area_label', 'Area')}</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 block">
                        {farm.farm_size ? `${farm.farm_size} ${farm.farm_unit || 'acres'}` : 'Not set'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">{t('farm_tools.soil_label', 'Soil')}</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate block">
                        {farm.soil_type ? getLocalizedSoilName(farm.soil_type, i18n.language) : 'Red Loamy'}
                      </span>
                    </div>
                  </div>

                  {/* Field Health & Vigor Telemetry Badge */}
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/50 dark:border-slate-700/50 text-[11px] mb-2.5">
                    <span className="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300">
                      <Activity className="w-3.5 h-3.5 text-emerald-500" />
                      {t('farm_tools.field_vigor', 'Crop Health Vigor')}
                    </span>
                    <span className="font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                      95% Optimal
                    </span>
                  </div>

                  {/* Field Quick Action Shortcuts */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!isActive && selectActiveFarm) await selectActiveFarm(farm.id);
                          setActiveTab('farm-khata');
                        }}
                        className="py-1.5 px-1.5 rounded-xl text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors text-center"
                        title="Digital Khata"
                      >
                        💰 Khata
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!isActive && selectActiveFarm) await selectActiveFarm(farm.id);
                          setActiveTab('soil-npk');
                        }}
                        className="py-1.5 px-1.5 rounded-xl text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-purple-50 dark:hover:bg-purple-950/40 hover:text-purple-600 dark:hover:text-purple-400 transition-colors text-center"
                        title="Fertilizer NPK"
                      >
                        💊 NPK
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!isActive && selectActiveFarm) await selectActiveFarm(farm.id);
                          setActiveTab('crop-lifecycle');
                        }}
                        className="py-1.5 px-1.5 rounded-xl text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-lime-50 dark:hover:bg-lime-950/40 hover:text-lime-600 dark:hover:text-lime-400 transition-colors text-center"
                        title="Growth Timeline"
                      >
                        🌱 Stages
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/upload?${farm.crop_name ? `crop=${encodeURIComponent(farm.crop_name)}&` : ''}field=${farm.id}`);
                        }}
                        className="py-1.5 px-1.5 rounded-xl text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors text-center shadow-xs flex items-center justify-center gap-1"
                        title="Scan Crop Disease"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Scan</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!isActive && selectActiveFarm) {
                            await selectActiveFarm(farm.id);
                          }
                          setEditingFarmId(farm.id);
                          setActiveTab('field-setup');
                        }}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{t('farm_tools.setup_gps', 'Edit Field & GPS')}</span>
                      </button>
                      {farms.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(t('farm_tools.delete_confirm', { name: farm.farm_name, defaultValue: `Are you sure you want to delete "${farm.farm_name}"?` }))) {
                              try {
                                await deleteFarm(farm.id);
                                setToastMsg(t('farm_tools.field_deleted', 'Field deleted.'));
                                setTimeout(() => setToastMsg(''), 3000);
                              } catch (e) {
                                console.error(e);
                                setErrorMsg('Failed to delete farm');
                              }
                            }
                          }}
                          className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          title={t('farm_tools.delete', 'Delete')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Archived Fields Section (if any) */}
          {archivedFarms && archivedFarms.length > 0 && (
            <div className="mt-6 space-y-3">
              <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Archive className="w-4 h-4" />
                <span>{t('farm_tools.archived_fields', 'Archived Fields')}</span>
                <Badge variant="outline" className="text-[10px]">{archivedFarms.length}</Badge>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {archivedFarms.map((af) => (
                  <div key={af.id} className="p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">{af.farm_name}</span>
                      <span className="text-[11px] text-slate-400">{af.crop_name || 'No crop'} • {af.village || 'No village'}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await unarchiveFarm(af.id);
                          setToastMsg(t('farm_tools.field_restored', 'Field restored!'));
                          setTimeout(() => setToastMsg(''), 3000);
                        } catch (e) {
                          console.error(e);
                        }
                      }}
                    >
                      {t('farm_tools.restore', 'Restore')}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* ═══════ DRILL: Field Setup & Location ═══════ */}
      {activeTab === 'field-setup' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-4">
          {/* Top Field Selector Dropdown Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div>
              <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider block">
                {t('farm_tools.editing_target_field', 'Selected Field to Setup / Edit')}
              </span>
              <h3 className="text-base font-black text-slate-900 dark:text-slate-100 mt-0.5">
                {editingFarmId === 'new' ? t('farm_tools.creating_new_sector', 'Registering New Field Sector') : (farmName || t('farm_tools.active_field_sector', 'Field Sector'))}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={editingFarmId || 'new'}
                onChange={(e) => setEditingFarmId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
              >
                <option value="new">+ {t('farm_tools.add_new_sector_option', 'Register New Sector')}</option>
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.farm_name} ({f.crop_name || 'No Crop'} • {f.farm_size || '1'} {f.farm_unit || 'acres'})
                  </option>
                ))}
              </select>
              {editingFarmId !== 'new' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditingFarmId('new')}
                  className="shrink-0 text-xs"
                >
                  + {t('farm_tools.new_btn', 'New Field')}
                </Button>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveFarm} className="space-y-5">
            <Card glass className="p-3.5 sm:p-5 space-y-5 w-full max-w-full min-w-0 overflow-hidden">
              <div className="flex items-center gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-3">
                <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Sprout className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {t("auto_te.farm_details_gps_setup_a4a4d3b015", "Farm Details & GPS Setup")}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t("auto_te.set_farm_details_cultivate_a80e6702ad", "Set farm details, cultivated crop, stage, soil type, and precise GPS boundary.")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input label={t("auto_te.farm_field_name_c68d0ce9ab", "Farm / Field Name")} placeholder={t("auto_te.e_g_my_north_field_0570370c85", "e.g. My North Field")} value={farmName} onChange={(e) => setFarmName(e.target.value)} required />
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Input label={t('farm_page.info.total_area', 'Total Farm Area')} type="number" placeholder="e.g. 2.5" value={farmSize} onChange={(e) => setFarmSize(e.target.value)} />
                    <Select label={t('farm_page.info.area_unit', 'Area Unit')} value={farmUnit} onChange={(e) => setFarmUnit(e.target.value)}
                      options={[
                        { value: 'acres', label: t('farm_page.info.units.acres', 'Acres') },
                        { value: 'hectares', label: t('farm_page.info.units.hectares', 'Hectares') },
                        { value: 'cents', label: t('farm_page.info.units.cents', 'Cents') }
                      ]} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-white/40">{t("farm_tools.quick_select", "Quick select:")}</span>
                    {[
                      { val: '0.5', label: t('farm_tools.acre_0_5', '0.5 Acre') },
                      { val: '1.0', label: t('farm_tools.acre_1', '1 Acre') },
                      { val: '2.0', label: t('farm_tools.acre_2', '2 Acres') },
                      { val: '3.0', label: t('farm_tools.acre_3', '3 Acres') },
                      { val: '5.0', label: t('farm_tools.acre_5', '5 Acres') },
                      { val: '10.0', label: t('farm_tools.acre_10', '10 Acres') }
                    ].map((preset) => (
                      <button key={preset.val} type="button" onClick={() => { setFarmSize(preset.val); setFarmUnit('acres'); }}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all ${
                          String(farmSize) === preset.val && farmUnit === 'acres'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-white/70 border-slate-200 dark:border-white/10 hover:border-emerald-500 hover:text-emerald-600'
                        }`}>
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Crop & Agronomic Growth Stage Selector */}
              <div className="rounded-2xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Sprout className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                      {t('farm_page.crop_agronomy_title', 'Crop Selection & Growth Stage')}
                    </h3>
                  </div>
                  {cropName && (
                    <Badge variant="glow-emerald" className="text-xs font-bold">
                      {cropName} • {growthStage || 'Vegetative'}
                    </Badge>
                  )}
                </div>

                {/* Common Regional Crops Grid */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {t('farm_page.select_crop_label', 'Select Crop Cultivated in this Field')} <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {INDIAN_CROPS_LIST.map((crop) => {
                      const isSelected = cropName?.toLowerCase() === crop.id.toLowerCase();
                      return (
                        <button
                          key={crop.id}
                          type="button"
                          onClick={() => setCropName(crop.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm font-black'
                              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                          }`}
                        >
                          <span className="text-lg">{crop.emoji}</span>
                          <span className="text-xs font-bold truncate">{crop.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Crop & Variety */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <Input
                    label={t('farm_page.crop_name_manual', 'Crop Name (or specify other crop)')}
                    placeholder="e.g. Mustard, Turmeric, Papaya, Sunflower"
                    value={cropName}
                    onChange={(e) => setCropName(e.target.value)}
                  />
                  <Input
                    label={t('farm_page.crop_variety', 'Crop Variety / Hybrid Name')}
                    placeholder="e.g. Sona Masoori, BT-Cotton 2, Hybrid 108"
                    value={cropVariety}
                    onChange={(e) => setCropVariety(e.target.value)}
                  />
                </div>

                {/* 5-Stage Growth Stage Visual Cards */}
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {t('farm_page.crop_stage_label', 'What is the Current Stage of Your Crop?')} <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    {CROP_STAGES.map((stage) => {
                      const isSelected = (growthStage || 'Vegetative').toLowerCase() === stage.id.toLowerCase();
                      return (
                        <button
                          key={stage.id}
                          type="button"
                          onClick={() => setGrowthStage(stage.id)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                            isSelected
                              ? 'bg-white dark:bg-slate-900 border-emerald-500 ring-2 ring-emerald-500/30 shadow-md'
                              : 'bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xl">{stage.icon}</span>
                            {isSelected ? (
                              <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px]">✓</span>
                            ) : (
                              <span className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-700" />
                            )}
                          </div>
                          <div>
                            <p className={`text-xs font-black ${isSelected ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200'}`}>
                              {currentLang === 'te' ? stage.labelTe : stage.labelEn}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2 leading-tight">
                              {currentLang === 'te' ? stage.descTe : stage.descEn}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Planting Date & Calculated Age Helper */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <Input
                    label={t('farm_page.planting_date_label', 'Planting / Sowing Date')}
                    type="date"
                    value={plantingDate}
                    onChange={(e) => setPlantingDate(e.target.value)}
                  />
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        {t('farm_page.days_since_planting', 'Days Since Sowing')}
                      </span>
                      <strong className="text-base font-black text-emerald-600 dark:text-emerald-400">
                        {calculatedDaysOld} {t('farm_page.days_count', 'Days Old')}
                      </strong>
                    </div>
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-lg">
                      {growthStage || 'Vegetative'}
                    </span>
                  </div>
                </div>
              </div>

              {/* India Location Selector */}
              <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/40 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 space-y-4">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider">
                    {t('farm_page.info.india_location', 'Farm Location (India)')}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{t('farm_page.info.state', 'State / UT')} <span className="text-rose-500">*</span></label>
                    <select value={state} onChange={(e) => {
                      const newState = e.target.value;
                      setState(newState);
                      setDistrict('');
                      setMandal('');
                      if (newState) {
                        const [sLat, sLng] = getCoordinatesForLocation(newState, '');
                        setLatitude(sLat.toFixed(6));
                        setLongitude(sLng.toFixed(6));
                      }
                    }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all" required>
                      <option value="">{t('farm_page.info.select_state', '-- Select State / UT --')}</option>
                      {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{t('farm_page.info.district', 'District')} <span className="text-rose-500">*</span></label>
                    <select value={district} onChange={(e) => {
                      const newDist = e.target.value;
                      setDistrict(newDist);
                      setMandal('');
                      if (newDist) {
                        const [dLat, dLng] = getCoordinatesForLocation(state, newDist);
                        setLatitude(dLat.toFixed(6));
                        setLongitude(dLng.toFixed(6));
                      }
                    }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50" disabled={!state} required>
                      <option value="">{state ? t('farm_page.info.select_district', '-- Select District --') : t('farm_page.info.select_state_first', '-- Select State first --')}</option>
                      {availableDistricts.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{t('farm_page.info.mandal', 'Mandal / Taluka')}</label>
                    <select value={mandal} onChange={async (e) => {
                      const newMandal = e.target.value;
                      setMandal(newMandal);
                      setVillage('');
                      setCustomVillage(false);
                      if (newMandal) {
                        const coords = await geocodeLocationAsync(state, district, newMandal, '');
                        if (coords && coords.length === 2) {
                          setLatitude(coords[0].toFixed(6));
                          setLongitude(coords[1].toFixed(6));
                        }
                      }
                    }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50" disabled={!district}>
                      <option value="">{district ? t('farm_page.info.select_mandal', '-- Select Mandal --') : t('farm_page.info.select_district_first', '-- Select District first --')}</option>
                      {availableMandals.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{t('farm_page.info.village', 'Village / Town')}</label>
                    <select value={village} onChange={async (e) => {
                      const newVillage = e.target.value;
                      setVillage(newVillage);
                      if (newVillage) {
                        const coords = await geocodeLocationAsync(state, district, mandal, newVillage);
                        if (coords && coords.length === 2) {
                          setLatitude(coords[0].toFixed(6));
                          setLongitude(coords[1].toFixed(6));
                        }
                      }
                    }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50" disabled={!mandal}>
                      <option value="">{!mandal ? t('farm_page.info.select_mandal_first', '-- Select Mandal first --') : availableVillages.length > 0 ? t('farm_page.info.select_village', '-- Select Village --') : t('farm_page.info.select_village_sector', '-- Select Village / Sector --')}</option>
                      {availableVillages.map(v => <option key={v} value={v}>{v}</option>)}
                      {availableVillages.length === 0 && mandal && (
                        <>
                          <option value={`${mandal} Central Village`}>{mandal} Central Village</option>
                          <option value={`${mandal} North Sector`}>{mandal} North Sector</option>
                          <option value={`${mandal} South Sector`}>{mandal} South Sector</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>
                {(state || district || mandal || village) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{t('farm_page.info.selected', 'Selected:')}</span>
                    {village && <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold rounded-full">{village}</span>}
                    {mandal && <span className="px-2 py-0.5 bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[11px] font-semibold rounded-full">{mandal}</span>}
                    {district && <span className="px-2 py-0.5 bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 text-[11px] font-semibold rounded-full">{district}</span>}
                    {state && <span className="px-2 py-0.5 bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[11px] font-semibold rounded-full">{state}</span>}
                    {(village || mandal) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md ml-auto">
                        <Check className="w-3 h-3" />
                        {t('farm_tools.map_auto_centered', { location: village || mandal, defaultValue: `Map auto-centered on ${village || mandal}` })}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* GPS Coordinates */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <button type="button" onClick={handleFetchGeolocation} disabled={geoLoading}
                  className="w-full p-4 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 text-white shadow-md flex items-center justify-between transition-all transform active:scale-[0.99] group text-left cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-white/20 rounded-xl">
                      <Navigation className={`w-5 h-5 ${geoLoading ? 'animate-spin' : 'group-hover:translate-x-0.5 transition-transform'}`} />
                    </div>
                    <div>
                      <p className="text-sm font-black">{t("farm_tools.capture_gps_btn", "📍 Capture My Current Field GPS")}</p>
                      <p className="text-xs text-white/80">{t("farm_tools.capture_gps_desc", "Automatically fetches GPS from your device")}</p>
                    </div>
                  </div>
                </button>
                {latitude && longitude && (
                  <div className="flex items-center gap-2 p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-700 dark:text-emerald-400 text-xs font-bold">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{t('farm_tools.coordinates_display', { lat: latitude, lng: longitude, defaultValue: `Coordinates: ${latitude}° N, ${longitude}° E` })}</span>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <Input label={t('farm_page.info.latitude', 'Latitude (°N)')} placeholder="e.g. 16.5062" value={latitude} onChange={(e) => setLatitude(e.target.value)} />
                  <Input label={t('farm_page.info.longitude', 'Longitude (°E)')} placeholder="e.g. 80.6480" value={longitude} onChange={(e) => setLongitude(e.target.value)} />
                </div>
              </div>

              {/* Regional Soil Selection */}
              <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-400"><Layers className="w-4 h-4" /></div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                      {t('farm_tools.soil_type_heading', `Regional Soil Classification (${state || 'India'})`)}
                    </h3>
                  </div>
                  <span className="self-start sm:self-auto text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-amber-200/80 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200">{state || 'India'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                  {getSoilOptions(state, i18n.language).map((soil) => {
                    const isSelected = soilType === soil.value;
                    const dbSoil = SOIL_TYPES_DATABASE[soil.value];
                    return (
                      <button key={soil.value} type="button" onClick={() => setSoilType(soil.value)}
                        className={`p-3.5 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer ${
                          isSelected ? 'bg-white dark:bg-slate-900 border-emerald-500 ring-2 ring-emerald-500/30 shadow-md' : 'bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-amber-400'
                        }`}>
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className={`text-xs font-black ${isSelected ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-800 dark:text-slate-200'}`}>{soil.label}</span>
                            {isSelected ? (
                              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs"><Check className="w-3 h-3 stroke-[3]" /></span>
                            ) : (
                              <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700" />
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 mb-2">
                            <span className="flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 px-1.5 py-0.5 rounded-md">
                              <Droplets className="w-3 h-3" />
                              {t('farm_tools.water_retention', { days: soil.waterRetentionDays, defaultValue: `Retention: ~${soil.waterRetentionDays} Days` })}
                            </span>
                            <span className="text-[10px] font-medium">{dbSoil?.drainage}</span>
                          </div>
                        </div>
                        {soil.bestCrops?.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-1">
                            <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-tight">{t("farm_tools.best_for_crops", "Best for:")}</span>
                            {soil.bestCrops.slice(0, 3).map((crop) => (
                              <span key={crop} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">{translateCrop(crop, i18n.language)}</span>
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Irrigation & Water */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Select label={t('farm_page.info.irrigation_method', 'Irrigation Method')} value={irrigationMethod} onChange={(e) => setIrrigationMethod(e.target.value)}
                  options={[
                    { value: 'Drip', label: t('farm_page.info.irrigation.drip', 'Drip Irrigation') },
                    { value: 'Sprinkler', label: t('farm_page.info.irrigation.sprinkler', 'Sprinkler System') },
                    { value: 'Flood', label: t('farm_page.info.irrigation.flood', 'Flood / Furrow') },
                    { value: 'Manual', label: t('farm_page.info.irrigation.manual', 'Manual Watering') }
                  ]} />
                <Select label={t('farm_page.info.water_source', 'Water Source')} value={waterSource} onChange={(e) => setWaterSource(e.target.value)}
                  options={[
                    { value: 'Borewell', label: t('farm_page.info.water.borewell', 'Borewell') },
                    { value: 'Canal', label: t('farm_page.info.water.canal', 'Canal') },
                    { value: 'Rain Water', label: t('farm_page.info.water.rain', 'Rain Water Tank') },
                    { value: 'River', label: t('farm_page.info.water.river', 'River / Reservoir') }
                  ]} />
              </div>

              {/* Water Efficiency & Soil Health Agronomic Insights Card */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-cyan-500/10 border border-emerald-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-emerald-800 dark:text-emerald-400 tracking-wider flex items-center gap-1.5">
                    <Droplets className="w-4 h-4" />
                    Hydrology & Irrigation Efficiency
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                    {irrigationMethod === 'Drip' ? '92% High Efficiency' : irrigationMethod === 'Sprinkler' ? '75% Medium Efficiency' : '45% Standard Furrow'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-emerald-500/15">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Water Savings</span>
                    <strong className="text-slate-800 dark:text-slate-100 font-black">
                      {irrigationMethod === 'Drip' ? 'Saves up to 60% Water' : irrigationMethod === 'Sprinkler' ? 'Saves ~30% Water' : 'Standard Field Loss'}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-emerald-500/15">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Foliar Wetness Risk</span>
                    <strong className="text-slate-800 dark:text-slate-100 font-black">
                      {irrigationMethod === 'Drip' ? 'Zero Splash (Fungal Safe)' : irrigationMethod === 'Sprinkler' ? 'Moderate (Spray Early)' : 'High Soil Humidity'}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-emerald-500/15">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Fertigation Ready</span>
                    <strong className="text-slate-800 dark:text-slate-100 font-black">
                      {irrigationMethod === 'Drip' ? 'Venturi / Drip Ready' : 'Direct Soil Placement'}
                    </strong>
                  </div>
                </div>
              </div>
            </Card>

            <div className="flex justify-end pt-1">
              <Button type="submit" isLoading={loading} leftIcon={<Save className="w-4 h-4" />}>
                {t('farm_page.save_changes', 'Save All Changes')}
              </Button>
            </div>
          </form>
        </motion.div>
      )}




      {/* ═══════ DRILL: Crop Lifecycle & Spray Calendar ═══════ */}
      {activeTab === 'crop-lifecycle' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-6">
          <CropGrowthTimeline
            farmId={activeFarm?.id || activeFarm?._id || farms?.[0]?.id || farms?.[0]?._id}
            farmName={farmName || activeFarm?.farm_name || 'My Farm'}
            cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            plantingDate={plantingDate || '2026-08-15'}
            acreage={parseFloat(farmSize) || 2.0}
            village={village || activeFarm?.village || 'Pasupugallu'}
            onClose={() => setActiveTab('modules')}
          />

          <div id="harvest-season-section">
            <HarvestSeasonManager
              farmId={activeFarm?.id || activeFarm?._id || farms?.[0]?.id || farms?.[0]?._id}
              farmName={farmName || activeFarm?.farm_name || 'My Farm'}
              cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
              farmSize={parseFloat(farmSize) || parseFloat(activeFarm?.farm_size) || 1.0}
              onSeasonChanged={fetchFarmData}
            />
          </div>

          <form onSubmit={handleSaveFarm} className="space-y-5">
            <Card glass className="p-5 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-3">
                <div className="p-2.5 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <Droplets className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {t('farm_tools.crop_editor_title', 'Crop Stage & Sowing Date Settings')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('farm_tools.crop_editor_desc', 'Specify active crop type, growth stage, and planting date.')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Select
                  label={t('farm_page.crop.primary_crop', 'Primary Crop')}
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  options={[
                    { value: 'Tomato', label: `🍅 ${translateCrop('Tomato', i18n.language)}` },
                    { value: 'Potato', label: `🥔 ${translateCrop('Potato', i18n.language)}` },
                    { value: 'Corn', label: `🌽 ${translateCrop('Corn', i18n.language)}` },
                    { value: 'Rice', label: `🌾 ${translateCrop('Rice', i18n.language)}` },
                    { value: 'Wheat', label: `🌾 ${translateCrop('Wheat', i18n.language)}` },
                    { value: 'Cotton', label: `🧶 ${translateCrop('Cotton', i18n.language)}` },
                    { value: 'Chilli', label: `🌶️ ${translateCrop('Chilli', i18n.language)}` },
                    { value: 'Sugarcane', label: `🎋 ${translateCrop('Sugarcane', i18n.language)}` },
                    { value: 'Soybean', label: `🫘 ${translateCrop('Soybean', i18n.language)}` },
                    { value: 'Onion', label: `🧅 ${translateCrop('Onion', i18n.language)}` },
                    { value: 'Grape', label: `🍇 ${translateCrop('Grape', i18n.language)}` },
                    { value: 'Apple', label: `🍎 ${translateCrop('Apple', i18n.language)}` },
                    { value: 'Mango', label: `🥭 ${translateCrop('Mango', i18n.language)}` },
                    { value: 'Banana', label: `🍌 ${translateCrop('Banana', i18n.language)}` },
                    { value: 'Citrus', label: `🍊 ${translateCrop('Citrus', i18n.language)}` },
                    { value: 'Strawberry', label: `🍓 ${translateCrop('Strawberry', i18n.language)}` },
                    { value: 'Peach', label: `🍑 ${translateCrop('Peach', i18n.language)}` },
                    { value: 'Cucumber', label: `🥒 ${translateCrop('Cucumber', i18n.language)}` }
                  ]}
                />
                <Input label={t('farm_page.crop.variety', 'Crop Variety / Hybrid')} placeholder={t('farm_page.crop.variety_placeholder', 'e.g. Arka Rakshak / Hybrid 88')} value={cropVariety} onChange={(e) => setCropVariety(e.target.value)} />
                <Select
                  label={t('farm_page.crop.growth_stage', 'Current Growth Stage')}
                  value={growthStage}
                  onChange={(e) => setGrowthStage(e.target.value)}
                  options={[
                    { value: 'Nursery', label: t('farm_page.crop.stages.nursery', 'Nursery / Seedling') },
                    { value: 'Vegetative', label: t('farm_page.crop.stages.vegetative', 'Vegetative Growth') },
                    { value: 'Flowering', label: t('farm_page.crop.stages.flowering', 'Flowering & Budding') },
                    { value: 'Fruiting', label: t('farm_page.crop.stages.fruiting', 'Fruiting & Maturation') },
                    { value: 'Harvesting', label: t('farm_page.crop.stages.harvesting', 'Harvesting Phase') }
                  ]}
                />
                <Input label={t('farm_page.crop.planting_date', 'Planting / Sowing Date')} type="date" value={plantingDate} onChange={(e) => setPlantingDate(e.target.value)} />
              </div>
            </Card>

            <div className="flex justify-end pt-1">
              <Button type="submit" isLoading={loading} leftIcon={<Save className="w-4 h-4" />}>
                {t('farm_page.save_changes', 'Save All Changes')}
              </Button>
            </div>
          </form>
        </motion.div>
      )}

            {/* ═══════ DRILL: Smart Farmer Action Center ═══════ */}
      {activeTab === 'smart-actions' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-4">
          <WidgetErrorBoundary name="Spray Weather Radar">
            <SprayWeatherRadarCard
              temperature={28}
              humidity={65}
              windSpeed={8}
              windDeg={85}
              rainProbability={12}
              cropName={cropName || activeFarm?.crop_name || 'Tomato'}
              locationName={activeFarm?.location || activeFarm?.village || 'Guntur, Andhra Pradesh'}
              isTelugu={isTe}
            />
          </WidgetErrorBoundary>
          <WidgetErrorBoundary name="Field Actions">
            <SmartFarmerActionCenter
              farmId={activeFarm?.id || activeFarm?._id || farms?.[0]?.id || farms?.[0]?._id}
              onActionComplete={fetchFarmData}
            />
          </WidgetErrorBoundary>
        </motion.div>
      )}

      {/* ═══════ DRILL: B24 Harvest & Season Management ═══════ */}
      {activeTab === 'harvest-season' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-6">
          <HarvestSeasonManager
            farmId={activeFarm?.id || activeFarm?._id || farms?.[0]?.id || farms?.[0]?._id}
            farmName={farmName || activeFarm?.farm_name || 'My Farm'}
            cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            farmSize={parseFloat(farmSize) || parseFloat(activeFarm?.farm_size) || 1.0}
            onSeasonChanged={fetchFarmData}
          />
        </motion.div>
      )}

      {/* ═══════ DRILL: Digital Farm Khata & Passbook ═══════ */}
      {activeTab === 'farm-khata' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-4">
          <DigitalFarmKhata
            farmId={activeFarm?.id || activeFarm?._id || farms?.[0]?.id || farms?.[0]?._id}
            farmName={farmName || activeFarm?.farm_name || 'My Farm'}
            acreage={parseFloat(farmSize) || 2.0}
            cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            village={village || activeFarm?.village || 'Pasupugallu'}
            onClose={() => setActiveTab('modules')}
          />
        </motion.div>
      )}

      {/* ═══════ DRILL: Smart Farm Inventory Manager ═══════ */}
      {activeTab === 'farm-inventory' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-4">
          <FarmInventoryManager
            farmId={activeFarm?.id || activeFarm?._id || farms?.[0]?.id || farms?.[0]?._id}
            farmName={farmName || activeFarm?.farm_name || 'My Farm'}
            cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            onClose={() => setActiveTab('modules')}
            onNavigateKhata={() => setActiveTab('farm-khata')}
          />
        </motion.div>
      )}

      {/* ═══════ DRILL: Government Scheme & Subsidy Navigator ═══════ */}
      {activeTab === 'government-schemes' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-4">
          <GovernmentSchemeNavigator
            farmName={farmName || activeFarm?.farm_name || 'My Farm'}
            acreage={parseFloat(farmSize) || 2.0}
            cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            district={district || activeFarm?.district || 'Prakasam'}
            village={village || activeFarm?.village || 'Pasupugallu'}
            onClose={() => setActiveTab('modules')}
          />
        </motion.div>
      )}

      {/* ═══════ DRILL: WhatsApp Bot Photo Diagnosis ═══════ */}
      {activeTab === 'whatsapp-diagnosis' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-4">
          <WhatsAppDiagnosisHub
            farmName={farmName || activeFarm?.farm_name || 'My Farm'}
            village={village || activeFarm?.village || 'Pasupugallu'}
            cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            onClose={() => setActiveTab('modules')}
          />
        </motion.div>
      )}

      {/* ═══════ DRILL: Soil Health & NPK Calculator ═══════ */}
      {activeTab === 'soil-npk' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-4">
          <SoilNPKCalculatorModal
            isOpen={true}
            embedded={true}
            onClose={() => setActiveTab('modules')}
            initialCrop={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            initialAcres={parseFloat(farmSize) || 2.0}
          />
        </motion.div>
      )}

      {/* ═══════ DRILL: Smart Irrigation & Weather Intelligence ═══════ */}
      {activeTab === 'farm-intelligence' && (
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="space-y-6">
          <SmartIrrigationScheduler
            farmId={activeFarm?.id || activeFarm?._id || farms?.[0]?.id || farms?.[0]?._id}
            farmName={farmName || activeFarm?.farm_name || 'My Farm'}
            acreage={parseFloat(farmSize) || 2.0}
            cropName={cropName || activeFarm?.crop_name || activeFarm?.crop_type || ''}
            growthStage={growthStage || activeFarm?.growth_stage || 'Vegetative'}
            latitude={latitude || activeFarm?.latitude || 15.8020}
            longitude={longitude || activeFarm?.longitude || 79.8050}
            district={district || activeFarm?.district || 'Prakasam'}
            mandal={mandal || activeFarm?.mandal || 'Mundlamuru'}
            village={village || activeFarm?.village || 'Pasupugallu'}
            onClose={() => setActiveTab('modules')}
          />

          <div className="pt-2">
            <FarmRoutineWidget />
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default FarmPage;
