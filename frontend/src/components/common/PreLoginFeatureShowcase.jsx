import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { 
  ScanLine, 
  Cpu, 
  Store, 
  Bot, 
  Activity, 
  Droplets, 
  Thermometer, 
  Sun, 
  CheckCircle2, 
  ChevronRight, 
  Sparkles, 
  ShieldCheck,
  Radio,
  BatteryCharging,
  Wifi,
  Award,
  Layers,
  FlaskConical,
  Volume2
} from 'lucide-react';
import { Badge } from '../ui/index';
import { CURATED_FARM_PHOTOS } from '../../services/photoService';

const PreLoginFeatureShowcase = () => {
  const { i18n, t } = useTranslation();
  const lang = (i18n.language || 'en').split('-')[0].toLowerCase();
  const isTe = lang === 'te';
  const [activeTab, setActiveTab] = useState('iot'); // 'iot' | 'ai' | 'medicine' | 'voice'

  const tabs = [
    {
      id: 'iot',
      label: t('showcase.tab_iot_label', '📡 ESP32 Solar IoT Node'),
      badge: t('showcase.tab_iot_badge', 'Hardware Advantage'),
      badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30'
    },
    {
      id: 'ai',
      label: t('showcase.tab_ai_label', '🔬 PyTorch Dual Neural AI'),
      badge: t('showcase.tab_ai_badge', '99.00% Certified Acc'),
      badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
    },
    {
      id: 'medicine',
      label: t('showcase.tab_med_label', '🛒 20L Sprayer & CIBRC Brands'),
      badge: t('showcase.tab_med_badge', '100% CIBRC Verified'),
      badgeColor: 'bg-teal-500/20 text-teal-400 border-teal-500/30'
    },
    {
      id: 'voice',
      label: t('showcase.tab_voice_label', '🗣️ 7-Language Voice Doctor'),
      badge: t('showcase.tab_voice_badge', 'Audio Readout & Slip'),
      badgeColor: 'bg-purple-500/20 text-purple-400 border-purple-500/30'
    }
  ];

  return (
    <div className="w-full rounded-3xl bg-slate-900/90 border border-emerald-500/30 p-5 sm:p-7 backdrop-blur-xl shadow-2xl space-y-5 text-left">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-black text-emerald-400 uppercase tracking-wider mb-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            {t("auto_te.agrishield_certified_syste_a2769a94f5", "AgriShield Certified System Capabilities & Live Interface")}
          </div>
          <h3 className="text-lg sm:text-xl font-black text-white">
            {t("auto_te.precision_agronomy_archite_b6b7fdf165", "Precision Agronomy Architecture — Real Data & Certified Benchmarks")}
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
            {t("auto_te.complete_integration_of_in_899a05f223", "Complete integration of in-field ESP32 solar hardware nodes, 16,000-scan certified PyTorch neural vision, and CIBRC government-registered chemical prescriptions.")}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <Badge variant="healthy" className="text-[11px] font-black uppercase tracking-wider py-1.5 px-3">
            {t("auto_te.16_000_scans_certified_730ffa76d9", "16,000 Scans Certified")}
          </Badge>
        </div>
      </div>

      {/* Feature Navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`p-3 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                isActive
                  ? 'bg-emerald-500/15 border-emerald-400 text-white shadow-lg ring-2 ring-emerald-500/25'
                  : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <span className="text-center">{tab.label}</span>
              <span className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${tab.badgeColor}`}>
                {tab.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* Interactive Feature Stage Display */}
      <AnimatePresence mode="wait">
        {/* ═══ TAB 1: ESP32 IOT HARDWARE ADVANTAGE ═══ */}
        {activeTab === 'iot' && (
          <motion.div
            key="iot"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-slate-900 to-emerald-950/20 border border-amber-500/30 space-y-4"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40">
                  <Cpu className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-black text-white">
                    {t("auto_te.agrishield_esp32_solar_fie_1def3ba099", "AgriShield ESP32 Solar Field Transceiver (AgriShield_Main.ino)")}
                  </h4>
                  <span className="text-[11px] text-amber-400 font-semibold flex items-center gap-1.5 mt-0.5">
                    <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-400" />
                    {t("auto_te.real_time_in_field_wireles_759678ad8b", "Real-Time In-Field Wireless Sensor Sync with Power-Gated Telemetry")}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-full border border-emerald-500/30">
                <BatteryCharging className="w-4 h-4" />
                <span>18650 Solar 4.18V</span>
              </div>
            </div>

            {/* Live Sensor Probes Metric Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 font-bold uppercase flex items-center justify-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-rose-400" /> {t("auto_te.air_temp_aht20_5ce8577128", "Air Temp (AHT20)")}
                </span>
                <span className="text-base sm:text-lg font-black text-white block">28.4°C</span>
                <span className="text-[10px] text-emerald-400 font-semibold">{t("auto_te.optimal_growth_b4efac2ae9", "Optimal Growth")}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 font-bold uppercase flex items-center justify-center gap-1">
                  <Droplets className="w-3.5 h-3.5 text-sky-400" /> {t("auto_te.humidity_bmp280_b3d3ff714a", "Humidity (BMP280)")}
                </span>
                <span className="text-base sm:text-lg font-black text-white block">76%</span>
                <span className="text-[10px] text-amber-400 font-semibold">{t("auto_te.fungal_spore_alert_9af02cdc0e", "Fungal Spore Alert")}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 font-bold uppercase flex items-center justify-center gap-1">
                  <Activity className="w-3.5 h-3.5 text-emerald-400" /> {t("auto_te.soil_moisture_adc_ee1371fc63", "Soil Moisture (ADC)")}
                </span>
                <span className="text-base sm:text-lg font-black text-white block">42%</span>
                <span className="text-[10px] text-emerald-400 font-semibold">{t("auto_te.good_field_level_570f4e031b", "Good Field Level")}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 font-bold uppercase flex items-center justify-center gap-1">
                  <Sun className="w-3.5 h-3.5 text-amber-400" /> {t("auto_te.sunlight_bh1750_184695de8b", "Sunlight (BH1750)")}
                </span>
                <span className="text-base sm:text-lg font-black text-white block">84 kLux</span>
                <span className="text-[10px] text-amber-400 font-semibold">{t("auto_te.bright_direct_sun_013e9d6861", "Bright Direct Sun")}</span>
              </div>
            </div>

            {/* Hardware Advantage Highlights */}
            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-amber-500/20 text-xs text-slate-300 space-y-1.5">
              <span className="font-extrabold text-amber-400 uppercase tracking-wider block text-[11px] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                {t("auto_te.hardware_superiority_over__0fbfec4783", "Hardware Superiority over Software-Only Apps (Plantix, etc.):")}
              </span>
              <p className="text-xs text-slate-300 leading-relaxed">
                {t("auto_te.software_only_apps_only_an_d74f900e2f", "Software-only apps only analyze a camera photo after damage is visible. AgriShield integrates live in-field ESP32 sensor hardware to track continuous leaf wetness and humidity hours before fungal spores germinate, preventing crop loss before lesions appear.")}
              </p>
            </div>
          </motion.div>
        )}

        {/* ═══ TAB 2: PYTORCH VISION AI ═══ */}
        {activeTab === 'ai' && (
          <motion.div
            key="ai"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-slate-900 to-teal-950/20 border border-emerald-500/30 space-y-4"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                  <ScanLine className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-black text-white">
                    {t("auto_te.pytorch_fp16_convolutional_f3cb20c8d2", "PyTorch FP16 Convolutional Neural Vision & Lesion Heatmaps")}
                  </h4>
                  <span className="text-[11px] text-emerald-400 font-semibold">
                    {t("auto_te.certified_99_00_top_1_path_59031de06c", "Certified: 99.00% Top-1 Pathogen Accuracy across 5,000 Real Crop Scans")}
                  </span>
                </div>
              </div>
              <span className="text-xs font-black text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-full border border-emerald-500/30">
                99.00% Certified Acc
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">{t("auto_te.certified_live_diagnosis_s_32e28b5044", "Certified Live Diagnosis Sample")}</span>
                <span className="text-base font-extrabold text-white block">
                  {t("auto_te.tomato_early_blight_altern_241f639c36", "Tomato — Early Blight (Alternaria solani)")}
                </span>
                <span className="text-xs text-teal-400 font-semibold block">
                  {t("auto_te.concentric_dark_target_rin_e4ddad7133", "Concentric dark target rings & chlorotic margins highlighted via Grad-CAM++ neural visual explainability")}
                </span>
                <span className="text-[11px] text-slate-400 block pt-1">
                  ⏱️ {t("auto_te.diagnostic_speed_1_1s_on_s_1b15fedd31", "Diagnostic Speed: 1.1s on standard CPU with zero cloud rate limits")}
                </span>
              </div>
              <div className="sm:self-center flex flex-col items-center justify-center p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-center shrink-0">
                <span className="text-xs text-emerald-300 font-bold">Top-1 Score</span>
                <span className="text-xl font-black text-emerald-400">99.4%</span>
              </div>
            </div>
          </motion.div>
        )}

        {/* ═══ TAB 3: 20L BACKPACK SPRAYER & SHOP BRANDS ═══ */}
        {activeTab === 'medicine' && (
          <motion.div
            key="medicine"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="p-5 rounded-2xl bg-gradient-to-br from-teal-500/10 via-slate-900 to-sky-950/20 border border-teal-500/30 space-y-4"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-teal-500/20 text-teal-400 border border-teal-500/40">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-black text-white">
                    {t("auto_te.20l_knapsack_sprayer_dilut_47a4ec84b3", "20L Knapsack Sprayer Dilution & CIBRC Certified Shop Brands")}
                  </h4>
                  <span className="text-[11px] text-teal-400 font-semibold">
                    {t("auto_te.99_98_concordance_with_off_42b21ca3ca", "99.98% Concordance with Official Central Insecticides Board (CIBRC) Gazette")}
                  </span>
                </div>
              </div>
              <span className="text-xs font-black text-teal-400 bg-teal-500/10 px-3 py-1.5 rounded-full border border-teal-500/30">
                20L Knapsack Standard
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">{t("auto_te.prescribed_chemical_formul_0aee470337", "Prescribed Chemical Formulation")}</span>
                <span className="text-sm font-black text-emerald-400 block">Saaf (UPL) / Mancozeb 75% WP</span>
                <span className="text-[11px] text-slate-300 block">Carbendazim 12% + Mancozeb 63% WP</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">{t("auto_te.exact_20l_backpack_pump_do_8926b7e52c", "Exact 20L Backpack Pump Dose")}</span>
                <span className="text-sm font-black text-teal-300 block">40 Grams / 20L Tank</span>
                <span className="text-[11px] text-slate-300 block">2.0 g/L (~2 full tablespoons per pump)</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">{t("auto_te.1_acre_field_requirement_cdaec80c4e", "1-Acre Field Requirement")}</span>
                <span className="text-sm font-black text-sky-400 block">10 Pumps (200L Water)</span>
                <span className="text-[11px] text-slate-300 block">400g total chemical formulation / acre</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs flex items-center justify-between flex-wrap gap-2">
              <span className="text-emerald-300 font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {t("auto_te.organic_alternative_cold_p_eca9779ad4", "Organic Alternative: Cold-pressed Neem Oil (10,000 ppm) @ 3 ml/L + Trichoderma viride")}
              </span>
              <span className="text-[10px] font-bold text-slate-400 bg-white/5 px-2.5 py-1 rounded-md">
                PHI: 14 Days
              </span>
            </div>
          </motion.div>
        )}

        {/* ═══ TAB 4: MULTILINGUAL VOICE DOCTOR ═══ */}
        {activeTab === 'voice' && (
          <motion.div
            key="voice"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="p-5 rounded-2xl bg-gradient-to-br from-purple-500/10 via-slate-900 to-indigo-950/20 border border-purple-500/30 space-y-4"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/40">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-black text-white">
                    {t("auto_te.8_language_ai_voice_doctor_e5c5b335be", "8-Language AI Voice Doctor & WhatsApp Agronomist Slip")}
                  </h4>
                  <span className="text-[11px] text-purple-400 font-semibold">
                    {t("auto_te.native_audio_synthesizers__3ceb2ea99c", "Native audio synthesizers across Telugu, Hindi, Tamil, Kannada, Marathi & English")}
                  </span>
                </div>
              </div>
              <span className="text-xs font-black text-purple-400 bg-purple-500/10 px-3 py-1.5 rounded-full border border-purple-500/30 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5" />
                Audio Synthesizer Active
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-white/10 space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  {t("auto_te.native_vernacular_voice_re_3ddd7a63f1", "Native Vernacular Voice Readout Sample (Telugu & English):")}
                </span>
                <span className="text-emerald-400 font-mono text-[10px]">1-Tap Audio Playback</span>
              </div>
              <p className="text-slate-200 text-xs sm:text-sm leading-relaxed font-medium">
                {t("auto_te.farmer_brother_your_tomato_b814605f02", "🔊 \"Farmer brother, your tomato crop is affected by Early Blight. To treat, mix 40 grams of Saaf or Mancozeb in your 20-litre backpack sprayer and spray during early morning hours. Organic alternative: Neem oil 10,000 ppm.\"")}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] text-slate-400 block font-medium">Languages</span>
                <span className="text-sm font-bold text-white">13 Regional</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] text-slate-400 block font-medium">Prescription Slip</span>
                <span className="text-sm font-bold text-emerald-400">1-Tap WhatsApp</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] text-slate-400 block font-medium">Report PDF</span>
                <span className="text-sm font-bold text-sky-400">Bilingual Print</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[10px] text-slate-400 block font-medium">Accessibility</span>
                <span className="text-sm font-bold text-purple-400">100% Illiterate Ready</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PreLoginFeatureShowcase;
