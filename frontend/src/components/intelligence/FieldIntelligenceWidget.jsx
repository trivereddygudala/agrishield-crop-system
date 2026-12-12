import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { 
  Sun, Cloud, CloudRain, Wind, Droplets, RefreshCw, CheckCircle2, ShieldCheck, MapPin, 
  AlertCircle, Navigation, Moon, Clock, Calendar, Leaf, Lightbulb
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, Badge, Skeleton } from '../ui/index';
import API from '../../services/api';
import { useFarm } from '../../context/FarmContext';

// Module-level in-memory cache & deduplicated in-flight request promise
let _cachedWeather = null;
const _inFlightWeather = new Map();

const FieldIntelligenceWidget = ({ farmId, lat, lon }) => {
  const { t, i18n } = useTranslation();
  const isTe = (i18n?.language || 'en').startsWith('te');
  const isHi = (i18n?.language || 'en').startsWith('hi');
  const { activeFarm } = useFarm();

  const [data, setData] = useState(_cachedWeather);
  const [loading, setLoading] = useState(!_cachedWeather);
  const [refreshing, setRefreshing] = useState(false);

  // 1-Tap Live Mobile GPS States
  const [useLiveGps, setUseLiveGps] = useState(false);
  const [liveGpsCoords, setLiveGpsCoords] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const fetchWeather = useCallback(async (bypassCache = false, customCoords = null) => {
    if (bypassCache) setRefreshing(true);
    let settled = false;
    // Prevent weather widget from staying stuck in gray loading skeleton on cold backend starts
    const fallbackTimer = setTimeout(() => {
      if (!settled) setLoading(false);
    }, 3000);

    try {
      const activeCoords = customCoords || (useLiveGps ? liveGpsCoords : null);
      const queryLat = activeCoords ? activeCoords.lat : (activeFarm?.latitude ? Number(activeFarm.latitude) : (lat && lat !== 28.6139 ? lat : 16.5062));
      const queryLon = activeCoords ? activeCoords.lon : (activeFarm?.longitude ? Number(activeFarm.longitude) : (lon && lon !== 77.209 ? lon : 80.6480));

      const targetId = activeCoords ? 'live_device_gps' : (farmId || activeFarm?.id || 'default');
      if (targetId === 'default' && !activeCoords) {
        // Avoid redundant default fetch while FarmContext hydrates activeFarm
        settled = true;
        clearTimeout(fallbackTimer);
        setLoading(false);
        return;
      }

      let query = `farm_id=${targetId}`;
      if (queryLat && queryLon) query += `&lat=${queryLat}&lon=${queryLon}`;
      if (bypassCache || activeCoords) query += `&bypass_cache=true`;

      let reqPromise = !bypassCache ? _inFlightWeather.get(query) : null;
      if (!reqPromise) {
        reqPromise = API.get(`/api/intelligence/weather?${query}`).finally(() => {
          _inFlightWeather.delete(query);
        });
        if (!bypassCache) _inFlightWeather.set(query, reqPromise);
      }

      const res = await reqPromise;
      if (res?.data) {
        if (!activeCoords) {
          _cachedWeather = res.data;
        }
        setData(res.data);
      }
    } catch (err) {
      console.error("Field intelligence weather load error:", err);
    } finally {
      settled = true;
      clearTimeout(fallbackTimer);
      setLoading(false);
      setRefreshing(false);
    }
  }, [farmId, activeFarm, lat, lon, useLiveGps, liveGpsCoords]);

  useEffect(() => {
    fetchWeather(false);
  }, [fetchWeather]);

  const handleToggleGps = () => {
    if (useLiveGps) {
      setUseLiveGps(false);
      setLiveGpsCoords(null);
      fetchWeather(false, null);
    } else {
      if (!navigator.geolocation) {
        alert(t('dashboard.weather.gps_not_supported', 'GPS Geolocation is not supported by your browser.'));
        return;
      }
      setGpsLoading(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            lat: Number(pos.coords.latitude.toFixed(4)),
            lon: Number(pos.coords.longitude.toFixed(4))
          };
          setLiveGpsCoords(coords);
          setUseLiveGps(true);
          setGpsLoading(false);
          fetchWeather(true, coords);
        },
        (err) => {
          console.warn("GPS location permission/error:", err);
          setGpsLoading(false);
          alert(t('dashboard.weather.gps_permission_denied', 'Could not retrieve live GPS location. Please check browser location permissions.'));
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
      );
    }
  };

  // Current Hour & Time-of-Day Determination
  const currentHour = new Date().getHours();
  const isNight = currentHour >= 20 || currentHour < 5;
  const isDawn = currentHour >= 5 && currentHour < 8;
  const isDay = currentHour >= 8 && currentHour < 17;
  const isDusk = currentHour >= 17 && currentHour < 20;

  const current = data?.current || { 
    temperature: isNight ? 24 : isDawn ? 26 : isDusk ? 29 : 34, 
    feels_like: isNight ? 25 : isDawn ? 27 : isDusk ? 30 : 36, 
    humidity: isNight ? 85 : 70, 
    rain_probability: 0, 
    wind_speed: isNight ? 4.2 : 6.5 
  };

  const isRain = current.rain_probability > 50;
  const isCloudy = !isRain && current.rain_probability > 25;

  // Determine spray window safety based on wind, rain & time-of-day
  const isWindRainSafe = (current.wind_speed <= 15) && (current.rain_probability <= 30);
  const isSprayActive = isWindRainSafe && (currentHour >= 6 && currentHour <= 11 || currentHour >= 16 && currentHour <= 18);

  const forecast = data?.forecast && data.forecast.length > 0 ? data.forecast.slice(0, 3) : [
    { date: t("auto_te.today_1dd1c5fb7f", "Today"), temp_max: 34, temp_min: 24, rain_probability: 0 },
    { date: t("auto_te.tomorrow_ff9eb8bd8c", "Tomorrow"), temp_max: 35, temp_min: 25, rain_probability: 10 },
    { date: t("auto_te.day_after_5f53ceb539", "Day After"), temp_max: 33, temp_min: 24, rain_probability: 20 },
  ];

  const locationDisplay = activeFarm?.village
    ? `${activeFarm.village}${activeFarm.district ? `, ${activeFarm.district}` : ''}`
    : (activeFarm?.district || activeFarm?.farm_name || data?.location || "Guntur, Andhra Pradesh");

  // Time-of-day dynamic styles for Weather Box
  const weatherTheme = isRain ? {
    period: 'rain',
    iconText: '🌧️',
    title: t("auto_te.rainy_weather_ad906a5a27", "Rainy Weather"),
    desc: t("auto_te.precipitation_expected_in__074167ccbe", "Precipitation expected in field area"),
    cardBorder: 'border-sky-500/40 dark:border-sky-500/50',
    ambientGlow: 'bg-sky-500/15',
    bannerBg: 'bg-gradient-to-r from-sky-950 via-blue-950 to-slate-900 border-sky-400/40 text-sky-100',
    badgeVariant: 'warning',
    badgeText: t("auto_te.rain_radar_a60d4197d5", "Rain Radar")
  } : isNight ? {
    period: 'night',
    iconText: isCloudy ? '☁️' : '🌙',
    title: isCloudy 
      ? (t("auto_te.cloudy_night_d4a74d4119", "Cloudy Night")) 
      : (t("auto_te.clear_night_sky_9d41979420", "Clear Night Sky")),
    desc: t("auto_te.cool_calm_night_74f32cc665", "Cool & calm night"),
    cardBorder: 'border-emerald-500/40 dark:border-emerald-500/50',
    ambientGlow: 'bg-emerald-600/15',
    bannerBg: 'bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 border-emerald-500/40 text-emerald-100',
    badgeVariant: 'healthy',
    badgeText: t("auto_te.night_mode_b24ad9bc2d", "Night Mode")
  } : isDawn ? {
    period: 'dawn',
    iconText: '🌅',
    title: t("auto_te.fresh_morning_dawn_f56b5d34f6", "Fresh Morning Dawn"),
    desc: t("auto_te.crisp_morning_air_cb33b949c3", "Crisp morning air"),
    cardBorder: 'border-amber-500/40 dark:border-amber-500/50',
    ambientGlow: 'bg-amber-500/15',
    bannerBg: 'bg-gradient-to-r from-amber-950 via-orange-950 to-slate-900 border-amber-400/50 text-amber-100',
    badgeVariant: 'warning',
    badgeText: t("auto_te.morning_dawn_71d3de3374", "Morning Dawn")
  } : isDusk ? {
    period: 'dusk',
    iconText: '🌇',
    title: t("auto_te.pleasant_evening_twilight_0bf33a7a1b", "Pleasant Evening Twilight"),
    desc: t("auto_te.cool_evening_breeze_39cdd26a6f", "Cool evening breeze"),
    cardBorder: 'border-orange-500/40 dark:border-orange-500/50',
    ambientGlow: 'bg-orange-500/15',
    bannerBg: 'bg-gradient-to-r from-orange-950 via-rose-950 to-slate-900 border-orange-400/50 text-orange-100',
    badgeVariant: 'warning',
    badgeText: t("auto_te.evening_dusk_0a710acd82", "Evening Dusk")
  } : {
    period: 'day',
    iconText: isCloudy ? '⛅' : '☀️',
    title: isCloudy ? (t("auto_te.partly_cloudy_aa333f460a", "Partly Cloudy")) : (t("auto_te.bright_sunshine_f07e97b531", "Bright Sunshine")),
    desc: t("auto_te.good_sunlight_for_crop_gro_4faf6676bf", "Good sunlight for crop growth"),
    cardBorder: 'border-amber-400/40 dark:border-amber-500/40',
    ambientGlow: 'bg-amber-400/15',
    bannerBg: 'bg-gradient-to-r from-amber-50 via-yellow-50 to-emerald-50/50 dark:from-slate-900 dark:via-slate-900/90 dark:to-slate-850 border-amber-300 dark:border-slate-800 text-slate-900 dark:text-white',
    badgeVariant: 'healthy',
    badgeText: t("auto_te.day_sunshine_04cbb4b0ba", "Day Sunshine")
  };

  if (loading && !data) {
    return (
      <div className="grid lg:grid-cols-2 gap-5 sm:gap-6 w-full">
        <Card glass className="p-5 sm:p-6 border-slate-200/90 dark:border-slate-800 rounded-3xl space-y-4 animate-pulse">
          <Skeleton className="h-6 w-48 rounded-xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </Card>
        <Card glass className="p-5 sm:p-6 border-slate-200/90 dark:border-slate-800 rounded-3xl space-y-4 animate-pulse">
          <Skeleton className="h-6 w-48 rounded-xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </Card>
      </div>
    );
  }

  return (
    <div className="grid lg:grid-cols-2 gap-5 sm:gap-6 w-full items-stretch">
      {/* ══════════════════════════════════════════════════════════════════
          BOX 1: Dedicated Farm Weather & Rain Forecast Box (Animated & Time-Aware)
      ══════════════════════════════════════════════════════════════════ */}
      <Card hover className={`p-4 sm:p-5 border-2 ${weatherTheme.cardBorder} bg-white/95 dark:bg-[#07111e]/95 backdrop-blur-xl rounded-3xl shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 relative overflow-hidden`}>
        {/* Ambient weather glow */}
        <div className={`absolute top-0 right-0 w-72 h-72 ${weatherTheme.ambientGlow} rounded-full blur-3xl pointer-events-none transition-all duration-700`} />

        {/* Box 1 Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3 flex-wrap gap-2 relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30 shadow-xs">
              {isRain ? <CloudRain className="w-5 h-5" /> : isNight ? <Moon className="w-5 h-5" /> : isCloudy ? <Cloud className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  {t("auto_te.farm_weather_4d2516b6bf", "Farm Weather")}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-300/80 dark:border-indigo-700">
                  {weatherTheme.badgeText}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1 mt-0.5">
                <MapPin className={`w-3.5 h-3.5 shrink-0 ${useLiveGps ? 'text-emerald-500 animate-bounce' : 'text-sky-500'}`} />
                <span className={useLiveGps ? 'text-emerald-700 dark:text-emerald-300 font-black' : ''}>
                  {useLiveGps
                    ? `${data?.location || (t("auto_te.current_mobile_location_de339b8443", "Current Mobile Location"))} (${liveGpsCoords?.lat}°, ${liveGpsCoords?.lon}°)`
                    : locationDisplay}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* 1-Tap Live GPS vs Farm Location Switcher */}
            <button
              type="button"
              onClick={handleToggleGps}
              disabled={gpsLoading || refreshing}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black transition-all cursor-pointer select-none active:scale-95 ${
                useLiveGps
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-400 shadow-md shadow-emerald-500/30'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-500/40'
              }`}
              title={useLiveGps ? (t("auto_te.switch_back_to_registered__b8ff41336c", "Switch back to Registered Farm")) : (t("auto_te.switch_to_live_mobile_gps_70a91b15b0", "Switch to Live Mobile GPS"))}
            >
              <Navigation className={`w-3.5 h-3.5 ${useLiveGps ? 'fill-current animate-pulse' : ''} ${gpsLoading ? 'animate-spin' : ''}`} />
              <span>
                {gpsLoading
                  ? (t("auto_te.locating_f35dd3e42c", "Locating...")) 
                  : (useLiveGps ? (t("auto_te.live_gps_9f5474548e", "Live GPS")) : (t("auto_te.phone_gps_7263501039", "Phone GPS")))}
              </span>
            </button>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={() => fetchWeather(true)}
              disabled={refreshing || gpsLoading}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-sky-500 transition-colors cursor-pointer"
              title={t("auto_te.refresh_weather_2633a0ae92", "Refresh Weather")}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Real-Time Weather Hero Banner (Animated & Time-Color Styled) */}
        <div className={`p-4 rounded-2xl border ${weatherTheme.bannerBg} flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10 transition-all duration-500`}>
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/10 dark:bg-white/5 border border-white/20 flex items-center justify-center shrink-0 shadow-lg">
              {isRain ? (
                <CloudRain className="w-6 h-6 text-sky-300" />
              ) : isNight ? (
                <Moon className="w-6 h-6 text-amber-200" />
              ) : isCloudy ? (
                <Cloud className="w-6 h-6 text-sky-200" />
              ) : (
                <Sun className="w-6 h-6 text-amber-400" />
              )}
            </div>

            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-black tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
                  {Math.round(current.temperature)}°C
                </span>
              </div>
              <span className="text-sm font-black block mt-0.5 tracking-wide">
                {weatherTheme.title}
              </span>
              <p className="text-xs font-semibold opacity-85 mt-0.5">
                {weatherTheme.desc}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Farmer-Friendly Weather Indicators */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 relative z-10">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-center">
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              {t("auto_te.humidity_ddab800b54", "Humidity")}
            </span>
            <span className="text-sm font-black text-slate-900 dark:text-white mt-1 inline-flex items-center justify-center gap-1">
              <Droplets className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              {current.humidity}%
            </span>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5">
              {current.humidity > 80 ? (t("auto_te.high_dew_a5e420512c", "High / Dew")) : (t("auto_te.optimal_cb61fef1e5", "Optimal"))}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-center">
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              {t("auto_te.rain_chance_916a2c8496", "Rain Chance")}
            </span>
            <span className="text-sm font-black text-slate-900 dark:text-white mt-1 inline-flex items-center justify-center gap-1">
              <CloudRain className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              {current.rain_probability}%
            </span>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5">
              {current.rain_probability <= 20 ? (t("auto_te.no_rain_safe_172d3ba12f", "No Rain (Safe)")) : (t("auto_te.rain_risk_2ea408ec08", "Rain Risk"))}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-center">
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              {t("auto_te.wind_speed_81201b0a9e", "Wind Speed")}
            </span>
            <span className="text-sm font-black text-slate-900 dark:text-white mt-1 inline-flex items-center justify-center gap-1">
              <Wind className="w-3.5 h-3.5 text-teal-500 shrink-0" />
              {current.wind_speed} km/h
            </span>
            <span className="text-[10px] font-bold text-sky-600 dark:text-sky-400 block mt-0.5">
              {current.wind_speed <= 10 ? (t("auto_te.gentle_breeze_2398ca6145", "Gentle Breeze")) : (t("auto_te.moderate_wind_d0facc9670", "Moderate Wind"))}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-center">
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              {isNight ? (t("auto_te.night_air_bd8ab92520", "Night Air")) : (t("auto_te.sun_uv_ca67e897ac", "Sun / UV"))}
            </span>
            <span className="text-sm font-black text-slate-900 dark:text-white mt-1 inline-flex items-center justify-center gap-1">
              {isNight ? <Moon className="w-3.5 h-3.5 text-amber-400 shrink-0" /> : <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
              {isNight ? t("dashboard.night_air_cool", "Cool") : '6 / 10'}
            </span>
            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block mt-0.5">
              {isNight ? (t("auto_te.pleasant_0ddb84200a", "Pleasant")) : (t("auto_te.normal_960b44c579", "Normal"))}
            </span>
          </div>
        </div>

        {/* 3-Day Farmer Rain Forecast */}
        <div className="relative z-10">
          <span className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-2">
            <Calendar className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>{t("auto_te.3_day_rain_forecast_c1120c1db8", "3-Day Rain Forecast:")}</span>
          </span>
          <div className="grid grid-cols-3 gap-2">
            {forecast.map((f, idx) => (
              <div key={idx} className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center space-y-0.5">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">{f.date}</span>
                <span className="text-xs font-black text-slate-900 dark:text-white block">{f.temp_max}° / {f.temp_min}°</span>
                <span className={`text-[10px] font-extrabold block ${f.rain_probability > 30 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {f.rain_probability}% {t("auto_te.rain_de4eda51f4", "Rain")}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* ══════════════════════════════════════════════════════════════════
          BOX 2: Dedicated Spray Safety Window & Crop Protection Box (Time-Aware)
      ══════════════════════════════════════════════════════════════════ */}
      <Card hover className="p-4 sm:p-5 border-2 border-emerald-500/40 dark:border-emerald-500/30 bg-white/95 dark:bg-[#07111e]/95 backdrop-blur-xl rounded-3xl shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 relative overflow-hidden">
        {/* Ambient spray safety glow */}
        <div className={`absolute top-0 right-0 w-72 h-72 ${isNight ? 'bg-emerald-900/15' : 'bg-emerald-500/10'} rounded-full blur-3xl pointer-events-none transition-all duration-700`} />

        {/* Box 2 Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3 flex-wrap gap-2 relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {t("auto_te.crop_spraying_window_e868c3ebff", "Crop Spraying Window")}
              </h3>
            </div>
          </div>

          <div className={`px-3 py-1 rounded-xl border text-xs font-black flex items-center gap-1.5 shadow-xs ${
            isNight
              ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
              : isSprayActive
              ? 'bg-emerald-100 dark:bg-emerald-950/80 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
              : 'bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300'
          }`}>
            <span className={`w-2 h-2 rounded-full ${isNight ? 'bg-emerald-400 animate-pulse' : isSprayActive ? 'bg-emerald-500 animate-ping' : 'bg-amber-500'}`} />
            <span>
              {isNight
                ? t("dashboard.spray_status_hold_night", "Night Hold • Dew")
                : isSprayActive
                ? t("dashboard.spray_status_open", "Safe Window Open")
                : t("dashboard.spray_status_pause_heat", "Heat Hold • Pause")}
            </span>
          </div>
        </div>

        {/* Big Farmer Status Banner (Clean Emerald & Dark Slate — Zero Clutter) */}
        <div className={`p-4 rounded-2xl border-2 relative z-10 transition-all duration-500 ${
          isNight
            ? 'bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 border-emerald-500/50 text-white shadow-xl shadow-emerald-950/30'
            : isSprayActive
            ? 'bg-emerald-500/15 border-emerald-500/40 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100 shadow-md'
            : 'bg-amber-500/15 border-amber-500/40 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100 shadow-md'
        }`}>
          <div className="flex items-center gap-3.5">
            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
              isNight
                ? 'bg-emerald-500/20 border-emerald-400/40 text-amber-200 shadow-md'
                : isSprayActive
                ? 'bg-emerald-500/20 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                : 'bg-amber-500/20 border-amber-500/30 text-amber-600 dark:text-amber-300'
            }`}>
              {isNight
                ? <Moon className="w-5 h-5" />
                : isSprayActive
                ? <CheckCircle2 className="w-5 h-5" />
                : <AlertCircle className="w-5 h-5" />}
            </div>
            <div>
              <h4 className={`text-base sm:text-lg font-black tracking-tight leading-snug ${
                isNight
                  ? 'text-white'
                  : isSprayActive
                  ? 'text-emerald-950 dark:text-white'
                  : 'text-amber-950 dark:text-white'
              }`}>
                {isNight
                  ? t("dashboard.do_not_spray_night", "Do Not Spray at Night")
                  : isSprayActive
                  ? t("dashboard.safe_to_spray_now", "Safe to Spray Right Now")
                  : t("dashboard.pause_midday_heat", "Pause Spraying (Midday Heat)")}
              </h4>
              <p className={`text-xs font-semibold mt-1 leading-relaxed ${
                isNight
                  ? 'text-emerald-200/90'
                  : isSprayActive
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-amber-900 dark:text-amber-300'
              }`}>
                {isNight
                  ? (t("auto_te.heavy_night_dew_washes_spr_40b3815889", "Heavy night dew washes spray away. Safe window reopens tomorrow at 7:30 AM."))
                  : isSprayActive
                  ? (t("auto_te.gentle_breeze_and_cool_tem_c0f0273118", "Gentle breeze and cool temperature ensure maximum chemical absorption."))
                  : (t("auto_te.midday_heat_evaporates_spr_61b38a51fe", "Midday heat evaporates spray and burns leaves. Resume at 4:00 PM."))}
              </p>
            </div>
          </div>
        </div>

        {/* 3 Simple Farmer Points (Direct, 1-Line, Zero Complex Text) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 relative z-10">
          {isNight ? (
            <>
              {/* Point 1: Leaves Closed */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <Leaf className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                    {t("auto_te.leaves_closed_ab58ac37e4", "Leaves Closed")}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                    {t("auto_te.medicine_won_t_absorb_5e053fbb8f", "Medicine won't absorb")}
                  </span>
                </div>
              </div>

              {/* Point 2: Night Dew */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center shrink-0">
                  <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                    {t("auto_te.heavy_night_dew_e3b707ee30", "Heavy Night Dew")}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                    {t("auto_te.washes_spray_off_e1f7460ba0", "Washes spray off")}
                  </span>
                </div>
              </div>

              {/* Point 3: Best Time */}
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/80 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-emerald-950 dark:text-emerald-200 block">
                    {t("auto_te.best_time_7c11266129", "Best Time")}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block">
                    {t("auto_te.tomorrow_7_30_am_cb46774014", "Tomorrow 7:30 AM")}
                  </span>
                </div>
              </div>
            </>
          ) : isSprayActive ? (
            <>
              {/* Daytime Safe Point 1: Wind */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0">
                  <Wind className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                    {t("auto_te.gentle_wind_v0_km_h_22419c94ce", { defaultValue: "Gentle Wind ({{v0}} km/h)", v0: current.wind_speed })}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                    {t("auto_te.won_t_drift_away_dcddd61287", "Won't drift away")}
                  </span>
                </div>
              </div>

              {/* Daytime Safe Point 2: Rain */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                  <CloudRain className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                    {t("auto_te.zero_rain_v0_8462d512d7", { defaultValue: "Zero Rain ({{v0}}%)", v0: current.rain_probability })}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                    {t("auto_te.won_t_wash_off_a6e6bfff7e", "Won't wash off")}
                  </span>
                </div>
              </div>

              {/* Daytime Safe Point 3: Leaves Ready */}
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/80 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Leaf className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-emerald-950 dark:text-emerald-200 block">
                    {t("auto_te.dry_crop_foliage_248659e86a", "Dry Crop Foliage")}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block">
                    {t("auto_te.100_absorption_13e55f9c3f", "100% absorption")}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Midday Heat Point 1 */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <Sun className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                    {t("auto_te.midday_sun_147713bf5e", "Midday Sun")}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                    {t("auto_te.chemical_evaporates_ff8acbb95b", "Chemical evaporates")}
                  </span>
                </div>
              </div>

              {/* Midday Heat Point 2 */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                    {t("auto_te.crop_safety_b530a2524c", "Crop Safety")}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                    {t("auto_te.prevents_leaf_burn_0086de9f9f", "Prevents leaf burn")}
                  </span>
                </div>
              </div>

              {/* Midday Heat Point 3 */}
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black text-amber-950 dark:text-amber-200 block">
                    {t("auto_te.next_window_e2138f7201", "Next Window")}
                  </span>
                  <span className="text-[11px] font-bold text-amber-800 dark:text-amber-400 block">
                    {t("auto_te.today_4_00_pm_a97c2788dd", "Today 4:00 PM")}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Full Non-Truncated Farmer Tip */}
        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/80 text-xs font-semibold text-emerald-950 dark:text-emerald-200 flex items-start gap-2.5 relative z-10 shadow-xs">
          <Lightbulb className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            {isNight
              ? (t("auto_te.farmer_tip_morning_sprayin_e40d77160c", "Farmer Tip: Morning spraying clears dew and gives maximum crop protection with less chemical."))
              : isSprayActive
              ? (t("auto_te.farmer_tip_complete_your_s_d38423e000", "Farmer Tip: Complete your spraying before 11:30 AM to avoid midday heat evaporation."))
              : (t("auto_te.farmer_tip_evening_spray_a_865e31ac3b", "Farmer Tip: Evening spray after 4:00 PM prevents leaf burn and chemical loss."))}
          </span>
        </div>
      </Card>
    </div>
  );
};

export default FieldIntelligenceWidget;