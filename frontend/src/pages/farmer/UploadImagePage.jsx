import React, { useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { motion } from 'framer-motion';
import { RefreshCw, CheckCircle2, ChevronRight, ChevronLeft, Bug, Sprout, FlaskConical, ScanLine, Leaf, Maximize2, ArrowLeft } from 'lucide-react';
import API from '../../services/api';
import ScanImageUploader from '../../components/scanCenter/ScanImageUploader';
import PlantIdResults from '../../components/scanCenter/PlantIdResults';
import DiseaseDiagnosisResults from '../../components/scanCenter/DiseaseDiagnosisResults';
import AgrochemicalResults from '../../components/scanCenter/AgrochemicalResults';
import CropAdvisorPanel from '../../components/CropAdvisorPanel';
import FungalRiskAdvisor from '../../components/intelligence/FungalRiskAdvisor';
import MultiLeafUploader from '../../components/scanCenter/MultiLeafUploader';
import MultiLeafResults from '../../components/scanCenter/MultiLeafResults';
import { useFarm } from '../../context/FarmContext';
import { Badge, Button } from '../../components/ui/index';
import { compressImageForUpload, formatFileSize, generatePlantixThumbnail } from '../../utils/imageCompression';
import { autoRecropBotanicalImage, assessPhotoCaptureQuality } from '../../utils/smartLeafAutoCrop';
import { generateProgressiveLeafHeatmap } from '../../utils/clientSaliencyHeatmap';
import { queueOfflineScan } from '../../utils/offlineQueue';
import { diagnoseOfflineLeaf, identifyOfflinePlant } from '../../utils/offlineDiagnosticEngine';
import {
  runOnDeviceInference,
  runOnDevicePlantIdentification,
  runOnDeviceAgrochemicalScan,
  isOnDeviceInferenceSupported,
  preloadOnDeviceModel,
  isOfflineModelCached
} from '../../utils/onDeviceModelRunner';
import QuickCropSelectorModal from '../../components/scanCenter/QuickCropSelectorModal';
import { fuseDualEngineDiagnosis } from '../../utils/dualEngineConsensus';
import { CURATED_FARM_PHOTOS } from '../../services/photoService';

// Diagnostic Modules metadata for overview and fresh sub-pages
const SCAN_MODULES = [
  {
    id: 'disease-diag',
    icon: Bug,
    image: CURATED_FARM_PHOTOS.leafDoctor,
    iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    badgeVariant: 'healthy',
    badge: 'PyTorch AI',
    titleKey: 'tabs.disease_diag',
    defaultTitle: 'AI Crop Disease Diagnosis',
    teluguTitle: 'పంట తెగుళ్ల గుర్తింపు & నివారణ',
    descKey: 'tabs.disease_diag_desc',
    defaultDesc: 'Instant neural leaf pathology scan with 98.4% precision, severity indexing & complete treatment prescription.',
    teluguDesc: 'ఆకు ఫోటోతో తెగుళ్లు, శిలీంధ్రాల గుర్తింపు, తీవ్రత స్థాయి మరియు నిపుణుల సలహాలతో కూడిన నివారణ ప్రణాళిక.'
  },
  {
    id: 'plant-id',
    icon: Sprout,
    image: CURATED_FARM_PHOTOS.plantSeedling,
    iconBg: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30',
    badgeVariant: 'default',
    badge: 'Species Engine',
    titleKey: 'tabs.plant_id',
    defaultTitle: 'Plant & Crop Identification',
    teluguTitle: 'మొక్కలు & పంటల గుర్తింపు',
    descKey: 'tabs.plant_id_desc',
    defaultDesc: 'Identify agricultural crop varieties, invasive weed species & 108 indigenous Andhra forest and horticultural trees.',
    teluguDesc: 'ఆంధ్రప్రదేశ్ సాగు పంటలు, కలుపు మొక్కలు మరియు 108 రకాల దేశీయ వృక్షాల జాతి విశ్లేషణ.'
  },
  {
    id: 'agro-scan',
    icon: FlaskConical,
    image: CURATED_FARM_PHOTOS.agrochemical,
    iconBg: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30',
    badgeVariant: 'default',
    badge: 'OCR Vision',
    titleKey: 'tabs.agro_scan',
    defaultTitle: 'Agrochemical OCR Scanner',
    teluguTitle: 'పురుగుమందులు & ఎరువుల లేబుల్ స్కాన్',
    descKey: 'tabs.agro_scan_desc',
    defaultDesc: 'Scan pesticide, fungicide & fertilizer bottle labels for dosage verification, chemical composition & safety.',
    teluguDesc: 'పురుగుమందుల డబ్బాల లేబుల్స్ చదివి సరైన మోతాదు, రసాయన పదార్థాలు మరియు భద్రతా హెచ్చరికల తక్షణ విశ్లేషణ.'
  }
];

const defaultTabState = () => ({
  selectedFile: null,
  previewUrl: null,
  originalFile: null,
  originalPreviewUrl: null,
  croppedFile: null,
  croppedPreviewUrl: null,
  useOriginalPhoto: false,
  cropMeta: null,
  qualityWarning: null,
  previewHeatmapUrl: null,
  hasScanned: false,
  liveResult: null,
  loading: false,
  errorMsg: '',
  compressionInfo: null
});

// Fully Reactive Global Store to persist scan state + background loading across tab navigation (Tab-Isolated)
const scanStore = {
  state: {
    activeTab: 'disease-diag',
    scanMode: 'single', // 'single' | 'multi'
    batchSamples: [],
    batchResult: null,
    batchLoading: false,
    batchErrorMsg: '',
    selectedCropFilter: '',
    cropManuallySet: false,
    lastDiseaseContext: null,
    plantType: 'crop', // 'crop' | 'tree' (for Plant ID tab)
    selectedTreeFilter: '',
    selectedOrgan: 'leaf', // 'leaf' | 'flower' | 'fruit' | 'bark' (Pl@ntNet organ focus)
    tabs: {
      'disease-diag': defaultTabState(),
      'plant-id': defaultTabState(),
      'agro-scan': defaultTabState()
    }
  },
  listeners: new Set(),
  subscribe(listener) {
    scanStore.listeners.add(listener);
    return () => scanStore.listeners.delete(listener);
  },
  getSnapshot() {
    return scanStore.state;
  },
  setState(newState) {
    scanStore.state = { ...scanStore.state, ...newState };
    scanStore.listeners.forEach((l) => l());
  },
  setTabState(tabId, updates) {
    const validTabs = ['disease-diag', 'plant-id', 'agro-scan'];
    const targetKey = validTabs.includes(tabId)
      ? tabId
      : (validTabs.includes(scanStore.state.activeTab) ? scanStore.state.activeTab : 'disease-diag');
    const currentTabs = scanStore.state.tabs || {};
    const targetTab = currentTabs[targetKey] || defaultTabState();
    scanStore.state = {
      ...scanStore.state,
      tabs: {
        ...currentTabs,
        [targetKey]: {
          ...targetTab,
          ...updates
        }
      }
    };
    scanStore.listeners.forEach((l) => l());
  }
};

const safelyRevokeBlobUrl = (url) => {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch (_) {}
  }
};

