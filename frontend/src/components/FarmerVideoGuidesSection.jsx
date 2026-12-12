import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Globe,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  Smartphone,
  Sparkles,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import guidesContent from '../data/videoGuidesContent.json';
import guidesTimings from '../data/videoGuidesTimings.json';

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

const GUIDE_TABS = [
  {
    id: 'signup',
    shortTitle: 'How to Sign Up',
    badge: '4 Steps • Mobile UI',
    icon: UserPlus,
    ctaTo: '/register',
    ctaLabel: 'Create Free Account',
  },
  {
    id: 'first-scan',
    shortTitle: 'Your First AI Scan',
    badge: '4 Steps • Mobile UI',
    icon: ScanLine,
    ctaTo: '/login?redirect=%2Fupload',
    ctaLabel: 'Open AI Scan Center',
  },
];

const waitForMediaReady = (mediaEl, timeoutMs = 1500) =>
  new Promise((resolve) => {
    if (!mediaEl) return resolve();
    if (mediaEl.readyState >= 2 && !mediaEl.seeking) return resolve();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      mediaEl.removeEventListener('canplay', finish);
      mediaEl.removeEventListener('seeked', finish);
      mediaEl.removeEventListener('loadeddata', finish);
      mediaEl.removeEventListener('error', finish);
      resolve();
    };
    mediaEl.addEventListener('canplay', finish);
    mediaEl.addEventListener('seeked', finish);
    mediaEl.addEventListener('loadeddata', finish);
    mediaEl.addEventListener('error', finish);
    setTimeout(finish, timeoutMs);
  });

