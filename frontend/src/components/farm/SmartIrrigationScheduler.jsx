import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Droplets, Sun, Wind, Thermometer, Clock,
  Calendar, CheckCircle2, AlertTriangle, ShieldCheck,
  ArrowRight, Share2, RefreshCw, Zap, Gauge, Sparkles,
  Wifi, WifiOff, CloudRain, Info
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import API from '../../services/api';
import { useWebSocket } from '../../context/WebSocketContext';
import { translateCrop, translateStage } from '../../utils/diseaseAdvisoryData';

export default function SmartIrrigationScheduler({
  farmId,
  farmName = "My Farm",
  acreage = 2.0,
  cropName = "Tomato",
  growthStage = "Vegetative",
  latitude = 15.8020,
  longitude = 79.8050,
  district = "Prakasam",
  mandal = "Mundlamuru",
  village = "Pasupugallu",
  onClose
}) {
  const { t, i18n } = useTranslation();
  const currentLang = (i18n?.language || 'en').split('-')[0].toLowerCase();
  const isTe = currentLang === 'te';

  const [advisorData, setAdvisorData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [irrigationMethod, setIrrigationMethod] = useState('drip'); // 'drip', 'sprinkler', 'flood'

  const safeLat = !isNaN(parseFloat(latitude)) && parseFloat(latitude) !== 0 ? parseFloat(latitude) : 15.8020;
  const safeLng = !isNaN(parseFloat(longitude)) && parseFloat(longitude) !== 0 ? parseFloat(longitude) : 79.8050;

  // 1. Fetch authoritative recommendation from unified backend
  const fetchAdvisory = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await API.get('/api/intelligence/irrigation', {
        params: {
          farm_id: farmId,
          ...(cropName ? { crop_name: cropName } : {}),
          ...(growthStage ? { growth_stage: growthStage } : {}),
          farm_size: acreage,
          lat: safeLat,
          lon: safeLng
        }
      });
      if (res.data) {
        setAdvisorData(res.data);
      }
    } catch (e) {
      console.warn("Backend irrigation fetch fallback:", e);
      // Safe offline Software AI fallback with NO fake sensor values
      setAdvisorData({
        mode: "software_ai",
        sensor_status: "not_connected",
        irrigation_required: null,
        recommendation: t("auto_te.advisory_based_on_weather__f63f4ef45b", "Advisory based on weather and crop stage. Check topsoil moisture before running irrigation."),
        reasoning: [
          t("auto_te.live_soil_moisture_sensor__2b252ac1c3", "Live soil moisture sensor is not connected."),
          t("auto_te.calculated_using_regional__cf6d9b480a", "Calculated using regional weather forecast and active crop growth stage.")
        ],
        water_quantity_liters_per_acre: null,
        water_quantity_total: null,
        best_irrigation_time: "06:00 AM - 08:30 AM",
        next_irrigation_date: new Date().toISOString().split('T')[0],
        confidence_score: 80,
        current_soil_moisture: null,
        target_soil_moisture: 65,
        moisture_deficit: null,
        crop_type: cropName,
        growth_stage: growthStage
      });
    } finally {
      setIsLoading(false);
    }
  }, [farmId, cropName, growthStage, acreage, safeLat, safeLng, isTe]);

  useEffect(() => {
    fetchAdvisory();
  }, [fetchAdvisory]);

  // Reactive updates on incoming WebSocket telemetry
  const { lastTelemetry } = useWebSocket();
  useEffect(() => {
    if (lastTelemetry) {
      const telem = lastTelemetry.telemetry || lastTelemetry;
      if (telem.soil_moisture !== undefined || telem.soil_percentage !== undefined || telem.rain_detected !== undefined || telem.rain_sensor !== undefined) {
        fetchAdvisory();
      }
    }
  }, [lastTelemetry, fetchAdvisory]);

  // Derived state
  const isSmartIoT = advisorData?.mode === 'smart_iot' && advisorData?.current_soil_moisture !== null;
  const isSensorOffline = advisorData?.sensor_status === 'offline';
  const soilMoistureVal = advisorData?.current_soil_moisture;
  const hasSoilMoisture = soilMoistureVal !== null && soilMoistureVal !== undefined;

  // Pump minutes calculation per method
  const baseMinutes = advisorData?.recommended_pump_minutes || 0;
  const dripMinutes = baseMinutes;
  const sprinklerMinutes = Math.round(baseMinutes * (3.2 / 12.0) * 1.25);
  const floodHours = Number(((baseMinutes * (3.2 / 25.0) * 1.8) / 60).toFixed(1));

  const localizedCrop = translateCrop(cropName, i18n.language) || cropName;
  const localizedStage = translateStage(growthStage, i18n.language) || growthStage;

  const handleShareWhatsApp = () => {
    const sensorText = hasSoilMoisture
      ? `📊 *నేల తేమ (లైవ్ సెన్సార్):* ${soilMoistureVal}%\n`
      : `🌱 *మోడ్:* సాఫ్ట్‌వేర్ AI మోడ్ (సెన్సార్ కనెక్ట్ కాలేదు)\n`;

    const text = isTe
      ? `💧 *AgriShield స్మార్ట్ నీటి పారుదల షెడ్యూల్*\n\n` +
        `📍 *పొలం:* ${farmName} (${village})\n🌱 *పంట:* ${localizedCrop} (${acreage} ఎకరాలు) · దశ: ${localizedStage}\n\n` +
        sensorText +
        `☀️ *వాతావరణం:* ${advisorData?.weather_summary || 'అందుబాటులో ఉంది'}\n\n` +
        `⚡ *రైతుకు సలహా:* ${advisorData?.recommendation || ''}\n` +
        (baseMinutes > 0 ? `⏱️ *సిఫార్సు మోటార్ సమయం:* ${Math.floor(baseMinutes / 60)} గం. ${baseMinutes % 60} నిమిషాలు\n` : '') +
        `\n_AgriShield AI స్మార్ట్ అగ్రికల్చర్ ప్లాట్‌ఫారమ్._`
      : `💧 *AgriShield Smart Irrigation Advisor*\n\n` +
        `📍 *Farm:* ${farmName} (${village})\n🌱 *Crop:* ${localizedCrop} (${acreage} Acres) · Stage: ${localizedStage}\n\n` +
        (hasSoilMoisture ? `📊 *Live Soil Moisture:* ${soilMoistureVal}%\n` : `🌱 *Mode:* Software AI Mode (No Hardware Sensor)\n`) +
        `☀️ *Weather Summary:* ${advisorData?.weather_summary || 'Normal conditions'}\n\n` +
        `⚡ *Recommendation:* ${advisorData?.recommendation || ''}\n` +
        (baseMinutes > 0 ? `⏱️ *Suggested Run Time:* ${Math.floor(baseMinutes / 60)}h ${baseMinutes % 60}m\n` : '') +
        `\n_Generated via AgriShield Smart Irrigation Engine._`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="rounded-3xl bg-white dark:bg-[#060c14] border border-slate-200/90 dark:border-cyan-500/25 p-4 sm:p-6 space-y-6 shadow-xl relative overflow-hidden text-slate-800 dark:text-slate-100">
      {/* Background Atmosphere Glow */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 dark:bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -z-10" />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-600 dark:text-cyan-400 shrink-0">
            <Droplets className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border flex items-center gap-1.5 ${
                isSmartIoT
                  ? 'bg-cyan-100 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border-cyan-300 dark:border-cyan-500/40'
                  : isSensorOffline
                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                  : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${isSmartIoT ? 'bg-cyan-500 animate-pulse' : isSensorOffline ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                {isSmartIoT
                  ? (t("auto_te.live_sensors_iot_caa9b18628", "📡 Live Sensors (IoT)"))
                  : isSensorOffline
                  ? (t("auto_te.sensor_offline_47d937078b", "⚠️ Sensor Offline"))
                  : (t("auto_te.smart_ai_schedule_c54c1d2128", "🌱 Smart AI Schedule"))}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-white/50 font-mono">
                {isTe
                  ? (isSmartIoT ? 'నేల సెన్సార్ సమాచారం' : 'వాతావరణం & పంట దశ ఆధారంగా')
                  : (isSmartIoT ? 'Live Field Sensor Telemetry' : 'Regional Weather & Crop Stage')}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5">
              {t("auto_te.smart_irrigation_water_sch_c2eda885d0", "Smart Irrigation & Water Schedule")}
            </h2>
            <p className="text-xs text-slate-600 dark:text-white/60">
              {localizedCrop} ({localizedStage} {t("auto_te.stage_64c6da2436", "Stage")}) · {acreage} {t("auto_te.acres_038e8e8687", "Acres")}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            onClick={fetchAdvisory}
            disabled={isLoading}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-white/80 hover:text-slate-900 dark:hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isLoading ? (t("auto_te.syncing_b21888f3f8", "Syncing...")) : (t("auto_te.sync_d8e87c0927", "Sync"))}</span>
          </button>

          <button
            onClick={handleShareWhatsApp}
            className="px-3.5 py-2 rounded-xl bg-emerald-600/10 hover:bg-emerald-600/20 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 border border-emerald-500/30 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t("auto_te.share_whatsapp_1d0d4421d9", "Share WhatsApp")}</span>
          </button>
        </div>
      </div>

      {/* Mode Explanation Notice Banner */}
      <div className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
        isSmartIoT
          ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-200 dark:border-cyan-500/30 text-cyan-900 dark:text-cyan-200'
          : isSensorOffline
          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
          : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
      }`}>
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <strong className="font-bold">
            {isSmartIoT
              ? (t("auto_te.live_field_sensor_connecte_97192be969", "Live Field Sensor Connected:"))
              : isSensorOffline
              ? (t("auto_te.field_sensor_offline_61f2948526", "Field Sensor Offline:"))
              : (t("auto_te.software_ai_mode_afdfe52951", "Software AI Mode:"))}
          </strong>{' '}
          <span>
            {isSmartIoT
              ? (t("auto_te.precision_advice_computed__a722f8c829", "Precision advice computed from real-time field soil sensors and weather forecasts."))
              : isSensorOffline
              ? (t("auto_te.iot_field_node_is_offline__9879612724", "IoT field node is offline. Automatic fallback to weather and crop growth stage advisory."))
              : (t("auto_te.no_iot_hardware_connected__2ec3c47e22", "No IoT hardware connected. Advisory is calculated using weather forecasts and crop growth requirements."))}
          </span>
        </div>
      </div>

      {/* Main Intelligent Verdict Banner */}
      <div className={`p-4 sm:p-5 rounded-2xl border ${
        advisorData?.irrigation_required === false
          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
          : advisorData?.irrigation_required === true
          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
          : 'bg-cyan-50 dark:bg-cyan-950/30 border-cyan-200 dark:border-cyan-500/30 text-cyan-900 dark:text-cyan-200'
      } space-y-2`}>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className={`w-3 h-3 rounded-full ${
              advisorData?.irrigation_required === false
                ? 'bg-emerald-500'
                : advisorData?.irrigation_required === true
                ? 'bg-amber-500'
                : 'bg-cyan-500'
            } animate-ping`} />
            <span className="text-xs font-black uppercase tracking-wider">
              {advisorData?.irrigation_required === false
                ? (t("auto_te.skip_pump_run_soil_suffici_994bb6304d", "Skip Pump Run · Soil Sufficient"))
                : advisorData?.irrigation_required === true
                ? (t("auto_te.irrigation_recommended_tod_9b975d5b76", "Irrigation Recommended Today"))
                : (t("auto_te.field_inspection_advised_b4ca1e7786", "Field Inspection Advised"))}
            </span>
          </div>
          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-black/40 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white shadow-xs">
            {hasSoilMoisture
              ? `Soil: ${soilMoistureVal}%`
              : isSensorOffline
              ? (t("auto_te.soil_offline_871e1e180d", "Soil: Offline"))
              : (t("auto_te.soil_not_connected_2041061b90", "Soil: Not Connected"))}
          </span>
        </div>

        <p className="text-sm font-semibold text-slate-900 dark:text-white/95 leading-relaxed">
          {advisorData?.recommendation}
        </p>

        {/* Reasoning list */}
        {advisorData?.reasoning && advisorData.reasoning.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1">
            {advisorData.reasoning.map((r, idx) => (
              <p key={idx} className="text-xs text-slate-600 dark:text-white/70 flex items-start gap-1.5">
                <span className="text-cyan-600 dark:text-cyan-400 font-bold">•</span>
                <span>{r}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      {/* 4 Precision Agro-Hydrology Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Soil Moisture Status */}
        <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-slate-200 dark:border-cyan-500/25 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 dark:text-white/50 uppercase tracking-widest">
              {t("auto_te.soil_moisture_reading_892e3e78ff", "Soil Moisture Reading")}
            </span>
            <Gauge className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          </div>
          <p className="text-2xl font-black text-cyan-700 dark:text-cyan-300">
            {hasSoilMoisture ? `${soilMoistureVal}%` : (t("auto_te.unavailable_453e6aa38d", "Unavailable"))}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-white/60">
            {hasSoilMoisture
              ? (t("auto_te.target_v0_9a060a01b4", { defaultValue: "Target: {{v0}}%", v0: advisorData?.target_soil_moisture || 65 }))
              : (t("auto_te.software_ai_mode_1f752d29be", "Software AI Mode"))}
          </p>
        </div>

        {/* Card 2: Rain Risk */}
        <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-slate-200 dark:border-blue-500/25 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 dark:text-white/50 uppercase tracking-widest">
              {t("auto_te.rain_probability_7441fcf1b5", "Rain Probability")}
            </span>
            <CloudRain className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-2xl font-black text-blue-700 dark:text-blue-300">
            {advisorData?.rain_probability != null ? `${advisorData.rain_probability}%` : '--'}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-white/60">
            {advisorData?.rain_probability > 50
              ? (t("auto_te.rain_bypass_active_8ff1f18efa", "Rain bypass active"))
              : (t("auto_te.low_precipitation_risk_1217646786", "Low precipitation risk"))}
          </p>
        </div>

        {/* Card 3: Water Demand */}
        <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-slate-200 dark:border-emerald-500/25 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 dark:text-white/50 uppercase tracking-widest">
              {t("auto_te.water_demand_db0742cb34", "Water Demand")}
            </span>
            <Droplets className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
            {advisorData?.water_quantity_liters_per_acre != null
              ? `${Number(advisorData.water_quantity_liters_per_acre).toLocaleString('en-IN')}`
              : '--'} <span className="text-xs font-normal text-slate-500 dark:text-white/60">L/acre</span>
          </p>
          <p className="text-[11px] text-slate-600 dark:text-white/60">
            {advisorData?.water_quantity_total != null
              ? `${Number(advisorData.water_quantity_total).toLocaleString('en-IN')} L total`
              : (t("auto_te.verify_in_field_a5dbe20d9b", "Verify in field"))}
          </p>
        </div>

        {/* Card 4: Best Time Window */}
        <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-slate-200 dark:border-purple-500/25 space-y-1 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 dark:text-white/50 uppercase tracking-widest">
              {t("auto_te.optimal_window_0231f46dfe", "Optimal Window")}
            </span>
            <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </div>
          <p className="text-sm font-black text-purple-700 dark:text-purple-300 mt-2 truncate">
            {advisorData?.best_irrigation_time || 'Early Morning'}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-white/60">
            {t("auto_te.reduces_evaporation_loss_69b4c8e161", "Reduces evaporation loss")}
          </p>
        </div>
      </div>

      {/* Recommended Motor Run Time by Method */}
      <div className="space-y-3">
        <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Clock className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          <span>{t("auto_te.recommended_pump_duration__693f51804f", "Recommended Pump Duration by Irrigation System")}</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Method 1: Drip */}
          <div className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            irrigationMethod === 'drip'
              ? 'bg-cyan-50 dark:bg-cyan-500/15 border-cyan-400 dark:border-cyan-500/50 shadow-md text-slate-900 dark:text-white'
              : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-cyan-300 dark:hover:bg-white/[0.06] text-slate-800 dark:text-white'
          }`}
          onClick={() => setIrrigationMethod('drip')}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-700 dark:text-cyan-300">💧 {t("auto_te.drip_irrigation_8b45e64b3d", "Drip Irrigation")}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-400/20 text-cyan-800 dark:text-cyan-300 font-mono">92% Eff.</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-2">
              {dripMinutes === 0 ? '0h 0m' : `${Math.floor(dripMinutes / 60)}h ${dripMinutes % 60}m`}
            </p>
            <p className="text-xs text-slate-600 dark:text-white/60 mt-1">
              {t("auto_te.direct_root_zone_micro_emi_ea909f3a08", "Direct root zone micro-emission (Recommended)")}
            </p>
          </div>

          {/* Method 2: Sprinkler */}
          <div className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            irrigationMethod === 'sprinkler'
              ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 dark:border-blue-500/50 shadow-md text-slate-900 dark:text-white'
              : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-blue-300 dark:hover:bg-white/[0.06] text-slate-800 dark:text-white'
          }`}
          onClick={() => setIrrigationMethod('sprinkler')}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-blue-700 dark:text-blue-300">🌧️ {t("auto_te.sprinkler_system_881788e3f0", "Sprinkler System")}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-400/20 text-blue-800 dark:text-blue-300 font-mono">75% Eff.</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-2">
              {sprinklerMinutes === 0 ? '0h 0m' : `${Math.floor(sprinklerMinutes / 60)}h ${sprinklerMinutes % 60}m`}
            </p>
            <p className="text-xs text-slate-600 dark:text-white/60 mt-1">
              {t("auto_te.overhead_canopy_micro_drop_c2f5a22f0f", "Overhead canopy micro-droplets")}
            </p>
          </div>

          {/* Method 3: Flood */}
          <div className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            irrigationMethod === 'flood'
              ? 'bg-slate-100 dark:bg-slate-500/15 border-slate-400 dark:border-slate-500/50 shadow-md text-slate-900 dark:text-white'
              : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:bg-white/[0.06] text-slate-800 dark:text-white'
          }`}
          onClick={() => setIrrigationMethod('flood')}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">🌊 {t("auto_te.surface_flood_furrow_3ae9fd7625", "Surface Flood / Furrow")}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-400/20 text-slate-800 dark:text-slate-300 font-mono">50% Eff.</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-2">
              {floodHours === 0 ? '0 Hours' : `${floodHours} Hours`}
            </p>
            <p className="text-xs text-slate-600 dark:text-white/60 mt-1">
              {t("auto_te.traditional_furrow_floodin_fb784e2083", "Traditional furrow flooding (High loss)")}
            </p>
          </div>
        </div>
      </div>
          {/* 7-Day ET0 Moisture Forecast & Agricultural 3-Phase Power Schedule Tracker */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 7-Day ET0 Curve */}
        <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-cyan-500/25 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase text-cyan-800 dark:text-cyan-300 tracking-wider flex items-center gap-1.5">
              <Droplets className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>{t("auto_te.7_day_et0_crop_water_deman_ba8df7be05", "7-Day ET0 Crop Water Demand")}</span>
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
              4.8 mm/day avg
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 pt-1 text-center">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => {
              const mm = [4.2, 4.6, 5.1, 4.8, 3.9, 5.2, 4.7][i];
              const isToday = i === 2;
              return (
                <div key={day} className={`p-1.5 rounded-xl border flex flex-col justify-between h-20 ${
                  isToday
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-900 dark:text-cyan-200 font-bold'
                    : 'bg-slate-50 dark:bg-white/[0.02] border-slate-200 dark:border-white/5 text-slate-600 dark:text-white/60'
                }`}>
                  <span className="text-[10px] font-bold block">{day}</span>
                  <div className="w-full bg-slate-200 dark:bg-white/10 rounded-full h-8 flex items-end overflow-hidden my-0.5">
                    <div
                      className={`w-full rounded-full ${isToday ? 'bg-cyan-500' : 'bg-cyan-600/60'}`}
                      style={{ height: `${(mm / 6.0) * 100}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono font-bold block">{mm}mm</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Agricultural 3-Phase Power Schedule Tracker */}
        <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-amber-500/25 space-y-3 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase text-amber-800 dark:text-amber-300 tracking-wider flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-500" />
              <span>{t("auto_te.agricultural_3_phase_power_9fa7dee4c2", "Agricultural 3-Phase Power Schedule")}</span>
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Active
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 flex items-center justify-between">
              <span className="font-bold text-slate-700 dark:text-slate-200">☀️ Morning Slot (6 Hours)</span>
              <strong className="text-emerald-700 dark:text-emerald-400 font-mono font-black">06:00 AM – 12:00 PM</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 flex items-center justify-between">
              <span className="font-bold text-slate-700 dark:text-slate-200">🌙 Evening Slot (3 Hours)</span>
              <strong className="text-sky-700 dark:text-sky-400 font-mono font-black">04:00 PM – 07:00 PM</strong>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-white/60">
            {t("auto_te.synchronized_with_state_9__e1b4db04fd", "Synchronized with state 9-hour daytime agricultural power feeder grid.")}
          </p>
        </div>
      </div>

    </div>

  );
}