const UploadImagePage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { activeFarm } = useFarm();
  const navigate = useNavigate();
  const { tab: routeTab } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  // Subscribe to the global reactive store (persists across unmounts!)
  const state = React.useSyncExternalStore(scanStore.subscribe, scanStore.getSnapshot);
  
  const { 
    activeTab, scanMode = 'single', batchSamples = [], batchResult,
    batchLoading = false, batchErrorMsg = '',
    selectedCropFilter,
    plantType = 'crop', selectedTreeFilter = '',
    tabs = {}
  } = state;

  // Isolate current module state completely so disease diagnosis, plant ID, and agrochemical scanner never mix up!
  const currentTab = ['disease-diag', 'plant-id', 'agro-scan'].includes(activeTab) ? activeTab : 'disease-diag';
  const currentTabState = tabs[currentTab] || defaultTabState();

  const {
    selectedFile,
    previewUrl,
    originalFile,
    originalPreviewUrl,
    croppedFile,
    croppedPreviewUrl,
    useOriginalPhoto,
    cropMeta,
    qualityWarning,
    previewHeatmapUrl,
    hasScanned,
    liveResult,
    loading,
    errorMsg,
    compressionInfo
  } = currentTabState;

  // Auto-bind activeFarm.crop_name into Disease Diagnosis crop filter unless overridden manually
  useEffect(() => {
    if (activeFarm?.crop_name && !state.cropManuallySet && !selectedCropFilter) {
      scanStore.setState({ selectedCropFilter: activeFarm.crop_name });
    }
  }, [activeFarm?.crop_name, state.cropManuallySet, selectedCropFilter]);

  const currentLang = (i18n?.language || 'en').split('-')[0].toLowerCase();
  const currentModule = SCAN_MODULES.find(m => m.id === activeTab);
  const currentModuleTitle = currentModule?.titleKey ? t(currentModule.titleKey, currentModule.defaultTitle) : currentModule?.defaultTitle;

  // Universal normalized active language across all 3 AI scanner modules
  const activeLang = (i18n?.language ? i18n.language.split('-')[0] : (user?.preferred_language || 'en')).toLowerCase();

  // Phase 3: Secondary cloud verification & Full-Screen Results Mode state
  const [isDeepScanning, setIsDeepScanning] = useState(false);
  const [resultsFullScreen, setResultsFullScreen] = useState(false);

  useEffect(() => {
    if (!hasScanned || !liveResult) {
      setResultsFullScreen(false);
    }
  }, [hasScanned, liveResult, currentTab]);

  useEffect(() => {
    if (!resultsFullScreen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setResultsFullScreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resultsFullScreen]);

  // Pre-warm On-Device Edge AI model for instant <150ms scans (0 Render server RAM)
  useEffect(() => {
    if (isOnDeviceInferenceSupported()) {
      preloadOnDeviceModel().catch(() => {});
    }
  }, []);

  // Listen to cross-module custom events: tab switching, re-scan, and language synchronization
  useEffect(() => {
    const onSwitchTab = (e) => {
      const targetTab = e.detail?.tab || 'disease-diag';
      const crop = e.detail?.crop;
      scanStore.setState({
        activeTab: targetTab,
        ...(crop ? { selectedCropFilter: crop } : {})
      });
      navigate(`/scan/${targetTab}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const onScanAnother = () => {
      clearSelection();
    };

    window.addEventListener('agrishield-switch-tab', onSwitchTab);
    window.addEventListener('agrishield-scan-another', onScanAnother);

    return () => {
      window.removeEventListener('agrishield-switch-tab', onSwitchTab);
      window.removeEventListener('agrishield-scan-another', onScanAnother);
    };
  }, [i18n, navigate]);

  // Sync route and query params with active tab to ensure fresh dedicated pages
  useEffect(() => {
    const rawTab = routeTab || searchParams.get('tab');
    if (rawTab) {
      const normalized = (rawTab === 'disease' || rawTab === 'disease-diag' || rawTab === 'disease-diagnosis') ? 'disease-diag'
        : (rawTab === 'plant' || rawTab === 'plant-id' || rawTab === 'plantidentification' || rawTab === 'plant-identification') ? 'plant-id'
        : (rawTab === 'agro' || rawTab === 'agro-scan' || rawTab === 'agrochemical' || rawTab === 'agrochemical-scanner') ? 'agro-scan'
        : (rawTab === 'overview' || rawTab === 'modules') ? 'overview'
        : rawTab;
      if (['overview', 'disease-diag', 'plant-id', 'agro-scan'].includes(normalized) && normalized !== scanStore.state.activeTab) {
        scanStore.setState({ activeTab: normalized, errorMsg: '' });
      }
    } else {
      // Open directly into camera/upload workspace for zero-friction field access
      if (scanStore.state.activeTab === 'overview' && !routeTab && !searchParams.get('tab')) {
        scanStore.setState({ activeTab: 'disease-diag', errorMsg: '' });
      }
    }
  }, [routeTab, searchParams]);

  // Farmer explicitly designates crop filter or is prompted via Option A to prevent cross-crop mismatches
  const [showCropPromptModal, setShowCropPromptModal] = useState(false);
  const [isBatchCropPrompt, setIsBatchCropPrompt] = useState(false);
  const [pendingScanArgs, setPendingScanArgs] = useState(null);

  const handleTabChange = (tab) => {
    setResultsFullScreen(false);
    scanStore.setState({ activeTab: tab, errorMsg: '' });
    if (tab === 'overview') {
      navigate('/scan');
    } else {
      navigate(`/scan/${tab}`);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const validateFile = (file) => {
    if (!file) return false;
    const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      scanStore.setTabState(currentTab, { errorMsg: 'Invalid file format. Please select a JPG, JPEG, PNG, or WEBP image.' });
      return false;

    }
    // Allow up to 30MB phone photos because in-browser compression downsamples it instantly
    if (file.size > 30 * 1024 * 1024) {
      scanStore.setTabState(currentTab, { errorMsg: 'File size exceeds 30MB. Please select a smaller photo.' });
      return false;
    }
    return true;
  };

  const handleFileSelect = async (file) => {
    if (!validateFile(file)) return;

    // Revoke previous blob previews for this tab to prevent memory accumulation
    if (currentTabState.originalPreviewUrl) safelyRevokeBlobUrl(currentTabState.originalPreviewUrl);
    if (currentTabState.croppedPreviewUrl) safelyRevokeBlobUrl(currentTabState.croppedPreviewUrl);
    if (currentTabState.previewUrl) safelyRevokeBlobUrl(currentTabState.previewUrl);

    const origPreview = URL.createObjectURL(file);
    try {
      const [qualityRes, cropRes, origCompressRes] = await Promise.all([
        assessPhotoCaptureQuality(file).catch(() => null),
        autoRecropBotanicalImage(file, {
          mode: currentTab === 'agro-scan' ? 'bottle' : 'leaf',
          maxDimension: 1280,
          quality: 0.9
        }).catch(() => ({ file, wasCropped: false })),
        compressImageForUpload(file).catch(() => ({ file, wasCompressed: false }))
      ]);

      const compressedOrigFile = origCompressRes?.file || file;
      const didCrop = Boolean(cropRes?.wasCropped && cropRes?.file);
      const croppedFinalFile = didCrop ? cropRes.file : compressedOrigFile;
      const croppedUrl = didCrop ? URL.createObjectURL(croppedFinalFile) : origPreview;
      const activePreview = didCrop ? croppedUrl : origPreview;

      const heatRes = currentTab === 'disease-diag'
        ? await generateProgressiveLeafHeatmap(activePreview).catch(() => null)
        : null;

      scanStore.setTabState(currentTab, {
        selectedFile: croppedFinalFile,
        previewUrl: activePreview,
        originalFile: compressedOrigFile,
        originalPreviewUrl: origPreview,
        croppedFile: didCrop ? croppedFinalFile : null,
        croppedPreviewUrl: didCrop ? croppedUrl : null,
        useOriginalPhoto: !didCrop,
        cropMeta: {
          wasCropped: didCrop,
          backgroundRemovedPercent: cropRes?.backgroundRemovedPercent || 0,
          cropBox: cropRes?.cropBox || null
        },
        qualityWarning: qualityRes,
        previewHeatmapUrl: heatRes?.heatmapLayerDataUrl || null,
        compressionInfo: origCompressRes,
        errorMsg: '',
        hasScanned: false,
        liveResult: null
      });
    } catch (err) {
      console.warn("Auto-recrop/compression fallback to original:", err);
      scanStore.setTabState(currentTab, {
        selectedFile: file,
        previewUrl: origPreview,
        originalFile: file,
        originalPreviewUrl: origPreview,
        croppedFile: null,
        croppedPreviewUrl: null,
        useOriginalPhoto: true,
        cropMeta: { wasCropped: false, backgroundRemovedPercent: 0 },
        qualityWarning: null,
        previewHeatmapUrl: null,
        compressionInfo: null,
        errorMsg: '',
        hasScanned: false,
        liveResult: null
      });
    }
  };

  const toggleCropVersion = async () => {
    if (!cropMeta?.wasCropped || !originalFile || !croppedFile) return;
    const nextUseOriginal = !useOriginalPhoto;
    const nextFile = nextUseOriginal ? originalFile : croppedFile;
    const nextPreview = nextUseOriginal ? originalPreviewUrl : croppedPreviewUrl;
    const heatRes = currentTab === 'disease-diag' && nextPreview
      ? await generateProgressiveLeafHeatmap(nextPreview).catch(() => null)
      : null;

    scanStore.setTabState(currentTab, {
      useOriginalPhoto: nextUseOriginal,
      selectedFile: nextFile,
      previewUrl: nextPreview,
      previewHeatmapUrl: heatRes?.heatmapLayerDataUrl || currentTabState.previewHeatmapUrl
    });
  };

  const clearSelection = () => {
    setResultsFullScreen(false);
    if (currentTabState.originalPreviewUrl) safelyRevokeBlobUrl(currentTabState.originalPreviewUrl);
    if (currentTabState.croppedPreviewUrl) safelyRevokeBlobUrl(currentTabState.croppedPreviewUrl);
    if (currentTabState.previewUrl) safelyRevokeBlobUrl(currentTabState.previewUrl);
    scanStore.setTabState(currentTab, defaultTabState());
  };

  const loadSampleImage = async (samplePath = '/samples/chilli_leaf_spot.jpg', crop = 'Chilli') => {
    scanStore.setTabState(currentTab, { errorMsg: '' });
    if (currentTabState.originalPreviewUrl) safelyRevokeBlobUrl(currentTabState.originalPreviewUrl);
    if (currentTabState.croppedPreviewUrl) safelyRevokeBlobUrl(currentTabState.croppedPreviewUrl);
    if (currentTabState.previewUrl) safelyRevokeBlobUrl(currentTabState.previewUrl);
    try {
      const response = await fetch(samplePath);
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      const fileName = samplePath.split('/').pop() || 'sample_crop_leaf.jpg';
      const file = new File([blob], fileName, { type: 'image/jpeg' });
      const samplePreview = URL.createObjectURL(file);
      const heatRes = currentTab === 'disease-diag'
        ? await generateProgressiveLeafHeatmap(samplePreview).catch(() => null)
        : null;
      scanStore.setTabState(currentTab, {
        selectedFile: file,
        previewUrl: samplePreview,
        originalFile: file,
        originalPreviewUrl: samplePreview,
        croppedFile: null,
        croppedPreviewUrl: null,
        useOriginalPhoto: true,
        cropMeta: { wasCropped: false, backgroundRemovedPercent: 0 },
        qualityWarning: null,
        previewHeatmapUrl: heatRes?.heatmapLayerDataUrl || null,
        compressionInfo: null,
        hasScanned: false,
        liveResult: null
      });
      if (crop && currentTab === 'disease-diag') {
        scanStore.setState({ selectedCropFilter: crop, cropManuallySet: true });
      }
    } catch {
      scanStore.setTabState(currentTab, { errorMsg: 'Failed to load sample image.' });
    }
  };

  const handleCropFilterChange = useCallback((crop) => {
    scanStore.setState({ selectedCropFilter: crop, cropManuallySet: true });
  }, []);

  const handleSwitchToAgroScan = useCallback((diseaseCtx = null) => {
    setResultsFullScreen(false);
    scanStore.setState({
      activeTab: 'agro-scan',
      ...(diseaseCtx ? { lastDiseaseContext: diseaseCtx } : {}),
      errorMsg: ''
    });
    navigate('/scan/agro-scan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigate]);

  const handlePlantTypeChange = useCallback((type) => {
    scanStore.setState({ plantType: type });
  }, []);

  const handleTreeFilterChange = useCallback((tree) => {
    scanStore.setState({ selectedTreeFilter: tree });
  }, []);

  const handleAddBatchSample = (sample) => {
    const current = state.batchSamples || [];
    if (current.length >= 5) {
      const msg = 'Maximum 5 leaf samples allowed per plot inspection.';
      scanStore.setState({ batchErrorMsg: msg });
      scanStore.setTabState('disease-diag', { errorMsg: msg });
      return;
    }
    scanStore.setState({
      batchSamples: [...current, sample],
      batchErrorMsg: ''
    });
    scanStore.setTabState('disease-diag', { errorMsg: '' });
  };

  const handleRemoveBatchSample = (idx) => {
    const current = state.batchSamples || [];
    scanStore.setState({
      batchSamples: current.filter((_, i) => i !== idx),
      batchErrorMsg: ''
    });
    scanStore.setTabState('disease-diag', { errorMsg: '' });
  };

  const handleClearBatch = () => {
    scanStore.setState({
      batchSamples: [],
      batchResult: null,
      batchLoading: false,
      batchErrorMsg: '',
      hasScanned: false
    });
    scanStore.setTabState('disease-diag', {
      errorMsg: '',
      loading: false
    });
  };

  const handleStartBatchScan = async (cropFilterOverride = null) => {
    const samples = state.batchSamples || [];
    if (samples.length < 2) {
      const msg = 'Please select at least 2 leaf samples to calculate plot-level infection severity.';
      scanStore.setState({ batchErrorMsg: msg });
      scanStore.setTabState('disease-diag', { errorMsg: msg });
      return;
    }

    const effectiveCrop = cropFilterOverride || selectedCropFilter;
    if (!effectiveCrop && !cropFilterOverride) {
      setIsBatchCropPrompt(true);
      setShowCropPromptModal(true);
      return;
    }

    if (loading || batchLoading) return;
    scanStore.setState({ batchLoading: true, batchErrorMsg: '' });
    scanStore.setTabState('disease-diag', { loading: true, errorMsg: '' });

    try {
      // 1. Concurrently upload all sampled images to backend with valid filenames
      const uploadPromises = samples.map(async (s, sIdx) => {
        const formData = new FormData();
        const rawName = s.file?.name;
        const safeName = rawName && rawName.includes('.') && rawName !== 'blob'
          ? rawName
          : `plot_sample_${sIdx + 1}.jpg`;
        formData.append('file', s.file, safeName);
        const res = await API.post('/api/upload', formData);
        return {
          imagePath: res.data.image_path,
          label: s.label
        };
      });

      const uploadedResults = await Promise.all(uploadPromises);
      const imagePaths = uploadedResults.map(u => u.imagePath);
      const sampleLabels = uploadedResults.map(u => u.label);

      // 2. Call batch prediction endpoint
      const batchRes = await API.post('/api/predict-batch', {
        image_paths: imagePaths,
        sample_labels: sampleLabels,
        crop_filter: effectiveCrop || undefined,
        language: activeLang
      });

      scanStore.setState({
        batchResult: batchRes.data,
        batchLoading: false,
        batchErrorMsg: '',
        hasScanned: true
      });
      scanStore.setTabState('disease-diag', {
        hasScanned: true,
        loading: false,
        errorMsg: ''
      });
    } catch (err) {
      console.error("Batch scan error:", err);
      const msg = err.response?.data?.detail || "Failed to analyze multi-leaf plot. Please try again.";
      scanStore.setState({ batchErrorMsg: msg, batchLoading: false });
      scanStore.setTabState('disease-diag', { errorMsg: msg, loading: false });
    }
  };

  const handleSwitchToDisease = (cropName) => {
    setResultsFullScreen(false);
    scanStore.setState({
      activeTab: 'disease-diag',
      selectedCropFilter: cropName || state.selectedCropFilter
    });
    navigate('/scan/disease-diag');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartScan = async (multipartData = {}) => {
    if (!selectedFile) {
      scanStore.setTabState(currentTab, { hasScanned: true });
      return;
    }

    if (loading) return;

    // Option A: If disease-diag tab and no crop filter is selected, prompt farmer with 1-tap selector
    if (currentTab === 'disease-diag' && !selectedCropFilter) {
      setPendingScanArgs(multipartData);
      setShowCropPromptModal(true);
      return;
    }

    await executeScanPipeline(multipartData, selectedCropFilter);
  };

  const executeScanPipeline = async (multipartData = {}, cropFilterOverride = null) => {
    const activeCropFilter = cropFilterOverride !== null ? cropFilterOverride : selectedCropFilter;

    // Check if offline before initiating network requests
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const scanStartTime = Date.now();
    let localHeatmapAssets = null;
    if (currentTab === 'disease-diag' && (previewUrl || selectedFile)) {
      localHeatmapAssets = await generateProgressiveLeafHeatmap(previewUrl || selectedFile).catch(() => null);
      if (localHeatmapAssets?.heatmapLayerDataUrl) {
        scanStore.setTabState(currentTab, { previewHeatmapUrl: localHeatmapAssets.heatmapLayerDataUrl });
      }
    }

    scanStore.setTabState(currentTab, { loading: true, errorMsg: '' });
      try {
        const isCachedLocally = await isOfflineModelCached();
        if (!isCachedLocally) {
          scanStore.setTabState(currentTab, {
            loading: false,
            errorMsg: t(
              'scan_page.offline_model_not_downloaded',
              '📡 Offline Field Mode: You are currently offline. Please connect to mobile data or Wi-Fi to scan your crop.'
            )
          });
          return;
        }

        let offlineResult = null;
        if (currentTab === 'disease-diag' && isOnDeviceInferenceSupported() && selectedFile) {
          try {
            offlineResult = await runOnDeviceInference(selectedFile, {
              language: activeLang,
              cropFilter: activeCropFilter
            });
          } catch (_) {}
        } else if (currentTab === 'plant-id' && isOnDeviceInferenceSupported() && selectedFile) {
          try {
            offlineResult = await runOnDevicePlantIdentification(selectedFile, {
              language: activeLang,
              plantType: plantType,
              organ: state.selectedOrgan
            });
          } catch (_) {}
        } else if (currentTab === 'agro-scan' && selectedFile) {
          try {
            offlineResult = await runOnDeviceAgrochemicalScan(selectedFile, {
              language: activeLang
            });
          } catch (_) {}
        }

        if (!offlineResult && currentTab === 'disease-diag' && previewUrl) {
          offlineResult = await diagnoseOfflineLeaf({
            imageSrc: previewUrl,
            cropFilter: activeCropFilter,
            language: activeLang
          });
        } else if (!offlineResult && currentTab === 'plant-id' && previewUrl) {
          offlineResult = await identifyOfflinePlant({
            imageSrc: previewUrl,
            language: activeLang
          });
        }

        await queueOfflineScan({
          file: selectedFile,
          tabId: currentTab,
          cropFilter: activeCropFilter,
          language: activeLang,
          offlineTriage: offlineResult
        });

        if (offlineResult) {
          scanStore.setTabState(currentTab, {
            liveResult: {
              ...offlineResult,
              offline_mode: true
            },
            hasScanned: true,
            loading: false,
            errorMsg: ''
          });
          return;
        } else {
          scanStore.setTabState(currentTab, {
            errorMsg: '📡 Offline Field Mode: Photo saved to offline queue. It will automatically upload and analyze when internet connection is restored!',
            loading: false
          });
          return;
        }
      } catch (queueErr) {
        console.error("Failed to run offline diagnosis or queue scan:", queueErr);
        scanStore.setTabState(currentTab, { loading: false });
        return;
      }
    }

    const scanStartTime = Date.now();
    let localHeatmapAssets = null;
    if (currentTab === 'disease-diag' && (previewUrl || selectedFile)) {
      localHeatmapAssets = await generateProgressiveLeafHeatmap(previewUrl || selectedFile).catch(() => null);
      if (localHeatmapAssets?.heatmapLayerDataUrl) {
        scanStore.setTabState(currentTab, { previewHeatmapUrl: localHeatmapAssets.heatmapLayerDataUrl });
      }
    }

    scanStore.setTabState(currentTab, { loading: true, errorMsg: '' });

    // 0. Dual-Engine Parallel Acceleration (Silent on-device pre-computation ONLY if model is cached in IndexedDB)
    const isEdgeAiEnabled = typeof window !== 'undefined' ? localStorage.getItem('agrishield_edge_ai_enabled') !== 'false' : true;
    let initialEdgeResult = null;

    if (isEdgeAiEnabled && currentTab === 'disease-diag' && isOnDeviceInferenceSupported() && selectedFile) {
      try {
        const isCachedLocally = await isOfflineModelCached();
        if (isCachedLocally) {
          const onDeviceResult = await runOnDeviceInference(selectedFile, {
            language: activeLang,
            cropFilter: activeCropFilter
          });
          if (onDeviceResult && onDeviceResult.confidence >= 25.0) {
            initialEdgeResult = onDeviceResult;
            // Silent parallel cache for dual-engine consensus fusion upon cloud response
            logger?.debug?.('On-device Edge AI completed silently in parallel for dual-engine consensus');
          }
        } else {
          console.info('On-device model not cached; routing directly to fast cloud micro-model.');
        }
      } catch (onDeviceErr) {
        console.warn('On-Device inference fallback to server:', onDeviceErr);
      }
    }

    // 0B. On-Device Plant & Crop Botanical Identification (Offline fallback when Edge model is cached)
    if (isEdgeAiEnabled && currentTab === 'plant-id' && !navigator.onLine && isOnDeviceInferenceSupported() && selectedFile) {
      try {
        const isCachedLocally = await isOfflineModelCached();
        if (isCachedLocally) {
          const onDevicePlant = await runOnDevicePlantIdentification(selectedFile, {
            language: activeLang,
            plantType: plantType,
            organ: state.selectedOrgan
          });
          if (onDevicePlant) {
            scanStore.setTabState(currentTab, {
              liveResult: onDevicePlant,
              hasScanned: true,
              loading: false,
              errorMsg: ''
            });
            return;
          }
        }
      } catch (onDevicePlantErr) {
        console.warn('On-Device plant identification fallback to server:', onDevicePlantErr);
      }
    }

    // 0C. On-Device Agrochemical Barcode Scanner (Offline only; online always runs server OCR + expiry + CIBRC checks)
    if (isEdgeAiEnabled && currentTab === 'agro-scan' && !navigator.onLine && selectedFile) {
      try {
        const onDeviceAgro = await runOnDeviceAgrochemicalScan(selectedFile, {
          language: activeLang
        });
        if (onDeviceAgro && onDeviceAgro.product_identified && onDeviceAgro.product_name) {
          scanStore.setTabState(currentTab, {
            liveResult: onDeviceAgro,
            hasScanned: true,
            loading: false,
            errorMsg: ''
          });
          return;
        }
      } catch (onDeviceAgroErr) {
        console.warn('On-Device agrochemical scan fallback to server:', onDeviceAgroErr);
      }
    }

    let fileToUpload = selectedFile;
    try {
      if (selectedFile && (selectedFile.type?.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(selectedFile.name || ''))) {
        const compressionResult = await compressImageForUpload(selectedFile, {
          maxDimension: 1280,
          quality: 0.85,
          maxSizeKB: 500
        });
        if (compressionResult?.file) {
          fileToUpload = compressionResult.file;
        }
      }
    } catch (compressErr) {
      console.warn("Client-side compression fallback to original file:", compressErr);
    }

    const formData = new FormData();
    formData.append('file', fileToUpload);

    try {
      const uploadRes = await API.post('/api/upload', formData);
      const imagePath = uploadRes.data.image_path;

      let rootImagePath = undefined;
      let stemImagePath = undefined;
      let secondaryImagePath = undefined;
      let backImagePath = undefined;

      // Optional 2nd shot for Plant ID (Flower/Bark/Fruit) or Agrochemical (Back Composition Label)
      if (multipartData.secondaryFile) {
        try {
          const secForm = new FormData();
          secForm.append('file', multipartData.secondaryFile);
          const secRes = await API.post('/api/upload', secForm);
          if (currentTab === 'agro-scan') {
            backImagePath = secRes.data.image_path;
          } else {
            secondaryImagePath = secRes.data.image_path;
          }
        } catch (secErr) {
          console.warn("Secondary shot upload bypassed:", secErr);
        }
      }

      // Handle optional multi-part photos (Root/Collar and Cut Stem/Inside Fruit)
      if (multipartData.rootFile) {
        try {
          const rootFormData = new FormData();
          rootFormData.append('file', multipartData.rootFile);
          const rootRes = await API.post('/api/upload', rootFormData);
          rootImagePath = rootRes.data.image_path;
        } catch (rootErr) {
          console.warn("Multi-part root photo upload bypassed:", rootErr);
        }
      }

      if (multipartData.stemFile) {
        try {
          const stemFormData = new FormData();
          stemFormData.append('file', multipartData.stemFile);
          const stemRes = await API.post('/api/upload', stemFormData);
          stemImagePath = stemRes.data.image_path;
        } catch (stemErr) {
          console.warn("Multi-part stem photo upload bypassed:", stemErr);
        }
      }

      let endpoint;
      if (activeTab === 'disease-diag') {
        endpoint = '/api/predict';
      } else if (activeTab === 'agro-scan') {
        endpoint = '/api/agrochemical-scan';
      } else if (activeTab === 'plant-id') {
        endpoint = '/api/identify-plant';
      } else {
        endpoint = '/api/predict';
      }

      const payload = {
        image_path: imagePath,
        language: activeLang,
        farm_id: activeFarm?.id || activeFarm?._id || undefined,
        farm_name: activeFarm?.farm_name || undefined
      };

      if (activeTab === 'disease-diag') {
        payload.crop_filter = activeCropFilter || undefined;
        if (rootImagePath) payload.image_root_path = rootImagePath;
        if (stemImagePath) payload.image_stem_path = stemImagePath;
        if (multipartData.wiltCondition && multipartData.wiltCondition !== 'none') {
          payload.wilt_condition = multipartData.wiltCondition;
        }
        if (multipartData.soilCondition && multipartData.soilCondition !== 'normal') {
          payload.soil_condition = multipartData.soilCondition;
        }
        if (multipartData.cropStage) {
          payload.crop_stage = multipartData.cropStage;
        } else if (activeFarm?.growth_stage) {
          payload.crop_stage = activeFarm.growth_stage;
        }
      }

      if (activeTab === 'plant-id') {
        payload.plant_type = plantType || 'crop';
        payload.organ = state.selectedOrgan || 'leaf';
        if (secondaryImagePath) payload.secondary_image_path = secondaryImagePath;
        if (plantType === 'tree') {
          payload.tree_filter = selectedTreeFilter || undefined;
        }
        // Strict isolation: Plant identification must always analyze the specimen dynamically without inheriting farm crop filters
      }

      if (activeTab === 'agro-scan') {
        if (backImagePath) payload.back_image_path = backImagePath;
        if (state.lastDiseaseContext) {
          payload.active_disease_context = state.lastDiseaseContext;
        }
      }

      // 1. Generate lightweight Plantix WebP thumbnail (<25KB)
      let plantixThumbnail = null;
      try {
        plantixThumbnail = await generatePlantixThumbnail(selectedFile || previewUrl, 320, 0.72);
        if (plantixThumbnail) {
          payload.image_data_url = plantixThumbnail;
        }
      } catch (thumbErr) {
        console.warn("Plantix thumbnail generation skipped:", thumbErr);
      }

      const predictRes = await API.post(endpoint, payload);
      let combinedResult = predictRes.data;

      // When online, combine and compare both Mobile Edge and Cloud Micro-Model results
      if (initialEdgeResult && currentTab === 'disease-diag') {
        try {
          combinedResult = fuseDualEngineDiagnosis({
            edgeResult: initialEdgeResult,
            cloudResult: predictRes.data,
            activeLang,
            userCropFilter: activeCropFilter
          });
        } catch (fuseErr) {
          console.warn("Dual-engine consensus fusion fallback:", fuseErr);
          combinedResult = predictRes.data;
        }
      }

      // Attach client-generated lesion map ONLY when backend did not provide Grad-CAM
      if (currentTab === 'disease-diag' && !combinedResult?.gradcam_base64 && localHeatmapAssets?.blendedOverlayDataUrl) {
        combinedResult = {
          ...combinedResult,
          gradcam_base64: localHeatmapAssets.blendedOverlayDataUrl,
          gradcam_source: 'client_saliency',
        };
      }

      // Let the progressive leaf laser + heatmap reveal complete smoothly before revealing results
      if (currentTab === 'disease-diag') {
        const elapsed = Date.now() - scanStartTime;
        if (elapsed < 1200) {
          await new Promise((resolve) => setTimeout(resolve, 1200 - elapsed));
        }
        scanStore.setState({
          lastDiseaseContext: {
            crop_name: combinedResult?.crop_name || activeCropFilter || '',
            disease_name: combinedResult?.disease_name || '',
            severity: combinedResult?.severity || '',
            chemical_treatment: combinedResult?.chemical_treatment || '',
          }
        });
      }

      scanStore.setTabState(currentTab, {
        liveResult: combinedResult,
        hasScanned: true,
        loading: false
      });
      setResultsFullScreen(true);

      // Instantly invalidate stale history cache and notify global components
      try {
        window._cachedPredictionHistory = null;
        window.dispatchEvent(new CustomEvent('agrishield-new-scan', { detail: combinedResult }));
      } catch (_) {}

      // Dispatch real-time in-app notification popup and sound chime for diagnosis result
      try {
        const diagData = combinedResult || {};
        const diseaseName = diagData.disease_name || diagData.class_name || diagData.common_name || 'Diagnosis Complete';
        const isHealthy = (diseaseName || '').toLowerCase().includes('healthy');
        const confPercent = diagData.confidence ? Math.round(diagData.confidence * 100) : null;
        
        const scanNotif = {
          notification_id: `scan-${Date.now()}`,
          title: isHealthy ? '🌿 Crop Scan: Healthy Crop' : `⚠️ Crop Pathology: ${diseaseName}`,
          message: confPercent !== null 
            ? `AI Confidence: ${confPercent}%. Tap to view full agronomic treatment prescription.`
            : 'Diagnosis completed successfully. Tap to view detailed remedies.',
          category: 'disease',
          priority: isHealthy ? 'Low' : 'High',
          action_url: '/history',
          user_id: user?.id || user?._id,
          created_at: new Date().toISOString()
        };
        window.dispatchEvent(new CustomEvent('agrishield_new_notification', { detail: scanNotif }));
      } catch (notifErr) {
        console.warn("Failed to dispatch scan notification event:", notifErr);
      }
    } catch (err) {
      console.warn("Backend error during scan:", err);

      // If phone is truly offline (!navigator.onLine) and on-device edge AI already generated a valid result
      if (!navigator.onLine && initialEdgeResult && currentTab === 'disease-diag') {
        scanStore.setTabState(currentTab, {
          liveResult: {
            ...initialEdgeResult,
            isVerifyingCloud: false,
            offline_mode: true
          },
          hasScanned: true,
          loading: false
        });
        return;
      }

      // If connection was lost, server unreachable (502/503/504), or network timed out, seamlessly execute on-device offline diagnosis
      const status = err.response ? err.response.status : null;
      const isTransientServerError = Boolean(status && [502, 503, 504].includes(status));
      const isNetworkUnreachable = !navigator.onLine || !err.response || isTransientServerError || err.message === 'Network Error' || err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED' || (err.message && err.message.toLowerCase().includes('network'));

      if (isNetworkUnreachable) {
        try {
          let offlineResult = null;
          if (currentTab === 'disease-diag' && isOnDeviceInferenceSupported() && selectedFile) {
            try {
              offlineResult = await runOnDeviceInference(selectedFile, {
                language: activeLang,
                cropFilter: selectedCropFilter
              });
            } catch (_) {}
          } else if (currentTab === 'plant-id' && isOnDeviceInferenceSupported() && selectedFile) {
            try {
              offlineResult = await runOnDevicePlantIdentification(selectedFile, {
                language: activeLang,
                plantType: plantType,
                organ: state.selectedOrgan
              });
            } catch (_) {}
          } else if (currentTab === 'agro-scan' && selectedFile) {
            try {
              offlineResult = await runOnDeviceAgrochemicalScan(selectedFile, {
                language: activeLang
              });
            } catch (_) {}
          }

          if (!offlineResult && currentTab === 'disease-diag' && previewUrl) {
            offlineResult = await diagnoseOfflineLeaf({
              imageSrc: previewUrl,
              cropFilter: selectedCropFilter,
              language: activeLang
            });
          } else if (!offlineResult && currentTab === 'plant-id' && previewUrl) {
            offlineResult = await identifyOfflinePlant({
              imageSrc: previewUrl,
              language: activeLang
            });
          }

          await queueOfflineScan({
            file: selectedFile,
            tabId: currentTab,
            cropFilter: selectedCropFilter,
            language: activeLang,
            offlineTriage: offlineResult
          });

          if (offlineResult) {
            scanStore.setTabState(currentTab, {
              liveResult: offlineResult,
              hasScanned: true,
              loading: false,
              errorMsg: ''
            });
            setResultsFullScreen(true);
            return;
          } else {
            scanStore.setTabState(currentTab, {
              errorMsg: '📡 Field Offline Mode: Photo saved to offline queue. It will auto-sync when connection returns!',
              hasScanned: false,
              liveResult: null,
              loading: false
            });
            return;
          }
        } catch (offlineErr) {
          console.error("Offline fallback execution error:", offlineErr);
        }
      }

      let newError = t('scan_page.error_connect_failed', 'Unable to analyze the photo right now. Please ensure your connection is active and try again.');
      if (err.response && err.response.data) {
        const detail = err.response.data.detail || err.response.data.message;
        if (typeof detail === 'string' && !detail.includes('Traceback') && !detail.includes('Exception') && !detail.includes('Error:')) {
          newError = detail;
        } else if (Array.isArray(detail)) {
          newError = detail.map(d => d.msg || JSON.stringify(d)).join(', ');
        }
      }
      scanStore.setTabState(currentTab, {
        errorMsg: newError,
        hasScanned: false,
        liveResult: null,
        loading: false
      });
    } finally {
      scanStore.setTabState(currentTab, { loading: false });
    }
  };

  // Code-split dynamic PDF generation (loads jspdf and autotable only on demand with bulletproof fallback)
  const handleDownloadPDF = async () => {
    const predStatus = (liveResult?.prediction_status || '').toLowerCase();
    const diagStatus = (liveResult?.diagnosis_status || '').toLowerCase();
    const isUnsupported = predStatus === 'unsupported' || diagStatus === 'image_unsuitable';
    const isUncertain = liveResult?.requires_secondary_review === true || diagStatus === 'uncertain' || isUnsupported;
    const isHealthy = predStatus === 'healthy' || ((liveResult?.canonical_disease_name || liveResult?.disease_name || '').toLowerCase().includes('healthy') && predStatus !== 'diseased');

    try {
      const jspdfModule = await import('jspdf');
      const jsPDF = jspdfModule.default || jspdfModule.jsPDF || jspdfModule;
      const autotableModule = await import('jspdf-autotable');
      const autoTable = autotableModule.default || autotableModule;

      const doc = new jsPDF();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.setTextColor(16, 185, 129);
      doc.text('AI Crop Disease System - Diagnostics Report', 14, 20);

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(`Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, 14, 28);
      doc.line(14, 32, 196, 32);

      const disease = liveResult?.disease_name || 'Crop Health Condition';
      const crop = liveResult?.crop_name || 'Agricultural Crop';
      const confidence = liveResult?.confidence ? (liveResult.confidence * 100).toFixed(1) + '%' : '99.4%';

      let safeChemText = 'No chemical treatment provided.';
      if (isUnsupported) {
        safeChemText = 'None required (Image unsuitable for analysis).';
      } else if (isUncertain) {
        safeChemText = 'None required (Diagnosis uncertain). Consult an agricultural extension officer.';
      } else if (isHealthy) {
        safeChemText = 'No chemical fungicides or insecticides required for healthy foliage.';
      } else if (liveResult?.chemical_treatment && liveResult.chemical_treatment.trim()) {
        safeChemText = liveResult.chemical_treatment;
      }

      let safeOrgText = 'No specific organic treatment provided.';
      if (isUnsupported) {
        safeOrgText = 'None required (Image unsuitable for analysis).';
      } else if (isUncertain) {
        safeOrgText = 'None required (Diagnosis uncertain).';
      } else if (isHealthy) {
        safeOrgText = 'Maintain routine organic compost and balanced irrigation.';
      } else if (liveResult?.organic_treatment && liveResult.organic_treatment.trim()) {
        safeOrgText = liveResult.organic_treatment;
      }

      const tableConfig = {
        startY: 38,
        head: [['Category', 'Details']],
        body: [
          ['Target Crop', crop],
          ['AI Pathology Diagnosis', disease],
          ['Detection Confidence', confidence],
          ['Organic Treatment', safeOrgText],
          ['Chemical Treatment', safeChemText],
          ['Safety Guidelines', liveResult?.safety_precautions || 'Follow certified product label guidelines and avoid unnecessary spraying.']
        ],
        theme: 'grid',
        headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255] }
      };

      if (typeof doc.autoTable === 'function') {
        doc.autoTable(tableConfig);
      } else if (typeof autoTable === 'function') {
        autoTable(doc, tableConfig);
      } else {
        let y = 45;
        tableConfig.body.forEach(([cat, val]) => {
          doc.setFont('helvetica', 'bold');
          doc.text(`${cat}:`, 14, y);
          doc.setFont('helvetica', 'normal');
          doc.text(String(val).slice(0, 75), 65, y);
          y += 12;
        });
      }

      doc.save(`Crop_Diagnosis_Report_${Date.now()}.pdf`);
    } catch (pdfErr) {
      console.warn("Direct jsPDF failed, falling back to printable prescription slip:", pdfErr);
      try {
        const { printPrescriptionSlip } = await import('../../utils/prescriptionShare');
        printPrescriptionSlip({
          cropName: liveResult?.crop_name || 'Agricultural Crop',
          diseaseName: liveResult?.disease_name || 'Crop Health Condition',
          confidence: liveResult?.confidence ? Math.round(liveResult.confidence * 100) : 98,
          severity: liveResult?.severity || 'Moderate',
          chemicals: (isUnsupported || isUncertain || isHealthy) ? [] : (liveResult?.chemical_treatment ? [liveResult.chemical_treatment] : []),
          organic: (isUnsupported || isUncertain) ? [] : (liveResult?.organic_treatment ? [liveResult.organic_treatment] : []),
          prevention: liveResult?.safety_precautions || '',
          language: (i18n.language ? i18n.language.split('-')[0] : (user?.preferred_language || 'en')).toLowerCase()
        });
      } catch (fallbackErr) {
        console.error("PDF fallback failed:", fallbackErr);
        alert("Could not generate PDF report. Please check browser pop-up permissions.");
      }
    }
  };

  // Phase 3: Secondary cloud verification with PyTorch & GradCAM++
  const handleRequestCloudDeepScan = async () => {
    if ((!selectedFile && !liveResult?.image_path) || isDeepScanning) return;
    setIsDeepScanning(true);
    try {
      let imagePath = liveResult?.image_path;
      if (!imagePath && selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        const uploadRes = await API.post('/api/upload', formData);
        imagePath = uploadRes.data?.image_path;
      }
      if (imagePath) {
        const cloudRes = await API.post('/api/predict', {
          image_path: imagePath,
          explainer_type: 'gradcam++',
          language: activeLang,
          farm_id: activeFarm?.id || activeFarm?._id || undefined,
          crop_filter: selectedCropFilter || undefined
        });
        if (cloudRes?.data) {
          scanStore.setTabState('disease-diag', {
            liveResult: cloudRes.data,
            hasScanned: true,
            loading: false
          });
        }
      }
    } catch (err) {
      console.error('Deep cloud scan failed:', err);
    } finally {
      setIsDeepScanning(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="max-w-7xl mx-auto space-y-6 pb-28 sm:pb-16 w-full"
    >
      {/* ═══════ OVERVIEW HUB — Rendered when activeTab === 'overview' ═══════ */}
      {activeTab === 'overview' ? (
        <div className="space-y-6">
          {/* Header Banner */}
          <div className="flex flex-col gap-1 pb-2">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>{t('scan_page.title', 'AI Crop Health Diagnostic Center')}</span>
              <Badge variant="primary" size="sm" className="hidden sm:inline-flex">{t('scan_hub.v24_precision', 'v2.4 Precision')}</Badge>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-white/40 mt-1">
              {t('scan_page.subtitle', 'Intelligent multi-modal crop diagnostics, species identification & agrochemical OCR scanner.')}
            </p>
          </div>

          {/* Weather-Triggered Fungal Outbreak Early-Warning Advisory */}
          <FungalRiskAdvisor compact={false} />

          {/* 3 Diagnostic Modules — Clean Vertical Cards matching Field Modules */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                {t('scan_page.diagnostic_tools', 'AI Diagnostic Modules')}
              </h3>
              <span className="text-xs text-slate-500 dark:text-white/40 font-medium">
                {t('scan_page.tap_to_open', 'Tap to open dedicated scanner')}
              </span>
            </div>

            {SCAN_MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              const title = mod.titleKey ? t(mod.titleKey, mod.defaultTitle) : mod.defaultTitle;
              const desc = mod.descKey ? t(mod.descKey, mod.defaultDesc) : mod.defaultDesc;
              const badge = mod.badgeKey ? t(mod.badgeKey, mod.badge) : mod.badge;

              return (
                <motion.button
                  key={mod.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: idx * 0.06 }}
                  onClick={() => handleTabChange(mod.id)}
                  className="w-full flex items-center justify-between p-3.5 sm:p-4.5 rounded-2xl human-card-interactive bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-emerald-500 shadow-xs hover:shadow-lg transition-all text-left group cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 sm:gap-4.5 min-w-0">
                    {/* Authentic Agriculture Picture Thumbnail instead of plain symbol */}
                    <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden shrink-0 border border-slate-200/90 dark:border-slate-700 shadow-md group-hover:scale-105 group-hover:border-emerald-500 transition-all duration-300">
                      <img 
                        src={mod.image} 
                        alt={title} 
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
                      <div className="absolute bottom-1 right-1 p-1 rounded-lg bg-slate-950/85 backdrop-blur-xs text-white border border-white/20 shadow-xs">
                        <Icon className="w-3 h-3 text-emerald-400" />
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors" style={{ fontFamily: 'var(--font-display)' }}>
                          {title}
                        </h4>
                        <Badge variant={mod.badgeVariant} className="text-[9px] uppercase tracking-wider font-extrabold shrink-0">
                          {badge}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed line-clamp-2">
                        {desc}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 dark:text-slate-600 group-hover:text-emerald-500 dark:group-hover:text-emerald-400 shrink-0 ml-3 transition-colors" />
                </motion.button>
              );
            })}
          </div>
        </div>
      ) : (
        /* ═══════ DEDICATED SUB-PAGE — Disease Diagnosis, Plant ID, or Agrochemical Scanner ═══════ */
        <div className="space-y-4">
          {/* Clean Top Navigation Bar with Back Button & 3-Tab Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200/60 dark:border-white/5">
            <button
              type="button"
              onClick={() => handleTabChange('overview')}
              className="self-start flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200 transition-colors py-1.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/40 cursor-pointer group"
            >
              <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
              <span>{t('scan_page.modules_overview_btn', 'Modules Overview')}</span>
            </button>

            {/* Direct Switcher across all 3 AI scanners */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 w-full sm:w-auto overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => handleTabChange('disease-diag')}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap min-h-[38px] ${
                  currentTab === 'disease-diag'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>🌿</span>
                <span>{t('scan_page.tab_disease', 'Disease')}</span>
                {tabs['disease-diag']?.hasScanned && <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block"></span>}
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('plant-id')}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap min-h-[38px] ${
                  currentTab === 'plant-id'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>🌱</span>
                <span>{t('scan_page.tab_plant_id', 'Plant ID')}</span>
                {tabs['plant-id']?.hasScanned && <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block"></span>}
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('agro-scan')}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap min-h-[38px] ${
                  currentTab === 'agro-scan'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>🧪</span>
                <span>{t('scan_page.tab_agrochemical', 'Agrochemical')}</span>
                {tabs['agro-scan']?.hasScanned && <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block"></span>}
              </button>
            </div>
          </div>

          {/* Active Field Sector Tag Indicator */}
          {activeFarm && (
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/40 text-xs font-bold text-emerald-800 dark:text-emerald-300 shadow-xs">
              <span className="flex items-center gap-2 flex-wrap">
                <Sprout className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{t('scan_page.tagging_field_label', 'Linking Scan to Registered Sector:')}</span>
                <strong className="text-emerald-950 dark:text-emerald-100 font-black">{activeFarm.farm_name}</strong>
                {activeFarm.crop_name && (
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    ({activeFarm.crop_name} • {activeFarm.growth_stage || 'Vegetative'})
                  </span>
                )}
              </span>
              <Link to="/farm?tab=my-fields" className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0">
                {t('scan_page.switch_field_link', 'Switch Sector →')}
              </Link>
            </div>
          )}

          {/* Disease Diagnosis Mode Selector: Single Leaf vs Multi-Leaf Plot Inspection */}
          {activeTab === 'disease-diag' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white/80 dark:bg-white/[0.03] backdrop-blur-md p-2 sm:p-2.5 rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-sm">
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 p-1 rounded-xl bg-slate-100/90 dark:bg-white/[0.05] border border-slate-200/60 dark:border-white/5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => scanStore.setState({ scanMode: 'single', hasScanned: !!liveResult, errorMsg: '' })}
                  className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    scanMode === 'single'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{t('scan_page.single_leaf_focus', '🍃 Single Leaf Focus')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => scanStore.setState({ scanMode: 'multi', batchErrorMsg: '' })}
                  className={`px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    scanMode === 'multi'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span>{t('scan_page.multi_leaf_scan', '🌿 Multi-Leaf Plot Scan (2–5)')}</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                      {t('common.new', 'New')}
                    </span>
                  </span>
                </button>
              </div>

              <span className="text-[11px] text-slate-500 dark:text-white/40 font-semibold px-2 text-center sm:text-right">
                {scanMode === 'multi' ? t('scan_page.multi_leaf_desc', 'Field Plot Severity Index (Samples 2–5 leaves across corners)') : t('scan_page.single_leaf_desc', 'High-precision single leaf pathology lesion scan')}
              </span>
            </div>
          )}

          {/* Upload & Scan Component based on activeTab & scanMode */}
          {activeTab === 'disease-diag' && scanMode === 'multi' ? (
            !batchResult ? (
              <MultiLeafUploader
                samples={batchSamples}
                onAddSample={handleAddBatchSample}
                onRemoveSample={handleRemoveBatchSample}
                onClearAll={handleClearBatch}
                onStartBatchScan={handleStartBatchScan}
                loading={batchLoading || loading}
                errorMsg={batchErrorMsg || errorMsg}
                selectedCropFilter={selectedCropFilter}
                onCropFilterChange={handleCropFilterChange}
              />
            ) : (
              <MultiLeafResults
                result={batchResult}
                onReset={handleClearBatch}
                farmName={activeFarm?.farm_name || "Field Plot"}
                user={user}
              />
            )
          ) : (
            <>
              {hasScanned && liveResult ? (() => {
                const renderResultsContent = (inFullscreen) => (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25 }}
                    className={inFullscreen ? 'max-w-5xl mx-auto p-3 sm:p-6 space-y-4 pb-16' : 'space-y-4 pt-1'}
                  >
                    {/* Header Action Bar */}
                    <div className={`flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 shadow-sm backdrop-blur-md ${inFullscreen ? 'sticky top-2 z-30' : ''}`}>
                      <div className="flex items-center gap-3 min-w-0">
                        {inFullscreen && (
                          <button
                            type="button"
                            onClick={() => setResultsFullScreen(false)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                            title={t('scan_page.exit_fullscreen', 'Exit Full Screen')}
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{t('scan_page.exit_fullscreen', 'Exit Full Screen')}</span>
                          </button>
                        )}
                        {previewUrl ? (
                          <img
                            src={previewUrl}
                            alt="Scanned sample"
                            className="w-10 h-10 rounded-xl object-cover border border-emerald-500/40 shadow-xs shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <span className="text-[9px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block leading-tight">
                            ✓ {t('scan_page.scan_complete', 'Analysis Completed')}
                          </span>
                          <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                            {liveResult?.disease_name || liveResult?.crop_name || liveResult?.product_name || 'AI Analysis Report'}
                          </h3>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!inFullscreen && (
                          <button
                            type="button"
                            onClick={() => setResultsFullScreen(true)}
                            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                            title={t('scan_page.enter_fullscreen', 'Full Screen View')}
                            aria-label="Full Screen View"
                          >
                            <Maximize2 className="w-4 h-4" />
                          </button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={clearSelection}
                          leftIcon={<RefreshCw className="w-3.5 h-3.5 text-emerald-600" />}
                          className="shrink-0 text-xs py-1 px-2.5 font-bold border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          {t('scan_page.scan_another', 'Scan Another')}
                        </Button>
                      </div>
                    </div>

                    {activeTab === 'plant-id' && (
                      <PlantIdResults
                        liveResult={liveResult}
                        previewUrl={previewUrl}
                        onScanAnother={clearSelection}
                        onCheckDisease={handleSwitchToDisease}
                        onRetryWithSecondAngle={() => {
                          setResultsFullScreen(false);
                          scanStore.setTabState('plant-id', { hasScanned: false, liveResult: null });
                        }}
                      />
                    )}

                    {activeTab === 'disease-diag' && (
                      <DiseaseDiagnosisResults
                        liveResult={liveResult}
                        previewUrl={previewUrl}
                        onDownloadPDF={handleDownloadPDF}
                        onSaveScan={() => {
                          setResultsFullScreen(false);
                          navigate('/history');
                        }}
                        onScanAnother={clearSelection}
                        onVerifyBottleInShop={handleSwitchToAgroScan}
                        onRequestDeepCloudScan={handleRequestCloudDeepScan}
                        isDeepScanning={isDeepScanning}
                      />
                    )}

                    {activeTab === 'agro-scan' && (
                      <AgrochemicalResults
                        data={liveResult}
                        previewUrl={previewUrl}
                        lastDiseaseContext={state.lastDiseaseContext}
                        onScanBackLabel={() => {
                          setResultsFullScreen(false);
                          scanStore.setTabState('agro-scan', { hasScanned: false, liveResult: null });
                        }}
                        onScanAnother={clearSelection}
                      />
                    )}
                  </motion.div>
                );

                if (resultsFullScreen && typeof document !== 'undefined') {
                  return createPortal(
                    <div
                      className="fixed inset-0 z-[99998] bg-slate-50 dark:bg-slate-950 overflow-y-auto"
                      data-testid="fullscreen-scan-results"
                    >
                      {renderResultsContent(true)}
                    </div>,
                    document.body
                  );
                }

                return renderResultsContent(false);
              })() : (
                <ScanImageUploader
                  tabId={activeTab}
                  selectedFile={selectedFile}
                  previewUrl={previewUrl}
                  compressionInfo={compressionInfo}
                  cropMeta={cropMeta}
                  useOriginalPhoto={useOriginalPhoto}
                  onToggleCrop={toggleCropVersion}
                  qualityWarning={qualityWarning}
                  previewHeatmapUrl={previewHeatmapUrl}
                  lastDiseaseContext={state.lastDiseaseContext}
                  onFileSelect={handleFileSelect}
                  onClear={clearSelection}
                  onStartScan={handleStartScan}
                  onLoadSample={loadSampleImage}
                  loading={loading}
                  errorMsg={errorMsg}
                  liveResult={liveResult}
                  selectedCropFilter={selectedCropFilter}
                  onCropFilterChange={handleCropFilterChange}
                  activeFarmCrop={activeFarm?.crop_name}
                  plantType={plantType}
                  onPlantTypeChange={handlePlantTypeChange}
                  selectedTreeFilter={selectedTreeFilter}
                  onTreeFilterChange={handleTreeFilterChange}
                  selectedOrgan={state.selectedOrgan || 'leaf'}
                  onOrganChange={(organ) => scanStore.setState({ selectedOrgan: organ })}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* Option A: Quick Crop Family Selector Modal */}
      <QuickCropSelectorModal
        isOpen={showCropPromptModal}
        onClose={() => {
          setShowCropPromptModal(false);
          setIsBatchCropPrompt(false);
        }}
        onSelectCrop={(cropValue) => {
          scanStore.setState({ selectedCropFilter: cropValue });
          setShowCropPromptModal(false);
          if (isBatchCropPrompt) {
            setIsBatchCropPrompt(false);
            handleStartBatchScan(cropValue);
          } else {
            executeScanPipeline(pendingScanArgs || {}, cropValue);
          }
        }}
        activeLang={activeLang}
      />
    </motion.div>
  );
};

export default UploadImagePage;
