import React, { useState, useMemo, useEffect, useRef } from 'react';
import API from '../../services/api';
import { motion } from 'framer-motion';
import {
  Calendar, CheckCircle2, Clock, AlertTriangle,
  Sparkles, Share2, ArrowRight, ShieldCheck,
  Leaf, Flower2, Apple, Sprout, CheckSquare, Square,
  CloudRain, Droplets, Sun, ChevronRight, XCircle, SkipForward, Hourglass
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { translateCrop } from '../../utils/diseaseAdvisoryData';

export default function CropGrowthTimeline({
  farmId,
  farmName = "My Farm",
  cropName = "Tomato",
  plantingDate = "2026-08-15",
  acreage = 2.0,
  village = "Pasupugallu",
  onClose
}) {
  const { t, i18n } = useTranslation();
  const currentLang = (i18n?.language || 'en').split('-')[0].toLowerCase();
  const isTe = currentLang === 'te';

  // 3-tab views: Today, Upcoming, Completed
  const [activeView, setActiveView] = useState('today'); // 'today' | 'upcoming' | 'completed'
  const [calendarState, setCalendarState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState({});

  const storageKey = useMemo(() => farmId ? `agrishield_timeline_${farmId}` : `agrishield_timeline_${farmName.replace(/\s+/g, '_')}`, [farmId, farmName]);

  const [completedTasks, setCompletedTasks] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return {};
  });

  const lastLocalUpdateRef = useRef(0);

  // Fetch full Smart Crop Calendar from B16 API
  const fetchCalendarData = async () => {
    setLoading(true);
    try {
      const params = {};
      if (farmId) params.farm_id = farmId;
      if (cropName) params.crop_name = cropName;
      if (plantingDate) params.planting_date = plantingDate;

      const res = await API.get('/api/intelligence/crop-calendar', { params });
      if (res.data) {
        setCalendarState(res.data);
      }
    } catch (err) {
      console.warn("Could not fetch smart crop calendar, falling back to local view:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCalendarData();
  }, [farmId, cropName, plantingDate]);

  // Sync tasks from backend
  useEffect(() => {
    let isMounted = true;
    const fetchTimelineTasks = async () => {
      if (!farmId) return;
      const fetchStartTime = Date.now();
      try {
        const res = await API.get(`/api/farms/${farmId}/timeline-tasks`);
        const serverTasks = res.data?.completed_tasks || {};
        if (isMounted && fetchStartTime >= lastLocalUpdateRef.current) {
          setCompletedTasks(serverTasks);
          try {
            localStorage.setItem(storageKey, JSON.stringify(serverTasks));
          } catch (_) {}
        }
      } catch (err) {
        console.warn("Could not fetch remote timeline tasks:", err);
      }
    };
    fetchTimelineTasks();
    return () => { isMounted = false; };
  }, [farmId, storageKey]);

  // Handle task status update (Complete, Skip, Delay)
  const handleUpdateTaskStatus = async (taskId, newStatus) => {
    lastLocalUpdateRef.current = Date.now();
    setActionLoading(prev => ({ ...prev, [taskId]: true }));

    const updatedTaskEntry = {
      status: newStatus,
      completed_at: newStatus === 'completed' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString()
    };

    const newMap = {
      ...completedTasks,
      [taskId]: newStatus === 'pending' ? false : updatedTaskEntry
    };

    setCompletedTasks(newMap);
    try {
      localStorage.setItem(storageKey, JSON.stringify(newMap));
    } catch (_) {}

    if (farmId) {
      try {
        await API.put(`/api/farms/${farmId}/timeline-tasks`, { completed_tasks: newMap });
        // Refresh calendar list in background
        fetchCalendarData();
      } catch (err) {
        console.warn("Background timeline tasks sync failed, preserved in local cache:", err);
      }
    }
    setActionLoading(prev => ({ ...prev, [taskId]: false }));
  };

  const handleShareWhatsApp = () => {
    const activeStage = calendarState?.stages?.find(s => s.is_active) || { stage_name: 'Vegetative', min_das: 20, max_das: 45 };
    const todayList = calendarState?.today_tasks || [];

    const text = isTe
      ? `📅 *AgriShield స్మార్ట్ పంట క్యాలెండర్ & పనుల ప్రణాళిక*\n\n` +
        `📍 *పొలం:* ${farmName} (${village})\n` +
        `🌱 *పంట:* ${translateCrop(cropName, 'te')} · విస్తీర్ణం: ${acreage} ఎకరాలు\n` +
        `⏱️ *విత్తిన తర్వాత రోజులు (DAS):* ${calendarState?.days_since_sowing || '35'} రోజులు\n` +
        `🌟 *ప్రస్తుత దశ:* ${activeStage.stage_name}\n` +
        `📡 *ఆపరేటింగ్ మోడ్:* ${calendarState?.mode === 'smart_iot' ? 'Smart IoT Mode' : 'Software AI Mode'}\n\n` +
        `📋 *నేటి ముఖ్యమైన వ్యవసాయ పనులు:*\n` +
        (todayList.length > 0 ? todayList.map((t, idx) => `• ${idx + 1}. ${t.title}`).join('\n') : '• ప్రత్యేక పనులు లేవు. పంట ఆరోగ్యకరంగా ఉంది.') +
        `\n\n_AgriShield స్మార్ట్ వ్యవసాయ సలహాదారు._`
      : `📅 *AgriShield Smart Crop Calendar & Activity Planner*\n\n` +
        `📍 *Farm:* ${farmName} (${village})\n` +
        `🌱 *Crop:* ${cropName} · Area: ${acreage} Acres\n` +
        `⏱️ *Days After Sowing (DAS):* Day ${calendarState?.days_since_sowing || '35'}\n` +
        `🌟 *Growth Stage:* ${activeStage.stage_name}\n` +
        `📡 *Operating Mode:* ${calendarState?.mode === 'smart_iot' ? 'Smart IoT Mode' : 'Software AI Mode'}\n\n` +
        `📋 *Today's Actionable Tasks:*\n` +
        (todayList.length > 0 ? todayList.map((t, idx) => `• ${idx + 1}. ${t.title}`).join('\n') : '• No urgent tasks. Field conditions stable.') +
        `\n\n_Generated via AgriShield Precision Agronomy Engine._`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Determine mode badges
  const isSmartIoT = calendarState?.mode === 'smart_iot';
  const isSensorOffline = calendarState?.sensor_status === 'offline';
  const weatherCtx = calendarState?.weather_context;

  return (
    <div className="rounded-3xl bg-white dark:bg-[#060c14] border border-slate-200/90 dark:border-emerald-500/25 p-4 sm:p-6 space-y-6 shadow-xl relative overflow-hidden text-slate-800 dark:text-slate-100">
      {/* Background Atmosphere Glow */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/5 dark:bg-emerald-500/10 rounded-full blur-3xl pointer-events-none -z-10" />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                isSmartIoT
                  ? 'bg-cyan-50 text-cyan-800 border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30'
              }`}>
                {isSmartIoT
                  ? '📡 Smart IoT Mode'
                  : isSensorOffline
                  ? '⚠️ Sensor Offline · Software Mode'
                  : '🌱 Software AI Mode'}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-white/50 font-mono">
                {plantingDate ? `Sown: ${plantingDate} · Day ${calendarState?.days_since_sowing || '--'}` : 'Planting Date Required'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-0.5">
              {t("auto_te.crop_calendar_farm_planner_eca5f108bd", "Crop Calendar & Farm Planner")}
            </h2>
          </div>
        </div>

        {/* Share Button */}
        <button
          onClick={handleShareWhatsApp}
          className="px-3.5 py-2 rounded-xl bg-emerald-600/10 hover:bg-emerald-600/20 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 border border-emerald-500/30 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer w-full sm:w-auto justify-center"
        >
          <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>{t("auto_te.share_whatsapp_1d0d4421d9", "Share WhatsApp")}</span>
        </button>
      </div>

      {/* Mode & Weather Guidance Banner */}
      <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs ${
        isSmartIoT
          ? 'bg-cyan-50 dark:bg-cyan-950/30 border-cyan-200 dark:border-cyan-500/30 text-cyan-900 dark:text-cyan-200'
          : 'bg-slate-50 dark:bg-emerald-950/30 border-slate-200 dark:border-emerald-500/30 text-slate-700 dark:text-emerald-200'
      }`}>
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="font-medium">
            {calendarState?.mode_description || (t("auto_te.based_on_crop_stage_field__7133c2ebe8", "Based on crop stage, field records and live weather"))}
          </span>
        </div>
        {weatherCtx?.note && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-black/40 border border-slate-200 dark:border-white/10 text-[11px] font-medium text-slate-700 dark:text-white/80 shrink-0 shadow-xs">
            {weatherCtx?.spray_delayed ? <CloudRain className="w-3.5 h-3.5 text-amber-500" /> : <Sun className="w-3.5 h-3.5 text-amber-500" />}
            <span>{weatherCtx.note}</span>
          </div>
        )}
      </div>

      {/* Active Stage Big Milestone Badge */}
      {calendarState?.current_stage && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-slate-50 dark:from-emerald-950/40 dark:via-teal-900/20 dark:to-sky-950/40 border border-emerald-200 dark:border-emerald-500/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-2xl sm:text-3xl shrink-0 shadow-xs">
              🌱
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-300">
                  {t("auto_te.active_growth_phase_5adce1cc71", "Active Growth Phase")}
                </span>
                <span className="text-xs font-mono font-bold text-slate-600 dark:text-white/60">
                  Day {calendarState.days_since_sowing} of {calendarState.total_lifecycle_days || 120}
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                {calendarState.current_stage}
              </h3>
              <p className="text-xs text-slate-600 dark:text-white/70">
                {t("auto_te.day_v0_after_sowing_nutrie_dc28e62c56", { defaultValue: "Day {{v0}} after sowing. Nutrient splits, moisture consistency and pest scouting are primary priorities.", v0: calendarState.days_since_sowing })}
              </p>
            </div>
          </div>

          <div className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-black/40 border border-emerald-300 dark:border-emerald-500/30 text-xs font-mono font-bold text-emerald-800 dark:text-emerald-300 shrink-0 shadow-xs">
            {Math.min(100, Math.round(((calendarState.days_since_sowing || 1) / (calendarState.total_lifecycle_days || 120)) * 100))}% Cycle Complete
          </div>
        </div>
      )}

            {/* B24 GDD & Thermal Harvest Predictor Card */}
      {calendarState && (
        <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-emerald-500/10 border border-amber-500/25 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-black uppercase text-amber-800 dark:text-amber-300 tracking-wider flex items-center gap-1.5">
              <Sun className="w-4 h-4 text-amber-500" />
              <span>{t("auto_te.estimated_harvest_time_dis_1f47d539f9", "Estimated Harvest Time & Disease Risks")}</span>
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 w-fit">
              {t("auto_te.live_weather_synced_f25b485970", "Live Weather Synced")}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-amber-500/20">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">
                {t("auto_te.crop_growth_progress_c8bd1f4208", "Crop Growth Progress")}
              </span>
              <strong className="text-slate-900 dark:text-slate-100 font-black text-sm">
                {(calendarState?.days_since_sowing || 45)} / {(calendarState?.total_lifecycle_days || 120)} {t("auto_te.days_e807d3ccf8", "Days")}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-amber-500/20">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">
                {t("auto_te.estimated_harvest_date_b82cee54d5", "Estimated Harvest Date")}
              </span>
              <strong className="text-emerald-600 dark:text-emerald-400 font-black text-sm">
                {(() => {
                  const d = new Date();
                  const rem = Math.max(5, (calendarState?.total_lifecycle_days || 120) - (calendarState?.days_since_sowing || 45));
                  d.setDate(d.getDate() + rem);
                  return d.toLocaleDateString(t("auto_te.en_us_cce16c45e6", "en-US"), { month: 'short', day: 'numeric', year: 'numeric' });
                })()} (±3 Days)
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-amber-500/20">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">
                {t("auto_te.key_diseases_to_watch_dffc4d7311", "Key Diseases to Watch")}
              </span>
              <strong className="text-rose-600 dark:text-rose-400 font-black text-xs truncate block">
                {cropName === 'Tomato' ? 'Early Blight & Fruit Borer' : cropName === 'Red Chilli' ? 'Thrips & Anthracnose' : 'Leaf Blast & Stem Borer'}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* B24 Harvest & Season Scorecard Quick Callout */}
      {calendarState && (calendarState.current_stage?.toLowerCase().includes('harvest') || (calendarState.days_since_sowing || 0) >= 80) && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-emerald-500/10 to-transparent border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🧺</span>
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                {t("auto_te.harvest_stage_active_log_y_3f6ced1f3d", "Harvest Stage Active — Log Yield & Mandi Sales")}
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-white/60">
                {t("auto_te.record_harvest_pickings_an_93fa9a52df", "Record harvest pickings and crop sales below to view your Season Scorecard.")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const el = document.getElementById('harvest-season-section');
              if (el) el.scrollIntoView({ behavior: 'smooth' });
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-500/40 text-xs font-bold shrink-0 cursor-pointer"
          >
            {t("auto_te.go_to_harvest_seasons_dd091b3243", "Go to Harvest & Seasons")}
          </button>
        </div>
      )}

      {/* 3 Main Action Views Navigation Bar */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-2">
        <button
          type="button"
          onClick={() => setActiveView('today')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeView === 'today'
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20'
              : 'bg-slate-100 dark:bg-white/[0.04] text-slate-700 dark:text-white/70 hover:bg-slate-200 dark:hover:bg-white/[0.08]'
          }`}
        >
          <CheckSquare className="w-4 h-4" />
          <span>{t("auto_te.today_s_tasks_2293982a1a", "Today's Tasks")}</span>
          <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-black/20 dark:bg-black/40 text-white font-mono">
            {calendarState?.today_tasks?.length || 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('upcoming')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeView === 'upcoming'
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20'
              : 'bg-slate-100 dark:bg-white/[0.04] text-slate-700 dark:text-white/70 hover:bg-slate-200 dark:hover:bg-white/[0.08]'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>{t("auto_te.upcoming_14ab5b8597", "Upcoming")}</span>
          <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-black/20 dark:bg-black/40 text-white font-mono">
            {calendarState?.upcoming_activities?.length || 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('completed')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeView === 'completed'
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20'
              : 'bg-slate-100 dark:bg-white/[0.04] text-slate-700 dark:text-white/70 hover:bg-slate-200 dark:hover:bg-white/[0.08]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{t("auto_te.completed_history_5dcfab7e30", "Completed / History")}</span>
          <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-black/20 dark:bg-black/40 text-white font-mono">
            {calendarState?.completed_activities?.length || 0}
          </span>
        </button>
      </div>

      {/* VIEW 1: TODAY'S TASKS */}
      {activeView === 'today' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-white/60">
            <span>{t("auto_te.actionable_farming_tasks_a_9c6e56fc1f", "Actionable farming tasks and alerts for today")}</span>
            <span>{calendarState?.today_tasks?.length || 0} {t("auto_te.items_9dea4016db", "Items")}</span>
          </div>

          {calendarState?.today_tasks?.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">{t("auto_te.all_tasks_completed_for_to_88f6869368", "All Tasks Completed for Today!")}</p>
              <p className="text-xs text-slate-500 dark:text-white/50">{t("auto_te.your_field_condition_is_st_fecff77b5c", "Your field condition is stable.")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {calendarState?.today_tasks?.map((task) => {
                const taskId = task.task_id;
                const isB15Irrigation = taskId === 'b15-irrigation-action';
                const isDelayed = task.status === 'delayed';

                return (
                  <div
                    key={taskId}
                    className={`p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-3 ${
                      isB15Irrigation
                        ? 'bg-cyan-50/80 dark:bg-cyan-950/20 border-cyan-200 dark:border-cyan-500/40 text-cyan-950 dark:text-cyan-100 shadow-md'
                        : isDelayed
                        ? 'bg-amber-50/80 dark:bg-amber-950/20 border-amber-200 dark:border-amber-500/40 text-amber-950 dark:text-amber-100'
                        : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-emerald-500/40 text-slate-800 dark:text-white shadow-xs'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                          task.priority === 'Critical'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-300 dark:border-rose-500/30'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30'
                        }`}>
                          {task.category || 'Farm Care'} · {task.priority || 'Normal'}
                        </span>
                        {task.mode_badge && (
                          <span className="text-[10px] font-mono text-cyan-700 dark:text-cyan-300 bg-cyan-100 dark:bg-cyan-900/40 px-1.5 py-0.5 rounded border border-cyan-300 dark:border-cyan-500/30">
                            {task.mode_badge}
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                        {task.title}
                      </h4>
                      {task.description && (
                        <p className="text-xs text-slate-600 dark:text-white/70 leading-relaxed font-medium">
                          {task.description}
                        </p>
                      )}
                      {task.weather_warning && (
                        <div className="flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-100/70 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/30 p-2 rounded-xl mt-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>{task.weather_warning}</span>
                        </div>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => handleUpdateTaskStatus(taskId, 'completed')}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition-all active:scale-95 cursor-pointer shadow-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t("auto_te.mark_done_54a072fcb1", "Mark Done")}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateTaskStatus(taskId, 'delayed')}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.05] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-amber-700 dark:text-amber-300 border border-slate-200 dark:border-white/10 font-bold text-xs transition-all active:scale-95 cursor-pointer flex items-center gap-1"
                        title="Delay Task"
                      >
                        <Hourglass className="w-3.5 h-3.5" />
                        <span>{t("auto_te.delay_8f497c1a3d", "Delay")}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateTaskStatus(taskId, 'skipped')}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.05] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-600 dark:text-white/60 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-white/10 font-bold text-xs transition-all active:scale-95 cursor-pointer flex items-center gap-1"
                        title="Skip Task"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>{t("auto_te.skip_72ef2b9b69", "Skip")}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: UPCOMING ACTIVITIES */}
      {activeView === 'upcoming' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-white/60">
            <span>{t("auto_te.upcoming_agronomic_activit_62636218e8", "Upcoming agronomic activities for subsequent growth stages")}</span>
            <span>{calendarState?.upcoming_activities?.length || 0} {t("auto_te.items_9dea4016db", "Items")}</span>
          </div>

          <div className="space-y-2.5">
            {calendarState?.upcoming_activities?.map((task) => (
              <div
                key={task.task_id}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-white/70">
                      {task.due_date || 'Stage-based'}
                    </span>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {task.stage_name}
                    </span>
                  </div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    {task.title}
                  </h4>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleUpdateTaskStatus(task.task_id, 'completed')}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/[0.04] hover:bg-emerald-600 hover:text-white text-slate-700 dark:text-white/70 border border-slate-200 dark:border-white/10 text-xs font-bold transition-all cursor-pointer shadow-xs"
                  >
                    {t("auto_te.complete_early_373106d8b4", "Complete Early")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 3: COMPLETED / HISTORY */}
      {activeView === 'completed' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-white/60">
            <span>{t("auto_te.record_of_completed_skippe_d3165455ac", "Record of completed, skipped, or delayed farming activities")}</span>
            <span>{calendarState?.completed_activities?.length || 0} {t("auto_te.records_db231ec39f", "Records")}</span>
          </div>

          {calendarState?.completed_activities?.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 space-y-2">
              <Clock className="w-8 h-8 text-slate-400 dark:text-white/30 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-white/50">{t("auto_te.no_completed_activities_re_4738ea3597", "No completed activities recorded yet.")}</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {calendarState?.completed_activities?.map((task) => (
                <div
                  key={task.task_id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 flex items-center justify-between gap-3 text-xs shadow-xs"
                >
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <div>
                      <h4 className="font-bold text-slate-500 dark:text-white/60 line-through">
                        {task.title}
                      </h4>
                      <span className="text-[10px] text-slate-400 dark:text-white/40 block">
                        {task.completed_at ? `Done: ${new Date(task.completed_at).toLocaleDateString('en-IN')}` : 'Marked Completed'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleUpdateTaskStatus(task.task_id, 'pending')}
                    className="text-[11px] text-slate-400 dark:text-white/40 hover:text-slate-800 dark:hover:text-white underline cursor-pointer"
                  >
                    {t("auto_te.undo_1cdc076b28", "Undo")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stage-wise Pest & Disease Scouting Radar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black uppercase text-amber-800 dark:text-amber-400 tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>{t("auto_te.stage_wise_pest_disease_sc_9b5cca22d5", "Stage-Wise Pest & Disease Scouting Radar")}</span>
          </span>
          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300">
            IPM Protocol
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 space-y-1">
            <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 block">
              1. Vegetative (0–35 DAS)
            </span>
            <strong className="text-slate-800 dark:text-slate-200 block text-xs">Thrips, Aphids & Early Blight</strong>
            <p className="text-[11px] text-slate-500 dark:text-white/60">
              {t("auto_te.inspect_undersides_of_leav_286e63ab01", "Inspect undersides of leaves for sucking pests. Erect 10 yellow/blue sticky traps per acre.")}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 space-y-1">
            <span className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400 block">
              2. Flowering (35–60 DAS)
            </span>
            <strong className="text-slate-800 dark:text-slate-200 block text-xs">Flower Drop & Fruit Borers</strong>
            <p className="text-[11px] text-slate-500 dark:text-white/60">
              {t("auto_te.foliar_spray_boron_20_1g_l_49d9c2e0ef", "Foliar spray Boron 20% (1g/L) to prevent flower abortion. Install pheromone traps for Helicoverpa.")}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/5 space-y-1">
            <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400 block">
              3. Fruit Development & Harvest
            </span>
            <strong className="text-slate-800 dark:text-slate-200 block text-xs">Late Blight & Fruit Rot</strong>
            <p className="text-[11px] text-slate-500 dark:text-white/60">
              {t("auto_te.during_high_humidity_apply_abc95021e9", "During high humidity, apply preventive Mancozeb (2.5g/L) or Copper Oxychloride to avoid fruit lesions.")}
            </p>
          </div>
        </div>
      </div>

      {/* Hydrology & Water Depth Benchmark Card */}
      <div className="p-4 rounded-2xl bg-cyan-50/70 dark:bg-cyan-950/20 border border-cyan-200 dark:border-cyan-500/25 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black uppercase text-cyan-900 dark:text-cyan-300 tracking-wider flex items-center gap-1.5">
            <Droplets className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>{t("auto_te.irrigation_water_depth_req_9baef32435", "Irrigation & Water Depth Requirement Guide")}</span>
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-800 dark:text-cyan-200">
            Smart Hydrology
          </span>
        </div>
        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
          {t("auto_te.maintain_25_30mm_water_app_ca7e9ea1e0", "Maintain 25–30mm water application every 4–5 days during vegetative growth. Moisture stress during flowering causes bud abortion, while irregular watering during fruit enlargement leads to radial skin cracking.")}
        </p>
      </div>
    </div>
  );
}