const FarmerVideoGuidesSection = () => {
  const { i18n } = useTranslation();
  const languagesMap = guidesContent?.languages || {};
  const supportedCodes = useMemo(() => Object.keys(languagesMap), [languagesMap]);

  const normalizeLang = useCallback(
    (raw) => {
      const code = String(raw || 'en').split('-')[0].toLowerCase().trim();
      return supportedCodes.includes(code) ? code : 'en';
    },
    [supportedCodes]
  );

  const [activeGuideId, setActiveGuideId] = useState('signup');
  const [voiceLang, setVoiceLang] = useState(() => normalizeLang(i18n?.language));
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const videoRef = useRef(null);
  const audioRef = useRef(null);

  const activeGuideRef = useRef(activeGuideId);
  const voiceLangRef = useRef(voiceLang);
  const activeStepRef = useRef(activeStepIdx);
  const isPlayingRef = useRef(isPlaying);
  const isMutedRef = useRef(isMuted);
  const playSeqRef = useRef(0);
  const rafRef = useRef(null);

  useEffect(() => {
    activeGuideRef.current = activeGuideId;
  }, [activeGuideId]);

  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    setVoiceLang(normalizeLang(i18n?.language));
  }, [i18n?.language, normalizeLang]);

  const getVideoMetaFor = useCallback((guideId, langCode) => {
    const gTiming = guidesTimings?.[guideId];
    if (!gTiming) return null;
    const perLang = gTiming.videos?.[langCode] || gTiming.videos?.en || Object.values(gTiming.videos || {})[0];
    return {
      videoUrl: perLang?.videoUrl || `/guides/videos/${guideId}-${langCode}.webm`,
      durationSec: Number(perLang?.durationSec || gTiming.durationSec || 35),
      steps: perLang?.steps || gTiming.steps || [],
      audioDurations: gTiming.audioDurations || {},
    };
  }, []);

  const currentGuide = useMemo(() => {
    const content = guidesContent?.guides?.[activeGuideId];
    const vMeta = getVideoMetaFor(activeGuideId, voiceLang);
    if (!content || !vMeta) return null;

    const mergedSteps = (content.steps || []).map((st, idx) => {
      const tStep = vMeta.steps?.[idx] || { startSec: 0, endSec: vMeta.durationSec || 10 };
      return {
        ...st,
        startSec: Number(tStep.startSec || 0),
        endSec: Number(tStep.endSec || vMeta.durationSec || 10),
      };
    });

    return {
      ...content,
      videoUrl: vMeta.videoUrl,
      durationSec: vMeta.durationSec,
      audioDurations: vMeta.audioDurations,
      steps: mergedSteps,
    };
  }, [activeGuideId, voiceLang, getVideoMetaFor]);

  const getStepTimingInfo = useCallback(
    (guideId, stepIdx, langCode) => {
      const vMeta = getVideoMetaFor(guideId, langCode);
      const step = vMeta?.steps?.[stepIdx];
      const startSec = Number(step?.startSec || 0);
      const endSec = Number(step?.endSec || vMeta?.durationSec || 10);
      const videoStepDur = Math.max(0.5, endSec - startSec);
      const recordedAudioDur = Number(vMeta?.audioDurations?.[langCode]?.[stepIdx] || 0);
      const audioStepDur = recordedAudioDur > 0.2 ? recordedAudioDur : videoStepDur;
      const baseRate = clamp(videoStepDur / audioStepDur, 0.55, 1.75);
      return { startSec, endSec, videoStepDur, audioStepDur, baseRate };
    },
    [getVideoMetaFor]
  );

  const stopAllPlayback = useCallback(() => {
    playSeqRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.playbackRate = 1;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  const startFromStep = useCallback(
    async (guideId, stepIdx, langCode, muted, { seekVideo = true, expectedVideoUrl = null } = {}) => {
      const seq = ++playSeqRef.current;

      // Allow React 1 frame to mount the new <video src> when switching languages
      if (expectedVideoUrl) {
        await new Promise((r) => setTimeout(r, 40));
      }

      const videoEl = videoRef.current;
      const audioEl = audioRef.current;
      if (!videoEl) return;

      const { startSec, baseRate } = getStepTimingInfo(guideId, stepIdx, langCode);

      activeStepRef.current = stepIdx;
      setActiveStepIdx(stepIdx);
      isPlayingRef.current = true;
      setIsPlaying(true);

      videoEl.pause();
      if (audioEl) audioEl.pause();

      if (seekVideo) {
        videoEl.currentTime = startSec + 0.01;
        setCurrentTime(startSec);
      }
      videoEl.playbackRate = muted ? 1.0 : baseRate;

      if (!muted && audioEl) {
        audioEl.src = `/guides/audio/${guideId}/${langCode}/step${stepIdx + 1}.mp3`;
        audioEl.currentTime = 0;
        audioEl.load();
        await Promise.all([waitForMediaReady(videoEl, 1500), waitForMediaReady(audioEl, 1500)]);
      } else {
        await waitForMediaReady(videoEl, 1500);
      }

      if (playSeqRef.current !== seq || !isPlayingRef.current) return;

      const vPlay = videoEl.play();
      if (vPlay && typeof vPlay.catch === 'function') vPlay.catch(() => {});

      if (!muted && audioEl) {
        const aPlay = audioEl.play();
        if (aPlay && typeof aPlay.catch === 'function') aPlay.catch(() => {});
      }
    },
    [getStepTimingInfo]
  );

  // 60fps Phase-Locked Loop keeping video playback rate synchronized to voice narration
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const videoEl = videoRef.current;
      const audioEl = audioRef.current;
      const guideId = activeGuideRef.current;
      const stepIdx = activeStepRef.current;
      const langCode = voiceLangRef.current;
      const vMeta = getVideoMetaFor(guideId, langCode);
      const steps = vMeta?.steps || [];

      if (videoEl && steps[stepIdx] && isPlayingRef.current) {
        const vTime = videoEl.currentTime;
        setCurrentTime(vTime);

        const { startSec, endSec, videoStepDur, audioStepDur, baseRate } = getStepTimingInfo(
          guideId,
          stepIdx,
          langCode
        );

        if (!isMutedRef.current && audioEl && !audioEl.ended && audioEl.readyState >= 2) {
          const liveAudioDur =
            audioEl.duration && Number.isFinite(audioEl.duration) && audioEl.duration > 0.2
              ? audioEl.duration
              : audioStepDur;
          const audioFrac = clamp(audioEl.currentTime / liveAudioDur, 0, 1);
          const expectedVideoTime = startSec + audioFrac * videoStepDur;
          const drift = vTime - expectedVideoTime;

          if (Math.abs(drift) > 1.4 && !videoEl.seeking) {
            videoEl.currentTime = expectedVideoTime;
          } else {
            videoEl.playbackRate = clamp(baseRate - drift * 0.65, 0.5, 1.85);
          }

          if (vTime >= endSec - 0.06 && !videoEl.paused) {
            videoEl.pause();
          } else if (vTime < endSec - 0.08 && videoEl.paused && !audioEl.paused) {
            videoEl.play().catch(() => {});
          }
        } else if (isMutedRef.current) {
          videoEl.playbackRate = 1.0;
          if (vTime >= endSec - 0.06 && stepIdx + 1 < steps.length) {
            const nextIdx = stepIdx + 1;
            activeStepRef.current = nextIdx;
            setActiveStepIdx(nextIdx);
          }
        }
      }

      if (isPlayingRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, getStepTimingInfo, getVideoMetaFor]);

  const handleGuideSwitch = (nextGuideId) => {
    if (nextGuideId === activeGuideId) return;
    stopAllPlayback();
    activeStepRef.current = 0;
    setActiveStepIdx(0);
    setCurrentTime(0);
    setVideoDuration(0);
    setActiveGuideId(nextGuideId);
  };

  const handleLanguageChange = (nextLang) => {
    if (nextLang === voiceLang) return;
    const wasPlaying = isPlayingRef.current;
    const curStep = activeStepRef.current;

    if (audioRef.current) audioRef.current.pause();
    if (videoRef.current) videoRef.current.pause();

    setVoiceLang(nextLang);
    voiceLangRef.current = nextLang;
    setVideoDuration(0);

    const nextMeta = getVideoMetaFor(activeGuideRef.current, nextLang);
    const nextStart = Number(nextMeta?.steps?.[curStep]?.startSec || 0);
    setCurrentTime(nextStart);

    if (wasPlaying) {
      startFromStep(activeGuideRef.current, curStep, nextLang, isMutedRef.current, {
        seekVideo: true,
        expectedVideoUrl: nextMeta?.videoUrl,
      });
    }
  };

  const handlePlayPause = () => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (!videoEl || !currentGuide) return;

    if (isPlayingRef.current) {
      playSeqRef.current += 1;
      videoEl.pause();
      if (audioEl) audioEl.pause();
      isPlayingRef.current = false;
      setIsPlaying(false);
      return;
    }

    if (videoEl.ended || videoEl.currentTime >= (videoEl.duration || currentGuide.durationSec) - 0.25) {
      startFromStep(activeGuideId, 0, voiceLang, isMuted, { seekVideo: true });
      return;
    }

    isPlayingRef.current = true;
    setIsPlaying(true);
    const { baseRate } = getStepTimingInfo(activeGuideId, activeStepRef.current, voiceLang);
    videoEl.playbackRate = isMuted ? 1.0 : baseRate;
    videoEl.play().catch(() => {});

    if (!isMuted && audioEl) {
      if (audioEl.src && !audioEl.ended && audioEl.currentTime > 0) {
        audioEl.play().catch(() => {});
      } else {
        startFromStep(activeGuideId, activeStepRef.current, voiceLang, false, { seekVideo: true });
      }
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;

    if (nextMuted) {
      if (audioRef.current) audioRef.current.pause();
      if (videoRef.current) {
        videoRef.current.playbackRate = 1.0;
        if (isPlayingRef.current && videoRef.current.paused) {
          videoRef.current.play().catch(() => {});
        }
      }
    } else if (isPlayingRef.current) {
      startFromStep(activeGuideRef.current, activeStepRef.current, voiceLangRef.current, false, {
        seekVideo: true,
      });
    }
  };

  const handleAudioEnded = () => {
    if (!isPlayingRef.current || isMutedRef.current || !currentGuide) return;
    const curIdx = activeStepRef.current;
    const nextIdx = curIdx + 1;

    if (nextIdx < currentGuide.steps.length) {
      startFromStep(activeGuideRef.current, nextIdx, voiceLangRef.current, false, { seekVideo: true });
    } else {
      stopAllPlayback();
    }
  };

  const handleVideoEnded = () => {
    if (!isMutedRef.current && audioRef.current && !audioRef.current.paused && !audioRef.current.ended) {
      return;
    }
    stopAllPlayback();
  };

  useEffect(() => {
    return () => {
      playSeqRef.current += 1;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioRef.current) audioRef.current.pause();
    };
  }, []);

  if (!currentGuide) return null;

  const activeTabMeta = GUIDE_TABS.find((t) => t.id === activeGuideId) || GUIDE_TABS[0];
  const currentStep = currentGuide.steps[activeStepIdx] || currentGuide.steps[0];
  const currentCaption = currentStep?.captions?.[voiceLang] || currentStep?.captions?.en || '';
  const guideTitle = currentGuide.title?.[voiceLang] || currentGuide.title?.en || activeTabMeta.shortTitle;
  const totalSec = videoDuration || currentGuide.durationSec || 1;
  const progressPct = clamp((currentTime / totalSec) * 100, 0, 100);

  return (
    <section
      id="video-guides"
      className="relative py-20 px-4 sm:px-6 bg-gradient-to-b from-[#060a10] via-[#091521] to-[#060a10] border-t border-white/10"
    >
      <audio ref={audioRef} preload="auto" onEnded={handleAudioEnded} onError={handleAudioEnded} />

      <div className="max-w-7xl mx-auto space-y-8">
        {/* Section Header + Guide Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-bold tracking-wide">
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mobile Screen Guides • 8 Languages</span>
            </div>
            <h2
              className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Watch How to Sign Up &amp; Do Your First Scan
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Every language has its own dedicated mobile-screen video translated inside the app—paired word-for-word with voice narration and live subtitles.
            </p>
          </div>

          {/* 2-Guide Switcher */}
          <div
            role="tablist"
            aria-label="Farmer Video Walkthroughs"
            className="grid grid-cols-2 sm:inline-flex p-1.5 rounded-2xl bg-white/[0.04] border border-white/10 gap-1.5 backdrop-blur-md w-full lg:w-auto"
          >
            {GUIDE_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeGuideId === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleGuideSwitch(tab.id)}
                  className={`flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-emerald-500 text-[#05120c] shadow-lg shadow-emerald-500/25'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{tab.shortTitle}</span>
                  <span
                    className={`hidden sm:inline text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                      selected ? 'bg-[#05120c]/15 text-[#05120c]' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Instant 8-Language Localized Video + Voice Selector */}
        <div className="p-3.5 sm:p-4 rounded-2xl bg-white/[0.03] border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300 shrink-0">
            <Globe className="w-4 h-4" aria-hidden="true" />
            <span>Choose App Screen &amp; Voice Language:</span>
          </div>
          <div className="grid grid-cols-4 sm:flex sm:flex-wrap gap-1.5 w-full sm:w-auto">
            {supportedCodes.map((code) => {
              const langObj = languagesMap[code];
              const isSelected = voiceLang === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLanguageChange(code)}
                  className={`px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border transition-all cursor-pointer text-center truncate ${
                    isSelected
                      ? 'bg-emerald-500 text-[#05120c] border-emerald-300 shadow-md shadow-emerald-500/20'
                      : 'bg-white/[0.04] hover:bg-white/[0.1] text-slate-200 border-white/10'
                  }`}
                >
                  {langObj?.nativeName || code.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Mobile Phone Video Frame + Steps/Captions Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left (5 cols): Realistic Smartphone Bezel Container */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[320px] rounded-[2.6rem] border-[6px] border-slate-800 bg-[#050b12] p-2 shadow-[0_25px_70px_rgba(0,0,0,0.75)] ring-1 ring-emerald-500/25 relative">
              {/* Subtle top speaker notch */}
              <div className="w-24 h-4 bg-slate-900 rounded-full mx-auto mb-1.5 flex items-center justify-center border border-white/5">
                <span className="w-8 h-1 rounded-full bg-slate-700" />
              </div>

              <div className="relative rounded-[2rem] overflow-hidden bg-black aspect-[390/844]">
                <video
                  ref={videoRef}
                  key={currentGuide.videoUrl}
                  src={currentGuide.videoUrl}
                  muted
                  playsInline
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    const vid = e.currentTarget;
                    setVideoDuration(vid.duration || currentGuide.durationSec);
                    if (!isPlayingRef.current && vid.currentTime < 0.1) {
                      vid.currentTime = 0.5;
                    }
                  }}
                  onEnded={handleVideoEnded}
                  onClick={handlePlayPause}
                  className="w-full h-full object-cover cursor-pointer"
                />

                {/* Language indicator pill on phone screen */}
                <span className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/75 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 backdrop-blur-md">
                  {languagesMap[voiceLang]?.nativeName} Mobile
                </span>

                {/* Initial Center Play Overlay when paused at 0s */}
                {!isPlaying && currentTime < 0.2 && (
                  <button
                    type="button"
                    onClick={handlePlayPause}
                    aria-label={`Play ${activeTabMeta.shortTitle} mobile guide`}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/55 hover:bg-black/45 transition-colors cursor-pointer group px-4 text-center"
                  >
                    <span className="w-16 h-16 rounded-full bg-emerald-500 group-hover:bg-emerald-400 text-[#05120c] flex items-center justify-center shadow-2xl shadow-emerald-500/40 group-hover:scale-105 transition-all">
                      <Play className="w-7 h-7 ml-1 fill-current" />
                    </span>
                    <span className="px-3.5 py-1.5 rounded-full bg-black/85 border border-white/15 text-xs font-bold text-white backdrop-blur-md">
                      Watch in {languagesMap[voiceLang]?.nativeName}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right (7 cols): Live Subtitle, Playback Controls, and 4 Step Chapters */}
          <div className="lg:col-span-7 rounded-3xl bg-white/[0.03] border border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-5">
            {/* Title & Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold text-emerald-300">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>{languagesMap[voiceLang]?.nativeName} UI + Voice</span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-white">{guideTitle}</h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                  <span>{isMuted ? 'Muted' : 'Voice On'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => startFromStep(activeGuideId, 0, voiceLang, isMuted, { seekVideo: true })}
                  className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  aria-label="Replay walkthrough from start"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Replay</span>
                </button>
              </div>
            </div>

            {/* Active Spoken Subtitle Box */}
            <div className="p-4 rounded-2xl bg-emerald-500/[0.09] border border-emerald-500/25 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-black text-emerald-300 uppercase tracking-wider">
                <span>Step {activeStepIdx + 1} of {currentGuide.steps.length} • {currentStep?.stepLabel}</span>
                <span className="font-mono text-slate-300">{Math.floor(currentTime)}s / {Math.round(totalSec)}s</span>
              </div>
              <p className="text-sm sm:text-base font-semibold text-white leading-relaxed">
                {currentCaption}
              </p>

              {/* Progress + Main Play/Pause */}
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handlePlayPause}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#05120c] text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>{isPlaying ? 'Pause' : 'Play Guide'}</span>
                </button>
                <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-100"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 4 Interactive Steps */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentGuide.steps.map((step, idx) => {
                const isActive = activeStepIdx === idx;
                const stepCaption = step.captions?.[voiceLang] || step.captions?.en || '';
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => startFromStep(activeGuideId, idx, voiceLang, isMuted, { seekVideo: true })}
                    className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                      isActive
                        ? 'bg-emerald-500/15 border-emerald-400/50 shadow-md'
                        : 'bg-white/[0.02] border-white/8 hover:bg-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-xl text-xs font-black flex items-center justify-center shrink-0 mt-0.5 ${
                        isActive
                          ? 'bg-emerald-500 text-[#05120c]'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-extrabold ${isActive ? 'text-emerald-300' : 'text-white'}`}>
                          {step.stepLabel}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {Math.round(step.startSec)}s
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                        {stepCaption}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Real smartphone UI &amp; voice recorded in all 8 languages</span>
              </div>
              <Link
                to={activeTabMeta.ctaTo}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black text-center transition-all shadow-lg shadow-emerald-600/20 shrink-0"
              >
                {activeTabMeta.ctaLabel} →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default FarmerVideoGuidesSection;
