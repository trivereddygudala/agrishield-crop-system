import { getLocalizedField } from '../../utils/localizationHelper';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Truck,
  Droplets,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  MapPin,
  Phone,
  MessageSquare,
  Search,
  Plus,
  Trash2,
  Star,
  Zap,
  Sparkles,
  ShieldCheck,
  DollarSign,
  User,
  Sliders,
  Compass,
  ArrowRight,
  ChevronRight,
  Info,
  X,
  Activity,
  Layers,
  Check,
  FileText,
  TrendingUp,
  Settings,
  Bot,
  Send,
  RefreshCw,
  ArrowLeft,
  RotateCcw,
  Headphones,
  Fuel,
  Wrench,
  Navigation,
  Receipt,
  Download,
  Share2,
  Camera,
  ChevronLeft,
  QrCode,
  Copy,
  Edit3,
  CloudRain,
  Shield,
  Volume2,
  Banknote,
  Scale,
  IndianRupee,
  ClipboardList,
  Wheat
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import API from '../../services/api';
import { getUserNotificationCache, setUserNotificationCache } from '../../utils/notificationStorage';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/toast';
import { useUndoableAction } from '../../hooks/useUndoableAction';
import { Button } from '../../components/ui/index';
import GoogleMessageReader from '../../components/common/GoogleMessageReader';
import VoiceInputButton from '../../components/common/VoiceInputButton';
import { exportProviderFleetLedgerCSV } from '../../utils/exportReportingHub';
import { normalizeLanguage } from '../../utils/localizationHelper';
import { compressImageForUpload } from '../../utils/imageCompression';
import {
  MACHINERY_CATEGORY_CONFIG,
  getMachineConfig,
  getMachinePrimaryRate,
  formatBookingScope,
  formatMachineSpecsList,
  formatTimeWindow,
  getDefaultTimeWindowForSlot,
} from '../../utils/machineryConfig';
import {
  deduplicateEquipment,
  deduplicateBookings,
  getDeletedEquipmentIds,
  saveDeletedEquipmentId,
  getDeletedBookingIds,
  saveDeletedBookingId
} from '../../utils/equipmentDeduplication';
import { recordCrossDeviceDeletion } from '../../services/crossDeviceSync';
import { queueMutation, isOfflineOrNetworkFailure } from '../../utils/offlineOutbox';
import { CURATED_FARM_PHOTOS } from '../../services/photoService';

// Concept 2 Clean Studio Machinery Image Resolver
const getEquipmentFallbackImage = (category, title = '') => {
  const t = String(title || '').toLowerCase();
  const c = String(category || '').toLowerCase();
  const photos = (typeof CURATED_FARM_PHOTOS !== 'undefined' && CURATED_FARM_PHOTOS) ? CURATED_FARM_PHOTOS : {};
  if (c === 'drone' || t.includes('drone') || t.includes('agras') || t.includes('spray')) {
    return photos.drone || 'https://images.unsplash.com/photo-1508614589041-895b88991e3e?auto=format&fit=crop&w=800&q=80';
  }
  if (c === 'irrigation' || c === 'pump' || t.includes('pump') || t.includes('solar') || t.includes('water')) {
    return photos.solarPump || 'https://images.unsplash.com/photo-1563514227147-6d2ff665a6a0?auto=format&fit=crop&w=800&q=80';
  }
  if (c === 'harvester' || t.includes('harvester') || t.includes('cutter')) {
    return photos.harvester || 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?auto=format&fit=crop&w=800&q=80';
  }
  if (c === 'implement' || t.includes('rotavator') || t.includes('plough') || t.includes('tiller')) {
    return photos.rotavator || 'https://images.unsplash.com/photo-1589923188900-85dae523342b?auto=format&fit=crop&w=800&q=80';
  }
  if (t.includes('john deere')) {
    return photos.tractor || 'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=800&q=80';
  }
  return photos.tractorJohnDeere || photos.tractorField || 'https://images.unsplash.com/photo-1594771804886-a933bb2d609b?auto=format&fit=crop&w=800&q=80';
};

// Safely extract canonical location details from user/provider profile
const parseUserLocation = (user) => {
  const pLoc = user?.provider_profile?.hub_location;
  if (pLoc && typeof pLoc === 'object') {
    return {
      village: pLoc.village || '',
      district: pLoc.district || '',
      mandal: pLoc.mandal || '',
      state: pLoc.state || ''
    };
  }
  const fLoc = user?.farm_location;
  if (fLoc && typeof fLoc === 'object') {
    return {
      village: fLoc.village || '',
      district: fLoc.district || '',
      mandal: fLoc.mandal || '',
      state: fLoc.state || ''
    };
  }
  if (typeof fLoc === 'string' && fLoc.trim()) {
    const parts = fLoc.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length === 1) {
      return { village: parts[0], district: parts[0], mandal: '', state: '' };
    } else if (parts.length === 2) {
      return { village: parts[0], district: parts[1], mandal: '', state: '' };
    } else if (parts.length === 3) {
      return { village: parts[0], district: parts[1], mandal: '', state: parts[2] };
    } else if (parts.length >= 4) {
      return { village: parts[0], mandal: parts[1], district: parts[2], state: parts[3] };
    }
  }
  return { village: '', district: '', mandal: '', state: '' };
};

// FIX 3: Isolated Provider Fleet Storage Key Helper
export const getProviderFleetStorageKey = (userId) => {
  return userId ? `agrishield_provider_fleet_inventory_${userId}` : 'agrishield_provider_fleet_inventory';
};

/**
 * L-2 Canonical Booking Cost Helper:
 * Extracts or safely derives legitimate booking cost without fabricating revenue.
 * Treats 0 and '0' as valid financial numbers.
 * Never defaults missing amounts to arbitrary numbers like 2500 or 800.
 * Returns a finite non-negative number; returns 0 if indeterminate.
 */
export const getBookingCost = (booking) => {
  if (!booking || typeof booking !== 'object') {
    return 0;
  }

  // 1. Explicit canonical totalCost property
  if (booking.totalCost !== undefined && booking.totalCost !== null && booking.totalCost !== '') {
    const parsed = Number(booking.totalCost);
    if (!isNaN(parsed) && isFinite(parsed)) {
      return Math.max(0, parsed);
    }
  }

  // 2. Explicit alternative total_cost property
  if (booking.total_cost !== undefined && booking.total_cost !== null && booking.total_cost !== '') {
    const parsed = Number(booking.total_cost);
    if (!isNaN(parsed) && isFinite(parsed)) {
      return Math.max(0, parsed);
    }
  }

  // 3. Explicit amount or fare property if present
  if (booking.fare !== undefined && booking.fare !== null && booking.fare !== '') {
    const parsed = Number(booking.fare);
    if (!isNaN(parsed) && isFinite(parsed)) {
      return Math.max(0, parsed);
    }
  }
  if (booking.amount !== undefined && booking.amount !== null && booking.amount !== '') {
    const parsed = Number(booking.amount);
    if (!isNaN(parsed) && isFinite(parsed)) {
      return Math.max(0, parsed);
    }
  }

  // 4. Safely derive from unit rate and quantity if both exist and are valid
  const rate = Number(booking.rateApplied || booking.ratePerTank || booking.ratePerAcre || booking.ratePerHour || booking.hourlyRate || booking.rate);
  const units = Number(booking.quantity || booking.acres || booking.acreage || booking.hours);
  if (!isNaN(rate) && isFinite(rate) && rate > 0 && !isNaN(units) && isFinite(units) && units > 0) {
    return Math.round(rate * units);
  }

  // 5. Data honesty: return 0 rather than inventing arbitrary amounts (e.g. 2500 or 800)
  return 0;
};

export default function ProviderDashboardPage() {
  const { t, i18n } = useTranslation();
  const currentLang = normalizeLanguage(i18n?.language || user?.preferred_language || 'en');
  const isTe = currentLang === 'te';
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const { executeWithUndo } = useUndoableAction();
  const pendingUndoBookingIdsRef = React.useRef(new Set());
  const pendingUndoMachineIdsRef = React.useRef(new Set());
  const userLocation = useMemo(() => parseUserLocation(user), [user]);

  // Active Provider View Tab & URL synchronization
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(requestedTab || 'overview'); // 'overview' | 'fleet' | 'orders' | 'calendar' | 'earnings' | 'copilot'

  useEffect(() => {
    if (requestedTab && ['overview', 'fleet', 'orders', 'calendar', 'earnings', 'copilot'].includes(requestedTab)) {
      setActiveTab(requestedTab);
    } else if (!requestedTab) {
      setActiveTab('overview');
    }
  }, [requestedTab]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    if (tab === 'overview') {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('tab');
      setSearchParams(nextParams);
    } else {
      setSearchParams({ tab });
    }
  };

  // ── 0. Job Completion & Payment Settlement Modal State (Unlocks Only After Finish Work) ──
  const [settlementModalBooking, setSettlementModalBooking] = useState(null);
  const [settlementMode, setSettlementMode] = useState('cash'); // 'cash' | 'upi' | 'partial'
  const [settlementAmount, setSettlementAmount] = useState(0);
  const [settlementAdvance, setSettlementAdvance] = useState(0);
  const [settlementUpiVerified, setSettlementUpiVerified] = useState(false);

  // ── 0b. Provider Accept & Service Time Window Modal State (e.g. 2:00 PM - 4:00 PM) ──
  const [acceptTimeModalBooking, setAcceptTimeModalBooking] = useState(null);
  const [acceptStartTime, setAcceptStartTime] = useState('14:00');
  const [acceptEndTime, setAcceptEndTime] = useState('16:00');
  const [acceptOperatorName, setAcceptOperatorName] = useState('');
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  // Web Audio Smart Soundbox Chime (Zero External Dependencies)
  const playSmartSoundboxChime = useCallback((amount) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      // 4-tone ascending smart speaker chime sequence (C5, E5, G5, C6)
      const frequencies = [523.25, 659.25, 783.99, 1046.50];
      frequencies.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.11);
        gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.11 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.11);
        osc.stop(ctx.currentTime + idx * 0.11 + 0.26);
      });
    } catch (_) {}
  }, []);

  // Phase 1: Cloud Sync Coordinator for Provider Operational Ledgers
  const [providerKycStatus, setProviderKycStatus] = useState('unverified');
  const syncProviderOperationsToCloud = useCallback(async (partialOps) => {
    const endpoint = '/api/v1/equipment/provider/operations';
    const headers = { 'Idempotency-Key': `idemp_ops_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` };
    if (isOfflineOrNetworkFailure()) {
      await queueMutation({
        type: 'PROVIDER_OPERATIONS',
        endpoint,
        method: 'PUT',
        payload: partialOps,
        headers,
      }).catch(() => {});
      return;
    }
    try {
      await API.put(endpoint, partialOps, { headers });
    } catch (err) {
      if (isOfflineOrNetworkFailure(err)) {
        await queueMutation({
          type: 'PROVIDER_OPERATIONS',
          endpoint,
          method: 'PUT',
          payload: partialOps,
          headers,
        }).catch(() => {});
      }
    }
  }, []);

  // ── 1. Rental Schedule Calendar State (7-Day & 30-Day Matrix) ──
  const [calendarOffsetDays, setCalendarOffsetDays] = useState(0);
  const [calendarBlocks, setCalendarBlocks] = useState(() => {
    try {
      const raw = localStorage.getItem('agrishield_provider_calendar_blocks');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  });
  const [slotBlockModalData, setSlotBlockModalData] = useState(null);
  const [slotBlockReason, setSlotBlockReason] = useState('Personal Farm Use');

  const toggleBlockSlot = (machineId, dateIso, reason = 'Personal Farm Use') => {
    const key = `${machineId}_${dateIso}`;
    setCalendarBlocks(prev => {
      const updated = { ...prev };
      if (updated[key]) {
        delete updated[key];
        toast.info(t('provider_hub.unblock_slot_btn', 'Release Slot'), `Slot for ${dateIso} released to available.`);
      } else {
        updated[key] = { reason, date: dateIso, machineId, createdAt: new Date().toISOString() };
        toast.warning(t('provider_hub.block_slot_btn', 'Block Slot'), `Slot for ${dateIso} locked for ${reason}.`);
      }
      try {
        localStorage.setItem('agrishield_provider_calendar_blocks', JSON.stringify(updated));
      } catch (e) { }
      syncProviderOperationsToCloud({ calendarBlocks: updated });
      return updated;
    });
    setSlotBlockModalData(null);
  };

  // ── 2. Diesel & Operator Expense Ledger (Net Profit Calculator) ──
  const [expenseModalBooking, setExpenseModalBooking] = useState(null);
  const [dieselLitersInput, setDieselLitersInput] = useState('');
  const [dieselPriceInput, setDieselPriceInput] = useState('94');
  const [driverWageInput, setDriverWageInput] = useState('700');
  const [driverNameInput, setDriverNameInput] = useState('');
  const [driverPhoneInput, setDriverPhoneInput] = useState('');
  const [miscExpenseInput, setMiscExpenseInput] = useState('');
  const [jobExpensesMap, setJobExpensesMap] = useState(() => {
    try {
      const raw = localStorage.getItem('agrishield_provider_job_expenses');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  });

  // Upgrade 1: Provider Dynamic UPI Settlement State
  const [providerUpiId, setProviderUpiId] = useState(() => {
    try {
      return localStorage.getItem('agrishield_provider_upi_id') || user?.upiId || 'agrishield.provider@upi';
    } catch (e) {
      return 'agrishield.provider@upi';
    }
  });
  const [isEditingUpi, setIsEditingUpi] = useState(false);
  const [customUpiInput, setCustomUpiInput] = useState('');

  // Upgrade 7: Emergency Mid-Job Breakdown Backup Dispatch State
  const [breakdownModalBooking, setBreakdownModalBooking] = useState(null);
  const [breakdownPartInput, setBreakdownPartInput] = useState('Hydraulic Lift Failure');
  const [breakdownRemAcresInput, setBreakdownRemAcresInput] = useState('1.5');
  const [breakdownNotesInput, setBreakdownNotesInput] = useState('');
  const [breakdownRecordsMap, setBreakdownRecordsMap] = useState(() => {
    try {
      const raw = localStorage.getItem('agrishield_provider_breakdowns');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  });

  // Upgrade 8: Before & After Field Work Photo Verification Proof
  const [workPhotoProofMap, setWorkPhotoProofMap] = useState(() => {
    try {
      const raw = localStorage.getItem('agrishield_provider_photo_proofs');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  });

  const handleUploadPhotoProof = async (bookingId, stage, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageForUpload(file, { maxDimension: 1200, quality: 0.8 });
      const reader = new FileReader();
      reader.onload = () => {
        const b64 = reader.result;
        setWorkPhotoProofMap(prev => {
          const current = prev[bookingId] || {};
          const updated = {
            ...prev,
            [bookingId]: {
              ...current,
              [stage]: b64,
              updatedAt: new Date().toISOString()
            }
          };
          try {
            localStorage.setItem('agrishield_provider_photo_proofs', JSON.stringify(updated));
          } catch (_) {}
          syncProviderOperationsToCloud({ workPhotoProofMap: updated });
          return updated;
        });
        toast.success(t('provider_hub.photo_proof_title', 'Field Work Photo Verification Proof'), 'Photo saved with verified field timestamp.');
      };
      reader.readAsDataURL(compressed.file || file);
    } catch (err) {
      console.warn('Photo proof compression error:', err);
    }
  };

  const handleOpenExpenseModal = (booking) => {
    const bId = String(booking.id || booking.bookingId);
    const existing = jobExpensesMap[bId];
    if (existing) {
      setDieselLitersInput(String(existing.dieselLiters || ''));
      setDieselPriceInput(String(existing.dieselPrice || '94'));
      setDriverWageInput(String(existing.driverWage || '700'));
      setDriverNameInput(existing.driverName || booking.assignedDriverName || 'Rama Rao (Operator)');
      setDriverPhoneInput(existing.driverPhone || booking.assignedDriverPhone || user?.phone || '');
      setMiscExpenseInput(String(existing.miscExpense || ''));
    } else {
      const acres = parseFloat(booking.acres || 2) || 2;
      setDieselLitersInput(String(Math.round(acres * 4.5))); // ~4.5L/acre typical rotavator baseline
      setDieselPriceInput('94');
      setDriverWageInput('700');
      setDriverNameInput(booking.assignedDriverName || 'Rama Rao (Operator)');
      setDriverPhoneInput(booking.assignedDriverPhone || user?.phone || '');
      setMiscExpenseInput('');
    }
    setExpenseModalBooking(booking);
  };

  const handleSaveJobExpenses = (e) => {
    e?.preventDefault();
    if (!expenseModalBooking) return;
    const bId = String(expenseModalBooking.id || expenseModalBooking.bookingId);
    const liters = parseFloat(dieselLitersInput) || 0;
    const pricePerL = parseFloat(dieselPriceInput) || 94;
    const dieselTotal = Math.round(liters * pricePerL);
    const driverWage = parseFloat(driverWageInput) || 0;
    const miscFee = parseFloat(miscExpenseInput) || 0;
    const totalExpenses = dieselTotal + driverWage + miscFee;
    const grossRev = getBookingCost(expenseModalBooking);
    const netProfit = Math.max(0, grossRev - totalExpenses);

    const expenseRecord = {
      bookingId: bId,
      dieselLiters: liters,
      dieselPrice: pricePerL,
      dieselCost: dieselTotal,
      driverWage,
      driverName: driverNameInput.trim(),
      driverPhone: driverPhoneInput.trim(),
      miscExpense: miscFee,
      totalExpenses,
      grossRevenue: grossRev,
      netProfit,
      updatedAt: new Date().toISOString()
    };

    setJobExpensesMap(prev => {
      const updated = { ...prev, [bId]: expenseRecord };
      try {
        localStorage.setItem('agrishield_provider_job_expenses', JSON.stringify(updated));
      } catch (err) { }
      syncProviderOperationsToCloud({ jobExpensesMap: updated });
      return updated;
    });

    // Also update bookings list state with assigned operator details
    setBookingsList(prev => prev.map(b => (String(b.id || b.bookingId) === bId ? {
      ...b,
      assignedDriverName: driverNameInput.trim(),
      assignedDriverPhone: driverPhoneInput.trim(),
      driverWage
    } : b)));

    toast.success(
      t('provider_hub.net_pocket_profit', 'Net Pocket Profit Updated'),
      `Logged ₹${totalExpenses.toLocaleString('en-IN')} expenses. Net Profit: ₹${netProfit.toLocaleString('en-IN')}`
    );
    setExpenseModalBooking(null);
  };

  // ── 3. Digital Bill & WhatsApp Receipt State ──
  const [receiptModalBooking, setReceiptModalBooking] = useState(null);

  const handleOpenAcceptOrScheduleModal = (booking) => {
    if (!booking) return;
    setAcceptTimeModalBooking(booking);
    if (booking.startTime && booking.endTime) {
      setAcceptStartTime(String(booking.startTime).slice(0, 5));
      setAcceptEndTime(String(booking.endTime).slice(0, 5));
    } else {
      const defWin = getDefaultTimeWindowForSlot(booking.timeSlot || booking.slot);
      setAcceptStartTime(defWin.startTime);
      setAcceptEndTime(defWin.endTime);
    }
    setAcceptOperatorName(booking.assignedDriverName || '');
  };

  const handleConfirmAcceptWithSchedule = async (e) => {
    e?.preventDefault();
    if (!acceptTimeModalBooking) return;
    if (!acceptStartTime || !acceptEndTime || acceptStartTime >= acceptEndTime) {
      toast.warning(t('provider_hub.invalid_time_window', 'Invalid Time Window'), t('provider_hub.end_after_start', 'End time must be later than start time.'));
      return;
    }
    const bId = acceptTimeModalBooking.id || acceptTimeModalBooking.bookingId;
    const windowStr = formatTimeWindow(acceptStartTime, acceptEndTime);
    const isCurrentlyPending = !acceptTimeModalBooking.status || acceptTimeModalBooking.status === 'pending';

    if (isCurrentlyPending) {
      await handleUpdateBookingStatus(bId, 'confirmed', '', {
        startTime: acceptStartTime,
        endTime: acceptEndTime,
        confirmedTimeWindow: windowStr,
        assignedDriverName: acceptOperatorName.trim() || undefined,
      });
      setAcceptTimeModalBooking(null);
      return;
    }

    setIsSavingSchedule(true);
    const schedulePayload = {
      startTime: acceptStartTime,
      endTime: acceptEndTime,
      confirmedTimeWindow: windowStr,
      assignedDriverName: acceptOperatorName.trim() || undefined,
    };
    try {
      const res = await API.patch(`/api/v1/equipment/bookings/${bId}/schedule`, schedulePayload);
      const updatedBooking = res.data?.booking;
      setBookingsList(prev => {
        const next = prev.map(b =>
          (b.id === bId || b.bookingId === bId)
            ? { ...b, ...(updatedBooking || {}), ...schedulePayload, scheduledTimeWindow: windowStr }
            : b
        );
        persistBookingsStorage(next);
        return next;
      });
      window.dispatchEvent(new Event('agrishield_bookings_updated'));
      toast.success(t('provider_hub.time_window_saved', 'Service Time Updated'), `${windowStr}`);
      setAcceptTimeModalBooking(null);
    } catch (err) {
      toast.error(t('provider_hub.schedule_update_failed', 'Could not update schedule'), err?.response?.data?.detail || 'Please check for overlapping bookings.');
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleOpenSettlementModal = (booking) => {
    if (!booking) return;
    setSettlementModalBooking(booking);
    const cost = getBookingCost(booking);
    const farmerReportedMode = String(booking.farmerPaymentReported?.paymentMode || '').toLowerCase();
    setSettlementMode(farmerReportedMode.includes('upi') ? 'upi' : 'cash');
    setSettlementAmount(cost);
    setSettlementAdvance(cost);
    setSettlementUpiVerified(farmerReportedMode.includes('upi'));
  };

  const handleFinishWorkBooking = async (booking) => {
    if (!booking) return;
    const bId = booking.id || booking.bookingId;
    await handleUpdateBookingStatus(bId, 'work_finished', '', {
      workFinishedAt: new Date().toISOString(),
      providerUpiId,
    });
    // Payment modal unlocks ONLY at this exact moment when provider taps Finish Work
    handleOpenSettlementModal({
      ...booking,
      status: 'work_finished',
      providerUpiId,
    });
  };

  const handleConfirmJobSettlement = async (booking, mode, receivedAmount, advanceAmt) => {
    if (!booking) return;
    const bId = String(booking.id || booking.bookingId || booking._id || 'BK-1');
    const totalCost = getBookingCost(booking);
    const recAmt = Number(receivedAmount) || totalCost;
    const advAmt = Number(advanceAmt) || 0;
    const balDue = mode === 'partial' ? Math.max(0, totalCost - advAmt) : 0;

    if (mode === 'upi') {
      playSmartSoundboxChime(recAmt);
    }

    const modeLabel = mode === 'cash'
      ? t('provider_hub.paid_cash_field', 'Paid by Cash on Field')
      : mode === 'upi'
      ? t('provider_hub.paid_upi_online', 'Paid via Online UPI')
      : t('provider_hub.paid_partial_advance', 'Partial Advance Paid');

    // 1. Update dues map
    const duesRecord = {
      bookingId: bId,
      totalAgreed: totalCost,
      total: totalCost,
      advancePaid: mode === 'partial' ? advAmt : totalCost,
      balanceDue: balDue,
      isSettled: balDue === 0,
      paymentMode: modeLabel,
      settlementType: mode,
      lastUpdated: new Date().toISOString()
    };

    setDuesMap(prev => {
      const next = { ...prev, [bId]: duesRecord };
      try { localStorage.setItem('agrishield_provider_booking_dues', JSON.stringify(next)); } catch (_) {}
      try { localStorage.setItem('agrishield_provider_dues', JSON.stringify(next)); } catch (_) {}
      syncProviderOperationsToCloud({ duesMap: next });
      return next;
    });

    // 2. Call handleUpdateBookingStatus with settlement metadata
    await handleUpdateBookingStatus(booking.id || booking.bookingId, 'completed', '', {
      paymentMode: modeLabel,
      settlementType: mode,
      settledAmount: recAmt,
      advancePaid: mode === 'partial' ? advAmt : totalCost,
      balanceDue: balDue
    });

    // 3. Close settlement modal & auto-open official voucher
    setSettlementModalBooking(null);
    setReceiptModalBooking({
      ...booking,
      status: 'completed',
      paymentMode: modeLabel,
      settlementType: mode,
      totalCost,
      settledAmount: recAmt
    });
  };

  const handleShareReceiptWhatsApp = (booking) => {
    if (!booking) return;
    const bId = booking.id || booking.bookingId || 'BK-1';
    const farmerName = booking.farmerName || 'Farmer';
    const machine = booking.equipmentTitle || booking.title || 'Farm Machinery';
    const acres = booking.acres || 2;
    const total = getBookingCost(booking);
    const dues = duesMap[String(bId)] || {};
    const advance = dues.advancePaid !== undefined ? dues.advancePaid : total;
    const balance = dues.balanceDue !== undefined ? dues.balanceDue : 0;
    const payMode = booking.paymentMode || dues.paymentMode || 'Cash on Field';
    const phone = booking.farmerPhone || booking.contactPhone || booking.phone || '';
    const cleanPhone = String(phone).replace(/\D/g, '');

    const text = encodeURIComponent(
      `🌾 *AGRISHIELD MACHINERY RENTAL BILL / రసీదు*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📄 *Bill No:* #${bId}\n` +
      `🚜 *Machinery:* ${machine}\n` +
      `👨‍🌾 *Farmer:* ${farmerName}\n` +
      `📍 *Field Area:* ${acres} Acres\n` +
      `💰 *Total Rental Fee:* ₹${total.toLocaleString('en-IN')}\n` +
      `💳 *Payment Method:* ${payMode}\n` +
      `✅ *Advance Paid:* ₹${advance.toLocaleString('en-IN')}\n` +
      (balance > 0 ? `⚠️ *Pending Balance Due:* ₹${balance.toLocaleString('en-IN')}\n` : `✨ *Payment Status:* 100% Fully Settled (${payMode})\n`) +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏢 *Provider:* ${user?.name || 'AgriShield Verified Provider'}\n` +
      `📞 *Contact:* ${user?.phone || 'Field Dispatch'}\n` +
      `🙏 *Thank you for choosing AgriShield Farm Mechanization!*`
    );

    // Direct WhatsApp redirect to contact & member selector without locking to a single pre-filled recipient
    const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const whatsappWebUrl = `https://api.whatsapp.com/send?text=${text}`;

    if (isMobile) {
      // Directly launches native WhatsApp app and immediately opens contact/group selector screen
      window.location.href = `whatsapp://send?text=${text}`;
      // Fallback to web URL if custom scheme is unhandled
      setTimeout(() => {
        if (typeof document !== 'undefined' && document.hasFocus && document.hasFocus()) {
          window.open(whatsappWebUrl, '_blank', 'noopener,noreferrer');
        }
      }, 750);
    } else {
      // On desktop, opens WhatsApp Web or prompts desktop app to choose recipient
      window.open(whatsappWebUrl, '_blank', 'noopener,noreferrer');
    }
  };

  // ── 4. GPS Plot Route Navigator ──
  const handleNavigateToPlot = (booking) => {
    const village = booking.village || booking.locationVillage || booking.location?.village || '';
    const mandal = booking.mandal || booking.locationMandal || booking.location?.mandal || '';
    const district = booking.district || booking.locationDistrict || booking.location?.district || userLocation.district || '';
    const query = [village, mandal, district, 'Andhra Pradesh'].filter(Boolean).join(', ');
    const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query || 'Rural Field Hub')}`;
    window.open(mapsUrl, '_blank', 'noopener,noreferrer');
  };

  // ── 5. Advance & Pending Balance Dues (Udhari Ledger) ──
  const [duesMap, setDuesMap] = useState(() => {
    try {
      const raw = localStorage.getItem('agrishield_provider_booking_dues');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  });
  const [duesModalBooking, setDuesModalBooking] = useState(null);
  const [advancePaidInput, setAdvancePaidInput] = useState('');
  const [duesFilterOnly, setDuesFilterOnly] = useState(false);

  const handleOpenDuesModal = (booking) => {
    const bId = String(booking.id || booking.bookingId);
    const existing = duesMap[bId];
    const total = getBookingCost(booking);
    if (existing && existing.advancePaid !== undefined) {
      setAdvancePaidInput(String(existing.advancePaid));
    } else {
      setAdvancePaidInput(String(total));
    }
    setDuesModalBooking(booking);
  };

  const handleSaveDues = (e) => {
    e?.preventDefault();
    if (!duesModalBooking) return;
    const bId = String(duesModalBooking.id || duesModalBooking.bookingId);
    const total = getBookingCost(duesModalBooking);
    const advance = Math.min(total, parseFloat(advancePaidInput) || 0);
    const balance = Math.max(0, total - advance);

    setDuesMap(prev => {
      const updated = {
        ...prev,
        [bId]: {
          bookingId: bId,
          total,
          advancePaid: advance,
          balanceDue: balance,
          isSettled: balance === 0,
          updatedAt: new Date().toISOString()
        }
      };
      try {
        localStorage.setItem('agrishield_provider_booking_dues', JSON.stringify(updated));
      } catch (err) { }
      syncProviderOperationsToCloud({ duesMap: updated });
      return updated;
    });

    toast.success(
      balance === 0 ? 'Fully Settled' : 'Partial Payment Saved',
      balance === 0 ? 'Order marked 100% paid.' : `Remaining balance due: ₹${balance.toLocaleString('en-IN')}`
    );
    setDuesModalBooking(null);
  };

  // Upgrade A: 1-Tap Direct Quick Settle (Zero Modals)
  const handleQuickSettleDue = (booking) => {
    if (!booking) return;
    const bId = String(booking.id || booking.bookingId);
    const total = getBookingCost(booking);
    setDuesMap(prev => {
      const updated = {
        ...prev,
        [bId]: {
          bookingId: bId,
          total,
          advancePaid: total,
          balanceDue: 0,
          isSettled: true,
          updatedAt: new Date().toISOString()
        }
      };
      try {
        localStorage.setItem('agrishield_provider_booking_dues', JSON.stringify(updated));
      } catch (err) { }
      syncProviderOperationsToCloud({ duesMap: updated });
      return updated;
    });

    toast.success(
      t('provider_hub.fully_settled', 'Fully Paid & Settled'),
      `₹${total.toLocaleString('en-IN')} ${t('provider_hub.full_paid_toast', 'marked 100% paid on field.')}`
    );
  };

  // ── 6. Machinery Hours & Service Maintenance Meter ──
  const [serviceHoursMap, setServiceHoursMap] = useState(() => {
    try {
      const raw = localStorage.getItem('agrishield_provider_service_hours');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  });

  const getMachineServiceInfo = useCallback((machineId) => {
    const s = serviceHoursMap[String(machineId)] || { currentHours: 185, lastServiceHours: 0, serviceInterval: 250 };
    const hoursSinceService = s.currentHours - (s.lastServiceHours || 0);
    const remaining = Math.max(0, (s.serviceInterval || 250) - hoursSinceService);
    const percent = Math.min(100, Math.round((hoursSinceService / (s.serviceInterval || 250)) * 100));
    return { ...s, hoursSinceService, remaining, percent };
  }, [serviceHoursMap]);

  const handleMarkMachineServiced = (machineId, machineTitle) => {
    setServiceHoursMap(prev => {
      const current = prev[String(machineId)]?.currentHours || 185;
      const updated = {
        ...prev,
        [String(machineId)]: {
          currentHours: current,
          lastServiceHours: current,
          serviceInterval: 250,
          lastServicedDate: new Date().toISOString().split('T')[0]
        }
      };
      try {
        localStorage.setItem('agrishield_provider_service_hours', JSON.stringify(updated));
      } catch (e) { }
      syncProviderOperationsToCloud({ serviceHoursMap: updated });
      return updated;
    });
    toast.success('Service Recorded', `${machineTitle} marked as serviced! Next 250hr cycle started.`);
  };

  // Phase 1: Hydrate Provider Operational Ledgers from MongoDB across devices
  useEffect(() => {
    if (!user?.id && !user?._id) return;
    let isMounted = true;
    const hydrateOperations = async () => {
      try {
        const res = await API.get('/api/v1/equipment/provider/operations');
        if (!isMounted || !res?.data) return;
        const data = res.data;

        if (data.kycStatus) setProviderKycStatus(data.kycStatus);
        if (data.providerUpiId && !localStorage.getItem('agrishield_provider_upi_id')) {
          setProviderUpiId(data.providerUpiId);
          try { localStorage.setItem('agrishield_provider_upi_id', data.providerUpiId); } catch (_) {}
        }

        const mergeDict = (setter, lsKey, remoteMap) => {
          if (!remoteMap || typeof remoteMap !== 'object' || Object.keys(remoteMap).length === 0) return;
          setter(prev => {
            const merged = { ...remoteMap, ...prev };
            try { localStorage.setItem(lsKey, JSON.stringify(merged)); } catch (_) {}
            return merged;
          });
        };

        mergeDict(setDuesMap, 'agrishield_provider_booking_dues', data.duesMap);
        mergeDict(setJobExpensesMap, 'agrishield_provider_job_expenses', data.jobExpensesMap);
        mergeDict(setBreakdownRecordsMap, 'agrishield_provider_breakdowns', data.breakdownRecordsMap);
        mergeDict(setWorkPhotoProofMap, 'agrishield_provider_photo_proofs', data.workPhotoProofMap);
        mergeDict(setCalendarBlocks, 'agrishield_provider_calendar_blocks', data.calendarBlocks);
        mergeDict(setServiceHoursMap, 'agrishield_provider_service_hours', data.serviceHoursMap);
      } catch (err) {
        console.debug('Provider operations hydration fallback to local storage:', err?.message);
      }
    };
    hydrateOperations();
    return () => { isMounted = false; };
  }, [user?.id, user?._id]);

  // ── Dedicated Equipment Provider AI Copilot State ──
  const [copilotMessages, setCopilotMessages] = useState(() => {
    try {
      const saved = localStorage.getItem('agrishield_provider_ai_chat');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) { }
    return [
      {
        id: 1,
        role: 'assistant',
        content: t('provider_hub.copilot_greeting', 'Hello! I am your AgriShield Machinery & Fleet AI Copilot. Ask me about tractor maintenance schedules, spray drone battery cycles, per-acre diesel consumption formulas, fair rental pricing, and government machinery subsidies.')
      }
    ];
  });

  const [copilotInput, setCopilotInput] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);

  useEffect(() => {
    localStorage.setItem('agrishield_provider_ai_chat', JSON.stringify(copilotMessages));
  }, [copilotMessages]);

  const COPILOT_PRESETS = [
    { label: t('provider_hub.copilot_preset_diesel', '⛽ 45HP Tractor diesel/acre'), query: "What is the typical diesel consumption per acre for a 45HP tractor with Rotavator vs Cultivator?" },
    { label: t('provider_hub.copilot_preset_drone', '🔋 Drone LiPo battery care'), query: "What are the safe charging, discharging, and storage voltages for 16L agricultural spray drone LiPo batteries?" },
    { label: t('provider_hub.copilot_preset_pricing', '💰 Fair acre rental pricing'), query: "How should I calculate my per-acre rental rate considering current diesel prices, operator daily wage, and implement wear-and-tear?" },
    { label: t('provider_hub.copilot_preset_service', '⚙️ Tractor service intervals'), query: "When should I change engine oil, fuel filters, and hydraulic oil in a commercial farm tractor?" },
    { label: t('provider_hub.copilot_preset_subsidy', '🏛️ SMAM machinery subsidy'), query: "What are the eligibility rules and documents required for Sub-Mission on Agricultural Mechanization (SMAM) Custom Hiring Center 40% subsidy?" }
  ];

  const handleSendCopilot = async (overrideText) => {
    const text = (overrideText || copilotInput).trim();
    if (!text || copilotLoading) return;

    const userMsg = { id: Date.now(), role: 'user', content: text };
    const updatedHistory = [...copilotMessages, userMsg];
    setCopilotMessages(updatedHistory);
    setCopilotInput('');
    setCopilotLoading(true);

    try {
      const historyPayload = updatedHistory
        .slice(-10)
        .map(m => ({ role: m.role, content: m.content }));

      const res = await API.post('/api/ai/chat', {
        message: text,
        history: historyPayload,
        user_id: user?.id || 'provider_user',
        role: 'equipment_provider',
        language: i18n.language || 'en',
        context: {
          user_role: 'equipment_provider',
          provider_fleet_count: cleanFleetList.length,
          language: i18n.language || 'en'
        }
      });

      const replyContent = res.data?.reply || res.data?.response || res.data?.answer || "I have analyzed your machinery query.";
      const assistantMsg = { id: Date.now() + 1, role: 'assistant', content: replyContent };
      setCopilotMessages(prev => [...prev, assistantMsg]);
    } catch (err) {
      console.error("Copilot error:", err);
      const errMsg = t('provider_hub.copilot_error', 'Could not connect to Machinery AI service. Please check connection and try again.');;
      setCopilotMessages(prev => [...prev, { id: Date.now() + 1, role: 'assistant', content: errMsg }]);
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleClearCopilotChat = () => {
    const defaultMsg = [
      {
        id: Date.now(),
        role: 'assistant',
        content: t('provider_hub.copilot_cleared', 'Chat history cleared. Ask me any question about your fleet machinery, fuel consumption, or maintenance.')
      }
    ];
    setCopilotMessages(defaultMsg);
    localStorage.setItem('agrishield_provider_ai_chat', JSON.stringify(defaultMsg));
    toast.success('Chat Cleared', 'Copilot conversation reset successfully.');
  };

  // Availability Status (Server-backed H-3)
  const [isOnline, setIsOnline] = useState(() => {
    const saved = localStorage.getItem('agrishield_provider_online_status');
    return saved !== null ? saved === 'true' : false; // Default false, never true
  });
  const [isStatusUpdating, setIsStatusUpdating] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchServerStatus = async () => {
      try {
        const res = await API.get('/api/v1/equipment/provider/status');
        if (isMounted && res?.data && res.data.is_online !== undefined) {
          const serverVal = Boolean(res.data.is_online);
          setIsOnline(serverVal);
          try {
            localStorage.setItem('agrishield_provider_online_status', String(serverVal));
          } catch (_) { }
        }
      } catch (err) {
        console.warn('Could not sync provider status from server:', err);
      }
    };
    fetchServerStatus();
    return () => { isMounted = false; };
  }, []);

  const toggleOnlineStatus = async () => {
    if (isStatusUpdating) return;
    const nextVal = !isOnline;
    const applyStatusLocally = (val) => {
      setIsOnline(val);
      try {
        localStorage.setItem('agrishield_provider_online_status', String(val));
        window.dispatchEvent(new CustomEvent('agrishield_provider_status_changed', { detail: { isOnline: val } }));
        window.dispatchEvent(new Event('agrishield_equipment_updated'));
      } catch (e) { }
    };

    const statusPayload = { is_online: nextVal };
    const statusHeaders = { 'Idempotency-Key': `idemp_prov_status_${nextVal}_${Date.now()}` };

    if (isOfflineOrNetworkFailure()) {
      applyStatusLocally(nextVal);
      await queueMutation({
        type: 'PROVIDER_STATUS',
        endpoint: '/api/v1/equipment/provider/status',
        method: 'PATCH',
        payload: statusPayload,
        headers: statusHeaders
      }).catch(() => {});
      toast.info(
        t('outbox.queued_title', 'Saved Offline'),
        t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
      );
      return;
    }

    setIsStatusUpdating(true);
    try {
      const res = await API.patch('/api/v1/equipment/provider/status', statusPayload, { headers: statusHeaders });
      const confirmedVal = res?.data && res.data.is_online !== undefined ? Boolean(res.data.is_online) : nextVal;
      applyStatusLocally(confirmedVal);

      toast.success(
        confirmedVal ? t('provider_hub.hub_online_title', 'Provider Hub: Online Today') : t('provider_hub.hub_offline_title', 'Provider Hub: Offline Today'),
        confirmedVal
          ? t('provider_hub.hub_online_desc', 'Farmers can now see you Online and send rental booking requests.')
          : t('provider_hub.hub_offline_desc', 'Incoming new rental orders paused. Farmers will see you as Offline Today.')
      );
    } catch (err) {
      if (isOfflineOrNetworkFailure(err)) {
        applyStatusLocally(nextVal);
        await queueMutation({
          type: 'PROVIDER_STATUS',
          endpoint: '/api/v1/equipment/provider/status',
          method: 'PATCH',
          payload: statusPayload,
          headers: statusHeaders
        }).catch(() => {});
        toast.info(
          t('outbox.queued_title', 'Saved Offline'),
          t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
        );
      } else {
        console.error('Failed to update provider status on server:', err);
        toast.error(
          t('provider_hub.status_update_failed', 'Status Update Failed'),
          t('provider_hub.server_connect_error', 'Could not reach server to update status. Please try again.')
        );
      }
    } finally {
      setIsStatusUpdating(false);
    }
  };

  // ── Fleet Inventory State (Provider-Scoped, Zero Duplicates & Blacklist Protection) ──
  // FIX 1 & FIX 3: Never default to demo/starter machinery. Isolated by provider ID.
  const loadScopedFleet = useCallback(() => {
    try {
      const uid = String(user?.id || user?._id || '');
      const uPhone = String(user?.phone || user?.mobile || '');
      const cleanUPhone = uPhone.replace(/\D/g, '');
      const deletedEquipIds = getDeletedEquipmentIds();
      const storageKey = getProviderFleetStorageKey(uid);

      if (uid) {
        const scopedSaved = localStorage.getItem(storageKey);
        if (scopedSaved !== null) {
          const parsed = JSON.parse(scopedSaved);
          if (Array.isArray(parsed)) {
            const filtered = parsed.filter(m => {
              if (!m) return false;
              const mPid = String(m.providerId || m.owner_id || m.userId || '');
              const mPhone = String(m.phone || m.contactPhone || '').replace(/\D/g, '');
              return (mPid && mPid === uid) || (cleanUPhone && mPhone && cleanUPhone === mPhone);
            });
            return deduplicateEquipment(filtered, deletedEquipIds);
          }
        }
      }

      // FIX 8: Legacy migration fallback with strict ownership verification
      const legacySaved = localStorage.getItem('agrishield_provider_fleet_inventory');
      if (legacySaved !== null && uid) {
        const parsed = JSON.parse(legacySaved);
        if (Array.isArray(parsed)) {
          const verifiedOwned = parsed.filter(m => {
            if (!m) return false;
            const mPid = String(m.providerId || m.owner_id || m.userId || '');
            const mPhone = String(m.phone || m.contactPhone || '').replace(/\D/g, '');
            return (mPid && mPid === uid) || (cleanUPhone && mPhone && cleanUPhone === mPhone);
          });
          if (verifiedOwned.length > 0) {
            const cleanLegacy = deduplicateEquipment(verifiedOwned, deletedEquipIds);
            try {
              localStorage.setItem(storageKey, JSON.stringify(cleanLegacy));
            } catch (_) { }
            return cleanLegacy;
          }
        }
      }

      // Empty fleet by default — never populate demo machinery for private provider
      return [];
    } catch (e) {
      return [];
    }
  }, [user?.id, user?._id, user?.phone, user?.mobile, getDeletedEquipmentIds]);

  const [fleetList, setFleetList] = useState(loadScopedFleet);
  const [isFleetLoading, setIsFleetLoading] = useState(true);
  const [fleetError, setFleetError] = useState(null);
  const isFleetFetchingRef = React.useRef(false);

  // Sync state if user identity finishes loading after initial render
  useEffect(() => {
    const uid = user?.id || user?._id;
    if (uid) {
      const loaded = loadScopedFleet();
      if (loaded.length > 0) {
        setFleetList(prev => (prev.length === 0 ? loaded : prev));
      }
    }
  }, [user?.id, user?._id, loadScopedFleet]);

  useEffect(() => {
    const cleanFleet = deduplicateEquipment(fleetList, getDeletedEquipmentIds());
    const uid = user?.id || user?._id;
    const storageKey = getProviderFleetStorageKey(uid);
    localStorage.setItem(storageKey, JSON.stringify(cleanFleet));
    if (uid) {
      localStorage.setItem('agrishield_provider_fleet_inventory', JSON.stringify(cleanFleet));
    }
    try {
      localStorage.setItem('agrishield_custom_equipment_listings', JSON.stringify(cleanFleet));
      localStorage.setItem('agrishield_farmer_catalog_cache', JSON.stringify(cleanFleet));
      localStorage.setItem('agrishield_equipment_catalog_synced', 'true');
      window.dispatchEvent(new Event('agrishield_equipment_updated'));
    } catch (e) { }
  }, [fleetList, user?.id, user?._id, getDeletedEquipmentIds]);

  // Sync remote fleet items from authenticated provider endpoint
  // FIX 4 & FIX 5: Uses dedicated GET /api/v1/equipment/fleet. Never calls public /catalog.
  // M-2: Robust loading state, error banners, retry, and cached data preservation
  const fetchRemoteFleet = useCallback(async (isManualRetry = false) => {
    if (isFleetFetchingRef.current) return;
    const uid = user?.id || user?._id;
    if (!uid) {
      setIsFleetLoading(false);
      return;
    }

    isFleetFetchingRef.current = true;
    if (isManualRetry) {
      setFleetError(null);
      setIsFleetLoading(true);
    }

    try {
      const res = await API.get('/api/v1/equipment/fleet');
      let fleetItems = null;
      if (res?.data && (Array.isArray(res.data.fleet) || Array.isArray(res.data.equipment))) {
        fleetItems = Array.isArray(res.data.fleet) ? res.data.fleet : res.data.equipment;
      }

      if (Array.isArray(fleetItems)) {
        const deletedEquipIds = getDeletedEquipmentIds();
        const pendingMachineIds = pendingUndoMachineIdsRef.current;
        const filteredRemoteFleet = fleetItems.filter(m => m && !pendingMachineIds.has(String(m.id || '')));
        const cleanCatalog = deduplicateEquipment(filteredRemoteFleet, deletedEquipIds);
        setFleetList(cleanCatalog);
        setFleetError(null);
        try {
          const storageKey = getProviderFleetStorageKey(uid);
          localStorage.setItem(storageKey, JSON.stringify(cleanCatalog));
          localStorage.setItem('agrishield_provider_fleet_inventory', JSON.stringify(cleanCatalog));
          localStorage.setItem('agrishield_custom_equipment_listings', JSON.stringify(cleanCatalog));
          localStorage.setItem('agrishield_equipment_catalog_synced', 'true');
        } catch (_) { }
      }
    } catch (err) {
      console.warn('Fleet fetch warning:', err);
      // M-2: User-visible error, do not expose raw stack traces
      setFleetError(t('provider_hub.fleet_load_error', 'Could not load machinery fleet. Please check your connection and retry.'));
    } finally {
      setIsFleetLoading(false);
      isFleetFetchingRef.current = false;
    }
  }, [user?.id, user?._id, getDeletedEquipmentIds, t]);

  useEffect(() => {
    fetchRemoteFleet();
    const fleetInterval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchRemoteFleet(false);
    }, 30000);
    const handleFleetVisibility = () => {
      if (document.visibilityState === 'visible') fetchRemoteFleet(false);
    };
    window.addEventListener('agrishield_equipment_updated', fetchRemoteFleet);
    window.addEventListener('focus', fetchRemoteFleet);
    document.addEventListener('visibilitychange', handleFleetVisibility);

    return () => {
      clearInterval(fleetInterval);
      window.removeEventListener('agrishield_equipment_updated', fetchRemoteFleet);
      window.removeEventListener('focus', fetchRemoteFleet);
      document.removeEventListener('visibilitychange', handleFleetVisibility);
    };
  }, [fetchRemoteFleet]);

  // Persistent blacklist for deleted booking vouchers so they never resurrect across devices
  const getDeletedBookingIds = useCallback(() => {
    try {
      const raw = localStorage.getItem('agrishield_deleted_booking_ids');
      return new Set(raw ? JSON.parse(raw) : []);
    } catch (e) {
      return new Set();
    }
  }, []);

  const saveDeletedBookingId = useCallback((bookingId) => {
    try {
      const raw = localStorage.getItem('agrishield_deleted_booking_ids');
      const list = raw ? JSON.parse(raw) : [];
      if (!list.includes(String(bookingId))) {
        list.push(String(bookingId));
        localStorage.setItem('agrishield_deleted_booking_ids', JSON.stringify(list));
      }
    } catch (e) { }
  }, []);

  // ── Incoming Farmer Bookings State (Multi-Device Sync with Strict Zero Duplicates) ──
  const [bookingsList, setBookingsList] = useState(() => {
    try {
      const deletedIds = getDeletedBookingIds();
      const saved = localStorage.getItem('agrishield_equipment_bookings');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const clean = deduplicateBookings(parsed, deletedIds);
          if (clean.length !== parsed.length) {
            localStorage.setItem('agrishield_equipment_bookings', JSON.stringify(clean));
          }
          return clean;
        }
      }
    } catch (e) { }
    return [];
  });
  const [isBookingsLoading, setIsBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState(null);
  const [updatingBookingId, setUpdatingBookingId] = useState(null);
  const isBookingsFetchingRef = React.useRef(false);

  // Delete Booking Confirmation State
  const [deleteModalBooking, setDeleteModalBooking] = useState(null);
  const [isDeletingBooking, setIsDeletingBooking] = useState(false);

  // Cancellation Reason Modal State (C-2)
  const [cancelModalBooking, setCancelModalBooking] = useState(null);
  const [cancelReasonCategory, setCancelReasonCategory] = useState('equipment_breakdown');
  const [cancelReasonText, setCancelReasonText] = useState('');
  const [isCancellingBooking, setIsCancellingBooking] = useState(false);

  const persistBookingsStorage = useCallback((updatedBookings) => {
    try {
      localStorage.setItem('agrishield_equipment_bookings', JSON.stringify(updatedBookings));
    } catch (e) { }
  }, []);

  const persistFleetStorage = useCallback((updatedFleet, dispatchEvent = false) => {
    try {
      const uid = user?.id || user?._id;
      const serialized = JSON.stringify(updatedFleet);
      localStorage.setItem(getProviderFleetStorageKey(uid), serialized);
      localStorage.setItem('agrishield_provider_fleet_inventory', serialized);
      localStorage.setItem('agrishield_custom_equipment_listings', serialized);
      localStorage.setItem('agrishield_farmer_catalog_cache', serialized);
      localStorage.setItem('agrishield_equipment_catalog_synced', 'true');
      if (dispatchEvent) {
        window.dispatchEvent(new Event('agrishield_equipment_updated'));
      }
    } catch (e) { }
  }, [user?.id, user?._id]);

  const restoreDeletedBookingSnapshot = useCallback((targetId, deletedIndex, deletedSnapshot) => {
    setBookingsList(prev => {
      if (prev.some(b => b && (b.id === targetId || b.bookingId === targetId))) return prev;
      const restored = [...prev];
      const insertAt = deletedIndex >= 0 && deletedIndex <= restored.length ? deletedIndex : 0;
      restored.splice(insertAt, 0, deletedSnapshot);
      persistBookingsStorage(restored);
      return restored;
    });
    window.dispatchEvent(new Event('agrishield_bookings_updated'));
  }, [persistBookingsStorage]);

  const confirmDeleteBooking = () => {
    if (!deleteModalBooking) return;
    const targetId = deleteModalBooking.id || deleteModalBooking.bookingId;
    if (!targetId) return;

    const bStatus = String(deleteModalBooking.status || '').toLowerCase();
    // Defensive guard: active or completed bookings cannot be deleted (H-4)
    if (['confirmed', 'completed'].includes(bStatus)) {
      toast.error(
        t('provider_hub.cannot_delete_active_order', 'Cannot Delete Active/Completed Order'),
        t('provider_hub.cannot_delete_active_desc', 'Active or completed bookings cannot be deleted. Please cancel instead.')
      );
      setDeleteModalBooking(null);
      return;
    }

    const targetIdStr = String(targetId);
    const deletedIndex = bookingsList.findIndex(b => b && (b.id === targetId || b.bookingId === targetId));
    const deletedSnapshot = deletedIndex >= 0 ? bookingsList[deletedIndex] : deleteModalBooking;

    executeWithUndo({
      title: t('provider_hub.undo_order_deleted_title', 'Booking Order Deleted'),
      message: t(
        'provider_hub.undo_order_deleted_desc',
        'Booking #{{id}} removed. Tap Undo within 5 seconds to restore it.',
        { id: targetIdStr }
      ),
      onOptimistic: () => {
        pendingUndoBookingIdsRef.current.add(targetIdStr);
        setBookingsList(prev => {
          const updated = prev.filter(b => b && b.id !== targetId && b.bookingId !== targetId);
          persistBookingsStorage(updated);
          return updated;
        });
        setDeleteModalBooking(null);
      },
      onUndo: () => {
        pendingUndoBookingIdsRef.current.delete(targetIdStr);
        restoreDeletedBookingSnapshot(targetId, deletedIndex, deletedSnapshot);
      },
      onCommit: async () => {
        const idempotencyKey = `idemp_del_${targetId}_${Date.now()}`;
        const delEndpoint = `/api/v1/equipment/bookings/${targetId}`;
        const commitLocalDelete = () => {
          saveDeletedBookingId(targetId);
          recordCrossDeviceDeletion('booking', targetId, 'Provider deleted booking');
          window.dispatchEvent(new Event('agrishield_bookings_updated'));
        };

        if (isOfflineOrNetworkFailure()) {
          await queueMutation({
            type: 'BOOKING_DELETE',
            endpoint: delEndpoint,
            method: 'DELETE',
            headers: { 'Idempotency-Key': idempotencyKey }
          }).catch(() => {});
          commitLocalDelete();
          pendingUndoBookingIdsRef.current.delete(targetIdStr);
          toast.info(
            t('outbox.queued_title', 'Saved Offline'),
            t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
          );
          return;
        }

        setIsDeletingBooking(true);
        try {
          await API.delete(delEndpoint, {
            headers: { 'Idempotency-Key': idempotencyKey }
          });
          commitLocalDelete();
        } catch (err) {
          if (isOfflineOrNetworkFailure(err)) {
            await queueMutation({
              type: 'BOOKING_DELETE',
              endpoint: delEndpoint,
              method: 'DELETE',
              headers: { 'Idempotency-Key': idempotencyKey }
            }).catch(() => {});
            commitLocalDelete();
            toast.info(
              t('outbox.queued_title', 'Saved Offline'),
              t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
            );
          } else {
            restoreDeletedBookingSnapshot(targetId, deletedIndex, deletedSnapshot);
            const detail = err?.response?.data?.detail;
            toast.error(
              t('provider_hub.deletion_failed', 'Deletion Failed'),
              detail || (err?.response?.status === 400 ? t('provider_hub.cannot_delete_active_desc', 'Active or completed bookings cannot be deleted.') : 'Could not delete booking from server.')
            );
          }
        } finally {
          pendingUndoBookingIdsRef.current.delete(targetIdStr);
          setIsDeletingBooking(false);
        }
      }
    });
  };

  const handleCancelBookingWithUndo = (targetBooking, reason = '') => {
    if (!targetBooking) return;
    const bookingId = targetBooking.id || targetBooking.bookingId;
    if (!bookingId) return;

    const currStatus = String(targetBooking.status || 'pending').toLowerCase();
    if (['rejected', 'cancelled', 'completed'].includes(currStatus)) {
      toast.error(
        t('provider_hub.terminal_order', 'Terminal Order'),
        t('provider_hub.cannot_modify_terminal', 'Cannot modify status of a {{status}} booking.', { status: currStatus })
      );
      setCancelModalBooking(null);
      return;
    }

    const bIdStr = String(bookingId);
    const originalBooking = bookingsList.find(b => b && (b.id === bookingId || b.bookingId === bookingId)) || targetBooking;
    const originalFleet = [...fleetList];
    const targetEquipId = originalBooking.equipmentId || originalBooking.machineId;
    const targetEquipTitle = originalBooking.equipmentTitle || originalBooking.title;
    const bookingDate = originalBooking.bookingDate || originalBooking.date || 'Scheduled Slot';
    const cleanReason = reason && reason.trim() ? reason.trim() : '';

    executeWithUndo({
      title: t('provider_hub.undo_booking_cancelled_title', 'Booking Cancelled'),
      message: t(
        'provider_hub.undo_booking_cancelled_desc',
        'Booking #{{id}} cancelled. Tap Undo within 5 seconds to keep it active.',
        { id: bIdStr }
      ),
      onOptimistic: () => {
        pendingUndoBookingIdsRef.current.add(bIdStr);
        const updatedAt = new Date().toISOString();
        setBookingsList(prev => {
          const updated = prev.map(b => {
            const bKey = b && (b.id || b.bookingId);
            if (bKey === bookingId) {
              return { ...b, status: 'cancelled', cancelReason: cleanReason || b.cancelReason, updatedAt };
            }
            return b;
          });
          persistBookingsStorage(updated);
          return updated;
        });
        setFleetList(prev => {
          const synced = prev.map(m => {
            if ((targetEquipId && m.id === targetEquipId) || (targetEquipTitle && m.title === targetEquipTitle)) {
              return { ...m, available: true };
            }
            return m;
          });
          persistFleetStorage(synced, true);
          return synced;
        });
        setCancelModalBooking(null);
      },
      onUndo: () => {
        pendingUndoBookingIdsRef.current.delete(bIdStr);
        setBookingsList(prev => {
          const restored = prev.map(b => ((b && (b.id === bookingId || b.bookingId === bookingId)) ? originalBooking : b));
          persistBookingsStorage(restored);
          return restored;
        });
        setFleetList(originalFleet);
        persistFleetStorage(originalFleet, true);
        window.dispatchEvent(new Event('agrishield_bookings_updated'));
      },
      onCommit: async () => {
        const payload = {
          status: 'cancelled',
          updatedAt: new Date().toISOString(),
        };
        if (cleanReason) {
          payload.reason = cleanReason;
          payload.cancelReason = cleanReason;
        }
        const idempotencyKey = `idemp_status_${bookingId}_cancelled_${Date.now()}`;
        const statusEndpoint = `/api/v1/equipment/bookings/${bookingId}/status`;

        const finalizeCancelEffects = () => {
          const equipTitle = targetEquipTitle || 'Machinery';
          const notifObj = {
            notification_id: `notif-stat-${bookingId}-${Date.now()}`,
            id: `notif-stat-${bookingId}`,
            type: 'booking_status',
            category: 'booking',
            priority: 'HIGH',
            role: 'farmer',
            target_role: 'farmer',
            title: `⚠️ ${t('provider_hub.notif_cancelled_title', 'Machinery Booking Cancelled')} (#${bookingId})`,
            title_te: `⚠️ ${t('provider_hub.notif_cancelled_title', 'Machinery Booking Cancelled')} (#${bookingId})`,
            message: `${t('provider_hub.notif_cancelled_msg', 'The equipment provider has cancelled booking.')} (${equipTitle}) ${cleanReason ? '- ' + cleanReason : ''}`,
            message_te: `${t('provider_hub.notif_cancelled_msg', 'The equipment provider has cancelled booking.')} (${equipTitle}) ${cleanReason ? '- ' + cleanReason : ''}`,
            booking_id: bookingId,
            bookingId: bookingId,
            read: false,
            created_at: new Date().toISOString(),
            timestamp: new Date().toISOString(),
            bookingDate
          };
          try {
            const userNotifs = getUserNotificationCache(user);
            setUserNotificationCache(user, [notifObj, ...userNotifs.filter(n => n.id !== notifObj.id)]);
          } catch (e) { }
          window.dispatchEvent(new CustomEvent('agrishield_new_notification', { detail: notifObj }));
          window.dispatchEvent(new Event('agrishield_bookings_updated'));
        };

        if (isOfflineOrNetworkFailure()) {
          await queueMutation({
            type: 'BOOKING_STATUS',
            endpoint: statusEndpoint,
            method: 'PATCH',
            payload,
            headers: { 'Idempotency-Key': idempotencyKey }
          }).catch(() => {});
          finalizeCancelEffects();
          pendingUndoBookingIdsRef.current.delete(bIdStr);
          toast.info(
            t('outbox.queued_title', 'Saved Offline'),
            t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
          );
          return;
        }

        setUpdatingBookingId(bookingId);
        try {
          await API.patch(statusEndpoint, payload, {
            headers: { 'Idempotency-Key': idempotencyKey }
          });
          finalizeCancelEffects();
        } catch (err) {
          if (isOfflineOrNetworkFailure(err)) {
            await queueMutation({
              type: 'BOOKING_STATUS',
              endpoint: statusEndpoint,
              method: 'PATCH',
              payload,
              headers: { 'Idempotency-Key': idempotencyKey }
            }).catch(() => {});
            finalizeCancelEffects();
            toast.info(
              t('outbox.queued_title', 'Saved Offline'),
              t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
            );
          } else {
            setBookingsList(prev => {
              const restored = prev.map(b => ((b && (b.id === bookingId || b.bookingId === bookingId)) ? originalBooking : b));
              persistBookingsStorage(restored);
              return restored;
            });
            setFleetList(originalFleet);
            persistFleetStorage(originalFleet, true);
            toast.error(t('provider_hub.update_failed', 'Update Failed'), err?.response?.data?.detail || err.message);
          }
        } finally {
          pendingUndoBookingIdsRef.current.delete(bIdStr);
          setUpdatingBookingId(null);
        }
      }
    });
  };

  // In-App Direct Chat Active Conversation for Provider
  const [activeChatBooking, setActiveChatBooking] = useState(null);

  const openChatForProviderBooking = (booking) => {
    const rawKey = String(booking.id || booking.bookingId || 'BK-1').trim();
    const cleanId = rawKey.replace(/^notif-(?:stat-)?/, '').replace(/^notif-order-/, '').replace(/^BK-/, '');
    const bKey = `BK-${cleanId}`;
    const farmerPhone = booking.farmerPhone || booking.contactPhone || booking.phone || '';
    const farmerName = booking.farmerName || t('common.farmer', 'Farmer');
    const equipmentTitle = booking.equipmentTitle || booking.title || 'Farm Machinery Rental';
    const village = booking.village || booking.location?.village || booking.location?.mandal || t('common.field_location', 'Field Location');
    const totalCost = getBookingCost(booking);

    const chatMessageObj = {
      id: bKey,
      notification_id: bKey,
      category: 'booking',
      type: 'booking',
      bookingId: bKey,
      booking_id: bKey,
      equipmentTitle: equipmentTitle,
      title: equipmentTitle,
      providerName: user?.name || user?.full_name || t('provider_hub.verified_provider', 'Verified Provider'),
      providerPhone: user?.phone || user?.mobile || '',
      provider_phone: user?.phone || user?.mobile || '',
      farmerName: farmerName,
      farmerPhone: farmerPhone,
      phone: farmerPhone,
      village: village,
      acres: booking.acres || booking.acreage || '2',
      totalCost: totalCost,
      status: booking.status || 'pending',
      bookingDate: booking.bookingDate || booking.date || 'Today',
      timeSlot: booking.timeSlot || booking.slot || 'Full Day',
      operation: booking.operation,
      fieldStatus: booking.fieldStatus || booking.crop,
      message: t('provider_hub.direct_chat_message', 'Direct in-app messaging for booking #{{id}}.', { id: bKey })
    };
    setActiveChatBooking(chatMessageObj);
  };

  // FIX 2, FIX 3, FIX 4, FIX 5: Loading state, error handling, manual retry, and cached data preservation
  const fetchProviderBookings = useCallback(async (isManualRetry = false) => {
    if (isBookingsFetchingRef.current) return;
    isBookingsFetchingRef.current = true;
    if (isManualRetry) {
      setBookingsError(null);
      setIsBookingsLoading(true);
    }

    try {
      const deletedIds = getDeletedBookingIds();
      let local = [];
      try {
        const saved = localStorage.getItem('agrishield_equipment_bookings');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            local = parsed.filter(b => {
              if (!b) return false;
              const key = String(b.id || b.bookingId || '');
              return !key.startsWith('BK-TEST-') && !deletedIds.has(key);
            });
          }
        }
      } catch (e) { }

      // Fetch from backend API to pick up bookings made on PC / other phones (up to 2500 for high-volume stress testing)
      try {
        let res = await API.get('/api/v1/equipment/bookings?limit=2500');
        if (!res.data || typeof res.data !== 'object' || !Array.isArray(res.data.bookings)) {
          try { res = await API.get('/api/equipment/bookings?limit=2500'); } catch (_) { }
        }

        if (res.data?.bookings && Array.isArray(res.data.bookings)) {
          const pendingBookingIds = pendingUndoBookingIdsRef.current;
          const remote = res.data.bookings.filter(b => {
            if (!b) return false;
            const key = String(b.id || b.bookingId || '');
            return !key.startsWith('BK-TEST-') && !deletedIds.has(key) && !pendingBookingIds.has(key);
          });

          // Merge remote bookings with local bookings.
          // NEVER purge local bookings after 45 seconds unless explicitly blacklisted in deletedIds!
          const localPreserved = local.filter(l => {
            const k = String(l?.id || l?.bookingId || l?._id || '');
            return k && !deletedIds.has(k) && !k.startsWith('BK-TEST-');
          });

          const merged = deduplicateBookings([...localPreserved, ...remote], deletedIds);
          setBookingsList(merged);
          setBookingsError(null);
          try {
            localStorage.setItem('agrishield_equipment_bookings', JSON.stringify(merged));
          } catch (e) { }
          return;
        }
      } catch (err) {
        console.warn('Booking fetch warning:', err);
        setBookingsError(t('provider_hub.orders_load_error', 'Could not load booking orders. Please check your connection and retry.'));
      }

      if (local.length > 0) {
        const clean = deduplicateBookings(local, deletedIds);
        setBookingsList(clean);
      }
    } catch (e) {
      console.warn('General booking processing notice:', e);
    } finally {
      setIsBookingsLoading(false);
      isBookingsFetchingRef.current = false;
    }
  }, [getDeletedBookingIds, t]);

  // Multi-portal real-time synchronization (Storage, CustomEvent, BroadcastChannel & Polling)
  useEffect(() => {
    fetchProviderBookings();

    const handleImmediateSync = () => {
      try {
        const deletedIds = getDeletedBookingIds();
        const saved = localStorage.getItem('agrishield_equipment_bookings');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const clean = deduplicateBookings(parsed, deletedIds);
            setBookingsList(clean);
          }
        }
      } catch (_) {}
      fetchProviderBookings(false);
    };

    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchProviderBookings(false);
    }, 20000); // 20s multi-device sync

    const handleRevalidateBookings = () => {
      if (document.visibilityState === 'visible') handleImmediateSync();
    };

    let bc;
    try {
      bc = new BroadcastChannel('agrishield_equipment_sync');
      bc.onmessage = () => handleImmediateSync();
    } catch (_) {}

    window.addEventListener('agrishield_bookings_updated', handleImmediateSync);
    window.addEventListener('storage', handleImmediateSync);
    window.addEventListener('focus', handleImmediateSync);
    document.addEventListener('visibilitychange', handleRevalidateBookings);

    return () => {
      clearInterval(interval);
      try { if (bc) bc.close(); } catch (_) {}
      window.removeEventListener('agrishield_bookings_updated', handleImmediateSync);
      window.removeEventListener('storage', handleImmediateSync);
      window.removeEventListener('focus', handleImmediateSync);
      document.removeEventListener('visibilitychange', handleRevalidateBookings);
    };
  }, [fetchProviderBookings, getDeletedBookingIds]);

  // Add Equipment Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('tractor');
  const [newHp, setNewHp] = useState('45 HP');
  const [newAcreRate, setNewAcreRate] = useState(1200);
  const [newHourlyRate, setNewHourlyRate] = useState(800);
  const [newAvailableFrom, setNewAvailableFrom] = useState('06:00 AM');
  const [newAvailableTo, setNewAvailableTo] = useState('06:00 PM');
  const [selectedImplements, setSelectedImplements] = useState(['Rotavator', 'Cultivator']);
  const [customImplementInput, setCustomImplementInput] = useState('');
  const [newImagePreview, setNewImagePreview] = useState('');
  const [newImageLoading, setNewImageLoading] = useState(false);
  const [newInitialHours, setNewInitialHours] = useState('120');

  const handleMachineImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setNewImageLoading(true);
      const compressed = await compressImageForUpload(file, { maxDimension: 1280, quality: 0.85 });
      const reader = new FileReader();
      reader.onload = () => {
        setNewImagePreview(reader.result);
        setNewImageLoading(false);
      };
      reader.onerror = () => {
        setNewImageLoading(false);
      };
      reader.readAsDataURL(compressed.file || file);
    } catch (err) {
      console.warn('Image compression fallback:', err);
      setNewImageLoading(false);
    }
  };

  const IMPLEMENT_OPTIONS = [
    'Rotavator',
    'Cultivator',
    'Disc Plough',
    'Seed Drill / Sowing',
    'Paddy Harvester Cutter',
    'Trailer / Trolley',
    'Laser Land Leveler',
    'Sprayer Tank & Boom',
    'Subsoiler / Ridger',
    'Drip / Hose Reel'
  ];

  const toggleImplement = (imp) => {
    setSelectedImplements(prev =>
      prev.includes(imp) ? prev.filter(item => item !== imp) : [...prev, imp]
    );
  };

  const handleAddCustomImplement = (e) => {
    e.preventDefault();
    const trimmed = customImplementInput.trim();
    if (trimmed && !selectedImplements.includes(trimmed)) {
      setSelectedImplements(prev => [...prev, trimmed]);
      setCustomImplementInput('');
    }
  };

  const handleAddEquipment = (e) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      toast.warning('Validation', 'Equipment name/title is required.');
      return;
    }

    const machineId = `FL-${Date.now().toString().slice(-4)}`;
    const effectiveProviderId = String(user?.id || user?._id || user?.uid || user?.phone || 'provider-default');
    const catCfg = MACHINERY_CATEGORY_CONFIG[newCategory] || MACHINERY_CATEGORY_CONFIG.tractor;
    const pRate = Number(newAcreRate) || catCfg.units[0]?.defaultRate || 1200;
    const sRate = Number(newHourlyRate) || Math.round(pRate * 0.8) || 800;
    const isPerTankMachine = newCategory === 'drone' || newCategory === 'sprayer';
    const isPumpMachine = newCategory === 'irrigation';
    const newMachine = {
      id: machineId,
      providerId: effectiveProviderId,
      provider_id: effectiveProviderId,
      owner_id: effectiveProviderId,
      userId: effectiveProviderId,
      title: newTitle.trim(),
      teluguTitle: newTitle.trim(),
      category: newCategory,
      primaryUnit: catCfg.defaultUnit,
      horsepower: newHp,
      ratePerTank: isPerTankMachine ? pRate : undefined,
      ratePerAcre: isPerTankMachine ? sRate : isPumpMachine ? undefined : pRate,
      hourlyRate: isPumpMachine ? pRate : sRate,
      ratePerHour: isPumpMachine ? pRate : sRate,
      dailyRate: isPumpMachine ? sRate : pRate * 4,
      available: true,
      availableToday: true,
      imageUrl: newImagePreview || '',
      image: newImagePreview || '',
      availableTime: `${newAvailableFrom} - ${newAvailableTo}`,
      dailyAvailableTime: `${newAvailableFrom} - ${newAvailableTo}`,
      implements: selectedImplements.length > 0 ? selectedImplements : catCfg.implementsPreset.slice(0, 2),
      implementsIncluded: selectedImplements.length > 0 ? selectedImplements : catCfg.implementsPreset.slice(0, 2),
      village: userLocation.village || t('common.not_specified', 'Not Specified'),
      locationVillage: userLocation.village || t('common.not_specified', 'Not Specified'),
      district: userLocation.district || t('common.not_specified', 'Not Specified'),
      locationDistrict: userLocation.district || t('common.not_specified', 'Not Specified'),
      mandal: userLocation.mandal || t('common.not_specified', 'Not Specified'),
      state: userLocation.state || 'Andhra Pradesh',
      phone: user?.phone || user?.mobile || '',
      contactPhone: user?.phone || user?.mobile || '',
      providerName: user?.name || user?.username || 'Agro Equipment Provider',
      ownerName: user?.name || user?.username || 'Agro Equipment Provider',
      operatorIncluded: true,
      fuelIncluded: !isPerTankMachine,
      rating: 5.0,
      bookingsCount: 0,
      specs: `Available for booking from ${newAvailableFrom} to ${newAvailableTo}. Implements: ${selectedImplements.join(', ')}.`,
      createdAt: new Date().toISOString()
    };

    setFleetList(prev => deduplicateEquipment([newMachine, ...prev]));

    // Record initial machinery running engine hours in service tracker
    const initHours = parseFloat(newInitialHours) || 0;
    setServiceHoursMap(prev => {
      const updated = {
        ...prev,
        [machineId]: {
          currentHours: initHours,
          lastServiceHours: 0,
          serviceInterval: 250,
          lastServicedDate: new Date().toISOString().split('T')[0]
        }
      };
      try {
        localStorage.setItem('agrishield_provider_service_hours', JSON.stringify(updated));
      } catch (err) { }
      return updated;
    });

    // Also mirror to global equipment listings so farmers can discover it immediately
    try {
      const globalCustom = JSON.parse(localStorage.getItem('agrishield_custom_equipment_listings') || '[]');
      const cleanCustom = deduplicateEquipment([newMachine, ...globalCustom]);
      localStorage.setItem('agrishield_custom_equipment_listings', JSON.stringify(cleanCustom));
    } catch (e) { }

    // Canonical Main Backend sync (with automatic offline outbox fallback)
    const addMachineHeaders = { 'Idempotency-Key': `idemp_equip_create_${newMachine.id || Date.now()}` };
    if (isOfflineOrNetworkFailure()) {
      queueMutation({
        type: 'EQUIPMENT_CREATE',
        endpoint: '/api/v1/equipment/catalog',
        method: 'POST',
        payload: newMachine,
        headers: addMachineHeaders
      }).catch(() => {});
      toast.info(
        t('outbox.queued_title', 'Saved Offline'),
        t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
      );
    } else {
      API.post('/api/v1/equipment/catalog', newMachine, { headers: addMachineHeaders }).catch((err) => {
        if (isOfflineOrNetworkFailure(err)) {
          queueMutation({
            type: 'EQUIPMENT_CREATE',
            endpoint: '/api/v1/equipment/catalog',
            method: 'POST',
            payload: newMachine,
            headers: addMachineHeaders
          }).catch(() => {});
          toast.info(
            t('outbox.queued_title', 'Saved Offline'),
            t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
          );
        } else {
          console.warn('Backend catalog sync warning:', err);
        }
      });
    }

    setIsAddModalOpen(false);
    setNewTitle('');
    setNewImagePreview('');
    setNewInitialHours('120');
    toast.success('Equipment Listed!', `${newMachine.title} has been added to your live rental catalog.`);
  };

  const handleToggleMachineAvailability = async (id) => {
    const priorFleet = [...fleetList];
    let nextAvailable = false;
    const updated = fleetList.map(m => {
      if (m.id === id) {
        nextAvailable = !m.available;
        return { ...m, available: nextAvailable };
      }
      return m;
    });
    setFleetList(updated);
    try {
      const uid = user?.id || user?._id;
      localStorage.setItem(getProviderFleetStorageKey(uid), JSON.stringify(updated));
      localStorage.setItem('agrishield_provider_fleet_inventory', JSON.stringify(updated));
      localStorage.setItem('agrishield_custom_equipment_listings', JSON.stringify(updated));
      window.dispatchEvent(new Event('agrishield_equipment_updated'));
    } catch (e) { }

    const availEndpoint = `/api/v1/equipment/fleet/${id}/availability`;
    const availPayload = { available: nextAvailable };
    const availHeaders = { 'Idempotency-Key': `idemp_avail_${id}_${nextAvailable}_${Date.now()}` };

    if (isOfflineOrNetworkFailure()) {
      await queueMutation({
        type: 'EQUIPMENT_AVAILABILITY',
        endpoint: availEndpoint,
        method: 'PATCH',
        payload: availPayload,
        headers: availHeaders
      }).catch(() => {});
      toast.info(
        t('outbox.queued_title', 'Saved Offline'),
        t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
      );
      return;
    }

    // Multi-device backend sync with authoritative confirmation
    try {
      await API.patch(availEndpoint, availPayload, { headers: availHeaders });
      toast.info(
        t('provider_hub.availability_updated', 'Availability Updated'),
        nextAvailable
          ? t('provider_hub.machinery_marked_available', 'Machinery marked as Available.')
          : t('provider_hub.machinery_marked_booked', 'Machinery marked as Booked (Farmers will see it as Booked).')
      );
    } catch (err) {
      if (isOfflineOrNetworkFailure(err)) {
        await queueMutation({
          type: 'EQUIPMENT_AVAILABILITY',
          endpoint: availEndpoint,
          method: 'PATCH',
          payload: availPayload,
          headers: availHeaders
        }).catch(() => {});
        toast.info(
          t('outbox.queued_title', 'Saved Offline'),
          t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
        );
        return;
      }
      console.warn('Backend availability sync failed:', err);
      // Roll back prior state on server validation/error failure
      setFleetList(priorFleet);
      persistFleetStorage(priorFleet, true);
      toast.error(
        t('provider_hub.update_failed', 'Update Failed'),
        t('provider_hub.machine_update_failed', 'Failed to update machine availability on server.')
      );
    }
  };

  // Delete Machinery Confirmation State
  const [deleteModalMachine, setDeleteModalMachine] = useState(null);
  const [isDeletingMachine, setIsDeletingMachine] = useState(false);

  const restoreDeletedMachineSnapshot = useCallback((targetId, deletedIndex, deletedSnapshot) => {
    setFleetList(prev => {
      if (prev.some(m => m && m.id === targetId)) return prev;
      const restored = [...prev];
      const insertAt = deletedIndex >= 0 && deletedIndex <= restored.length ? deletedIndex : 0;
      restored.splice(insertAt, 0, deletedSnapshot);
      persistFleetStorage(restored, true);
      return restored;
    });
  }, [persistFleetStorage]);

  const confirmDeleteMachine = () => {
    if (!deleteModalMachine) return;
    const targetId = deleteModalMachine.id;
    const targetTitle = deleteModalMachine.title || 'Farm Machinery';
    if (!targetId) return;

    const targetIdStr = String(targetId);
    const deletedIndex = fleetList.findIndex(m => m.id === targetId);
    const deletedSnapshot = deletedIndex >= 0 ? fleetList[deletedIndex] : deleteModalMachine;

    executeWithUndo({
      title: t('provider_hub.undo_machine_deleted_title', 'Machinery Deleted'),
      message: t(
        'provider_hub.undo_machine_deleted_desc',
        '{{title}} removed from fleet. Tap Undo within 5 seconds to restore it.',
        { title: targetTitle }
      ),
      onOptimistic: () => {
        pendingUndoMachineIdsRef.current.add(targetIdStr);
        setFleetList(prev => {
          const updated = prev.filter(m => m.id !== targetId);
          persistFleetStorage(updated, true);
          return updated;
        });
        setDeleteModalMachine(null);
      },
      onUndo: () => {
        pendingUndoMachineIdsRef.current.delete(targetIdStr);
        restoreDeletedMachineSnapshot(targetId, deletedIndex, deletedSnapshot);
      },
      onCommit: async () => {
        const machineEndpoint = `/api/v1/equipment/catalog/${targetId}`;
        const machineHeaders = { 'Idempotency-Key': `idemp_equip_del_${targetId}` };
        const commitLocalMachineDelete = () => {
          saveDeletedEquipmentId(targetId, targetTitle);
          recordCrossDeviceDeletion('equipment', targetId, 'Provider deleted machinery');
          window.dispatchEvent(new Event('agrishield_equipment_updated'));
        };

        if (isOfflineOrNetworkFailure()) {
          await queueMutation({
            type: 'EQUIPMENT_DELETE',
            endpoint: machineEndpoint,
            method: 'DELETE',
            headers: machineHeaders
          }).catch(() => {});
          commitLocalMachineDelete();
          pendingUndoMachineIdsRef.current.delete(targetIdStr);
          toast.info(
            t('outbox.queued_title', 'Saved Offline'),
            t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
          );
          return;
        }

        setIsDeletingMachine(true);
        try {
          await API.delete(machineEndpoint, { headers: machineHeaders });
          commitLocalMachineDelete();
        } catch (err) {
          if (isOfflineOrNetworkFailure(err)) {
            await queueMutation({
              type: 'EQUIPMENT_DELETE',
              endpoint: machineEndpoint,
              method: 'DELETE',
              headers: machineHeaders
            }).catch(() => {});
            commitLocalMachineDelete();
            toast.info(
              t('outbox.queued_title', 'Saved Offline'),
              t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
            );
          } else {
            console.warn('Backend DELETE machinery warning:', err);
            restoreDeletedMachineSnapshot(targetId, deletedIndex, deletedSnapshot);
            toast.error(
              t('provider_hub.deletion_failed', 'Deletion Failed'),
              t('provider_hub.machine_delete_failed', 'Failed to delete machinery from server.')
            );
          }
        } finally {
          pendingUndoMachineIdsRef.current.delete(targetIdStr);
          setIsDeletingMachine(false);
        }
      }
    });
  };

  const handleDeleteMachine = (machineOrId) => {
    if (typeof machineOrId === 'object' && machineOrId !== null) {
      setDeleteModalMachine(machineOrId);
    } else {
      const found = fleetList.find(m => m.id === machineOrId);
      if (found) setDeleteModalMachine(found);
    }
  };

  const handleUpdateBookingStatus = async (bookingId, nextStatus, cancelReason = '', settlementMeta = null) => {
    // FIX 8 Action Mutex: Guard against rapid double-clicks on the same booking
    if (updatingBookingId === bookingId) return;

    // C-1 Guard: Do not allow transitioning out of terminal status
    const targetBooking = bookingsList.find(b => (b && (b.id === bookingId || b.bookingId === bookingId)));
    if (!targetBooking) return;
    const currStatus = String(targetBooking.status || 'pending').toLowerCase();
    if (['rejected', 'cancelled', 'completed'].includes(currStatus)) {
      toast.error(
        t('provider_hub.terminal_order', 'Terminal Order'),
        t('provider_hub.cannot_modify_terminal', 'Cannot modify status of a {{status}} booking.', { status: currStatus })
      );
      return;
    }

    setUpdatingBookingId(bookingId);

    // Preserve snapshot of original state for rollback on API failure
    const originalBookings = [...bookingsList];
    const originalFleet = [...fleetList];

    // Dispatch status update to canonical backend API with Idempotency-Key
    const payload = {
      status: nextStatus,
      updatedAt: new Date().toISOString()
    };
    if (cancelReason && cancelReason.trim()) {
      payload.reason = cancelReason.trim();
      payload.cancelReason = cancelReason.trim();
    }
    if (settlementMeta) {
      if (settlementMeta.paymentMode !== undefined) payload.paymentMode = settlementMeta.paymentMode;
      if (settlementMeta.settlementType !== undefined) payload.settlementType = settlementMeta.settlementType;
      if (settlementMeta.settledAmount !== undefined) payload.settledAmount = settlementMeta.settledAmount;
      if (settlementMeta.advancePaid !== undefined) payload.advancePaid = settlementMeta.advancePaid;
      if (settlementMeta.balanceDue !== undefined) payload.balanceDue = settlementMeta.balanceDue;
      if (settlementMeta.startTime) payload.startTime = settlementMeta.startTime;
      if (settlementMeta.endTime) payload.endTime = settlementMeta.endTime;
      if (settlementMeta.confirmedTimeWindow) payload.confirmedTimeWindow = settlementMeta.confirmedTimeWindow;
      if (settlementMeta.assignedDriverName) payload.assignedDriverName = settlementMeta.assignedDriverName;
      if (settlementMeta.providerUpiId) payload.providerUpiId = settlementMeta.providerUpiId;
      if (settlementMeta.workFinishedAt) payload.workFinishedAt = settlementMeta.workFinishedAt;
    }
    const idempotencyKey = `idemp_status_${bookingId}_${nextStatus}_${Date.now()}`;
    const statusEndpoint = `/api/v1/equipment/bookings/${bookingId}/status`;

    const applyBookingStatusSuccess = (serverUpdated = null, isOfflineQueued = false) => {
      const updatedBookings = bookingsList.map(b => {
        const bKey = b && (b.id || b.bookingId);
        if (bKey === bookingId) {
          return serverUpdated
            ? {
                ...b,
                ...serverUpdated,
                status: nextStatus,
                paymentMode: settlementMeta?.paymentMode || serverUpdated.paymentMode || b.paymentMode,
                startTime: settlementMeta?.startTime || serverUpdated.startTime || b.startTime,
                endTime: settlementMeta?.endTime || serverUpdated.endTime || b.endTime,
                confirmedTimeWindow: settlementMeta?.confirmedTimeWindow || serverUpdated.confirmedTimeWindow || b.confirmedTimeWindow,
                scheduledTimeWindow: settlementMeta?.confirmedTimeWindow || serverUpdated.scheduledTimeWindow || b.scheduledTimeWindow,
                assignedDriverName: settlementMeta?.assignedDriverName || serverUpdated.assignedDriverName || b.assignedDriverName,
                providerUpiId: settlementMeta?.providerUpiId || serverUpdated.providerUpiId || b.providerUpiId,
              }
            : {
                ...b,
                status: nextStatus,
                paymentMode: settlementMeta?.paymentMode || b.paymentMode,
                startTime: settlementMeta?.startTime || b.startTime,
                endTime: settlementMeta?.endTime || b.endTime,
                confirmedTimeWindow: settlementMeta?.confirmedTimeWindow || b.confirmedTimeWindow,
                scheduledTimeWindow: settlementMeta?.confirmedTimeWindow || b.scheduledTimeWindow,
                assignedDriverName: settlementMeta?.assignedDriverName || b.assignedDriverName,
                providerUpiId: settlementMeta?.providerUpiId || b.providerUpiId,
                workFinishedAt: settlementMeta?.workFinishedAt || b.workFinishedAt,
                cancelReason: cancelReason || b.cancelReason,
                updatedAt: new Date().toISOString()
              };
        }
        return b;
      });

      setBookingsList(updatedBookings);
      persistBookingsStorage(updatedBookings);
      window.dispatchEvent(new Event('agrishield_bookings_updated'));

      const targetEquipId = targetBooking.equipmentId || targetBooking.machineId;
      const targetEquipTitle = targetBooking.equipmentTitle || targetBooking.title;

      if (nextStatus === 'confirmed') {
        setFleetList(prev => {
          const synced = prev.map(m => ((targetEquipId && m.id === targetEquipId) || (targetEquipTitle && m.title === targetEquipTitle) ? { ...m, available: false } : m));
          persistFleetStorage(synced, true);
          return synced;
        });
      } else if (nextStatus === 'work_finished' || nextStatus === 'completed' || nextStatus === 'cancelled') {
        setFleetList(prev => {
          const synced = prev.map(m => ((targetEquipId && m.id === targetEquipId) || (targetEquipTitle && m.title === targetEquipTitle) ? { ...m, available: true } : m));
          persistFleetStorage(synced, true);
          return synced;
        });

        if (nextStatus === 'completed') {
          const cost = getBookingCost(targetBooking);
          const bIdStr = String(bookingId);
          setDuesMap(prev => {
            const current = prev[bIdStr];
            const hadExplicitDue = current && current.balanceDue > 0;
            const advance = settlementMeta?.advancePaid !== undefined
              ? settlementMeta.advancePaid
              : (hadExplicitDue ? current.advancePaid : cost);
            const balance = settlementMeta?.balanceDue !== undefined
              ? settlementMeta.balanceDue
              : (hadExplicitDue ? current.balanceDue : 0);
            const updated = {
              ...prev,
              [bIdStr]: {
                bookingId: bIdStr,
                total: cost,
                advancePaid: advance,
                balanceDue: balance,
                isSettled: balance === 0,
                paymentMode: settlementMeta?.paymentMode || current?.paymentMode || 'Paid on Field',
                autoSettledOnCompletion: balance === 0,
                updatedAt: new Date().toISOString()
              }
            };
            try {
              localStorage.setItem('agrishield_provider_booking_dues', JSON.stringify(updated));
            } catch (err) { }
            return updated;
          });

          const farmId = targetBooking?.farmId || targetBooking?.farmerId || 'default';
          const khataTx = {
            id: `bk-${bookingId}`,
            booking_id: String(bookingId),
            farm_id: farmId,
            type: 'expense',
            category: 'machinery',
            amount: cost,
            title: `${targetBooking?.equipmentTitle || targetBooking?.title || 'Machinery Rental'} (#${bookingId})`,
            description: `Automated rental payment (${settlementMeta?.paymentMode || 'Paid on Field'}) for ${targetBooking?.acres || 2} acres (${targetBooking?.category || 'Tractor'}) - Provider: ${user?.name || 'Verified Machinery Hub'}`,
            date: targetBooking?.bookingDate || new Date().toISOString().split('T')[0],
            source: 'equipment_provider_hub',
            status: 'settled',
            paymentMode: settlementMeta?.paymentMode || 'Paid on Field',
            createdAt: new Date().toISOString()
          };
          try {
            const khataKey = `agrishield_khata_${farmId}`;
            const cachedKhata = JSON.parse(localStorage.getItem(khataKey) || '[]');
            if (!cachedKhata.some(tx => tx.booking_id === String(bookingId) || tx.id === khataTx.id)) {
              cachedKhata.unshift(khataTx);
              localStorage.setItem(khataKey, JSON.stringify(cachedKhata));
            }
          } catch (_) {}
          try {
            window.dispatchEvent(new CustomEvent('agrishield_khata_updated', { detail: khataTx }));
          } catch (_) {}
          try {
            const bKey = 'agrishield_equipment_bookings';
            const allB = JSON.parse(localStorage.getItem(bKey) || '[]');
            const updatedB = allB.map(b => (String(b.id || b.bookingId || b._id) === String(bookingId)) ? { ...b, syncedToKhata: true, status: 'completed' } : b);
            localStorage.setItem(bKey, JSON.stringify(updatedB));
          } catch (_) {}
          if (farmId && farmId !== 'default') {
            const khataEp = `/api/farms/${farmId}/khata`;
            const khataHeaders = { 'Idempotency-Key': `idemp_khata_${farmId}_${bookingId}` };
            if (isOfflineOrNetworkFailure()) {
              queueMutation({ type: 'KHATA_CREATE', endpoint: khataEp, method: 'POST', payload: khataTx, headers: khataHeaders }).catch(() => {});
            } else {
              API.post(khataEp, khataTx, { headers: khataHeaders }).catch((kErr) => {
                if (isOfflineOrNetworkFailure(kErr)) {
                  queueMutation({ type: 'KHATA_CREATE', endpoint: khataEp, method: 'POST', payload: khataTx, headers: khataHeaders }).catch(() => {});
                }
              });
            }
          }
        }
      }

      let toastTitle = t('provider_hub.status_updated', 'Status Updated');
      let toastMsg = t('provider_hub.order_confirmed', 'Order confirmed.');
      if (nextStatus === 'rejected') {
        toastMsg = t('provider_hub.order_declined', 'Order declined. Farmer will immediately see this status on their screen.');
      } else if (nextStatus === 'completed') {
        toastMsg = t('provider_hub.job_completed', 'Service marked completed and settled.');
      } else if (nextStatus === 'cancelled') {
        toastTitle = t('provider_hub.cancelled_tag', 'Booking Cancelled');
        toastMsg = t('provider_hub.booking_cancelled_toast', 'Booking cancelled and time slot released.');
      }
      if (isOfflineQueued) {
        toast.info(
          t('outbox.queued_title', 'Saved Offline'),
          t('outbox.queued_sync', 'Saved offline — will sync automatically when connected.')
        );
      } else {
        toast.info(toastTitle, toastMsg);
      }

      const equipTitle = targetBooking.equipmentTitle || targetBooking.title || 'Machinery';
      const bookingDate = targetBooking.bookingDate || targetBooking.date || 'Scheduled Slot';

      let notifTitle = '';
      let notifMsg = '';
      if (nextStatus === 'confirmed') {
        notifTitle = `✅ ${t('provider_hub.notif_confirmed_title', 'Machinery Booking Accepted')} (#${bookingId})`;
        notifMsg = `${t('provider_hub.notif_confirmed_msg', 'Great news! The equipment provider has ACCEPTED your booking.')} (${equipTitle}, ${bookingDate})`;
      } else if (nextStatus === 'rejected') {
        notifTitle = `❌ ${t('provider_hub.notif_rejected_title', 'Machinery Booking Declined')} (#${bookingId})`;
        notifMsg = t('provider_hub.notif_rejected_msg', 'The equipment provider is unable to accept booking due to prior commitments. Please explore other available machinery.');
      } else if (nextStatus === 'completed') {
        notifTitle = `🎉 ${t('provider_hub.notif_completed_title', 'Machinery Service Completed')} (#${bookingId})`;
        notifMsg = `${t('provider_hub.notif_completed_msg', 'Rental service has been marked COMPLETED.')} (${equipTitle})`;
      } else if (nextStatus === 'cancelled') {
        notifTitle = `⚠️ ${t('provider_hub.notif_cancelled_title', 'Machinery Booking Cancelled')} (#${bookingId})`;
        notifMsg = `${t('provider_hub.notif_cancelled_msg', 'The equipment provider has cancelled booking.')} (${equipTitle}) ${cancelReason ? '- ' + cancelReason : ''}`;
      }

      if (notifTitle) {
        const notifObj = {
          notification_id: `notif-stat-${bookingId}-${Date.now()}`,
          id: `notif-stat-${bookingId}`,
          type: 'booking_status',
          category: 'booking',
          priority: 'HIGH',
          role: 'farmer',
          target_role: 'farmer',
          title: notifTitle,
          title_te: notifTitle,
          message: notifMsg,
          message_te: notifMsg,
          booking_id: bookingId,
          bookingId: bookingId,
          read: false,
          created_at: new Date().toISOString(),
          timestamp: new Date().toISOString()
        };
        try {
          const userNotifs = getUserNotificationCache(user);
          setUserNotificationCache(user, [notifObj, ...userNotifs.filter(n => n.id !== notifObj.id)]);
        } catch (e) { }
        window.dispatchEvent(new CustomEvent('agrishield_new_notification', { detail: notifObj }));
      }

      if (nextStatus === 'confirmed') {
        const cleanBId = String(bookingId).replace(/^notif-(?:stat-)?/, '').replace(/^BK-/, '');
        const canonicalKey = `agrishield_chat_thread_BK-${cleanBId}`;
        try {
          const thread = JSON.parse(localStorage.getItem(canonicalKey) || '[]');
          const noticeMsg = {
            id: `msg_sys_${Date.now()}`,
            sender: 'system',
            type: 'system_notice',
            text: `✅ ${t('provider_hub.notice_booking_accepted', 'Booking Accepted by Provider (Scheduled)')} (${bookingDate})`,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          };
          localStorage.setItem(canonicalKey, JSON.stringify([...thread, noticeMsg]));
          window.dispatchEvent(new CustomEvent('agrishield_chat_message_sent', {
            detail: { storageKey: canonicalKey, message: noticeMsg }
          }));
          try {
            if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
              const bc = new BroadcastChannel('agrishield_equipment_chat');
              bc.postMessage({ canonicalBookingId: `BK-${cleanBId}`, message: noticeMsg, nextStatus });
              bc.close();
            }
          } catch (_) { }
          const msgEp = `/api/v1/equipment/bookings/BK-${cleanBId}/messages`;
          if (isOfflineOrNetworkFailure()) {
            queueMutation({ type: 'BOOKING_CHAT', endpoint: msgEp, method: 'POST', payload: noticeMsg, headers: { 'Idempotency-Key': noticeMsg.id } }).catch(() => {});
          } else {
            API.post(msgEp, noticeMsg).catch((mErr) => {
              if (isOfflineOrNetworkFailure(mErr)) {
                queueMutation({ type: 'BOOKING_CHAT', endpoint: msgEp, method: 'POST', payload: noticeMsg, headers: { 'Idempotency-Key': noticeMsg.id } }).catch(() => {});
              }
            });
          }
        } catch (_) { }
      }

      window.dispatchEvent(new Event('agrishield_bookings_updated'));
    };

    try {
      if (isOfflineOrNetworkFailure()) {
        await queueMutation({
          type: 'BOOKING_STATUS',
          endpoint: statusEndpoint,
          method: 'PATCH',
          payload,
          headers: { 'Idempotency-Key': idempotencyKey }
        }).catch(() => {});
        applyBookingStatusSuccess(null, true);
        return;
      }

      const r = await API.patch(statusEndpoint, payload, {
        headers: { 'Idempotency-Key': idempotencyKey }
      });

      const serverUpdated = (r?.data && typeof r.data === 'object' && r.data.booking) ? r.data.booking : null;
      applyBookingStatusSuccess(serverUpdated, false);
    } catch (err) {
      if (isOfflineOrNetworkFailure(err)) {
        await queueMutation({
          type: 'BOOKING_STATUS',
          endpoint: statusEndpoint,
          method: 'PATCH',
          payload,
          headers: { 'Idempotency-Key': idempotencyKey }
        }).catch(() => {});
        applyBookingStatusSuccess(null, true);
        return;
      }

      // C-1 State Rollback: Restore original booking and fleet state
      setBookingsList(originalBookings);
      setFleetList(originalFleet);

      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      if (status === 409) {
        toast.error(t('provider_hub.slot_conflict', 'Conflict: This time slot is already confirmed.') + (detail ? ` (${detail})` : ''));
      } else if (status === 422) {
        toast.error(t('provider_hub.invalid_request', 'Invalid Request') + (detail ? `: ${detail}` : ''));
      } else if (status === 503) {
        toast.warning(t('provider_hub.server_busy', 'Server contention. Please retry your request in a few moments.'));
      } else {
        toast.error(t('provider_hub.update_failed', 'Update Failed'), detail || err.message);
      }
    } finally {
      setUpdatingBookingId(null);
    }
  };

  // Deduplicated Clean Lists for strict zero-duplicate render guarantees
  const cleanFleetList = useMemo(() => deduplicateEquipment(fleetList), [fleetList]);
  const cleanBookingsList = useMemo(() => deduplicateBookings(bookingsList, getDeletedBookingIds()), [bookingsList, getDeletedBookingIds]);

  // Metrics (Accurate, zero-inflated)
  const totalFleetCount = cleanFleetList.length;
  const availableFleetCount = cleanFleetList.filter(f => f.available).length;
  const actionablePendingCount = cleanBookingsList.filter(b => b.status === 'pending' || !b.status).length;
  const confirmedOrdersCount = cleanBookingsList.filter(b => b.status === 'confirmed' || b.status === 'in-progress' || b.status === 'in_progress').length;
  const pendingOrdersCount = actionablePendingCount + confirmedOrdersCount;
  const completedOrdersCount = cleanBookingsList.filter(b => b.status === 'completed').length;
  const totalEarnings = cleanBookingsList
    .filter(b => b.status === 'completed')
    .reduce((sum, b) => sum + getBookingCost(b), 0);

  // Operational Expenses & Net Profit Aggregation
  const totalLoggedExpenses = useMemo(() => {
    return cleanBookingsList
      .filter(b => b.status === 'completed')
      .reduce((sum, b) => {
        const bId = String(b.id || b.bookingId);
        const exp = jobExpensesMap[bId];
        return sum + (exp ? (exp.totalExpenses || 0) : 0);
      }, 0);
  }, [cleanBookingsList, jobExpensesMap]);

  const totalNetPocketProfit = Math.max(0, totalEarnings - totalLoggedExpenses);

  // Unpaid Balance Dues (Udhari) Aggregation
  const totalPendingDues = useMemo(() => {
    return cleanBookingsList
      .filter(b => b.status === 'completed')
      .reduce((sum, b) => {
        const bId = String(b.id || b.bookingId);
        const due = duesMap[bId];
        return sum + (due ? (due.balanceDue || 0) : 0);
      }, 0);
  }, [cleanBookingsList, duesMap]);

  const overdueBookingsCount = useMemo(() => {
    return cleanBookingsList
      .filter(b => b.status === 'completed')
      .filter(b => {
        const bId = String(b.id || b.bookingId);
        const due = duesMap[bId];
        return due && due.balanceDue > 0;
      }).length;
  }, [cleanBookingsList, duesMap]);

  // Rolling 7-day schedule window for Rental Calendar
  const calendarDays = useMemo(() => {
    const list = [];
    const base = new Date();
    base.setDate(base.getDate() + calendarOffsetDays);
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const iso = d.toISOString().split('T')[0];
      const dayName = d.toLocaleDateString('en-IN', { weekday: 'short' });
      const monthName = d.toLocaleDateString('en-IN', { month: 'short' });
      const dayNum = d.getDate();
      const isToday = iso === new Date().toISOString().split('T')[0];
      list.push({ date: d, iso, dayName, monthName, dayNum, isToday });
    }
    return list;
  }, [calendarOffsetDays]);

  // ── DEDICATED STANDALONE AI COPILOT VIEW (When bottom AI Copilot tab is tapped) ──
  if (activeTab === 'copilot') {
    return (
      <div className="max-w-4xl mx-auto space-y-4 pb-24 select-none">
        {/* Dedicated Copilot Top Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => switchTab('fleet')}
              className="p-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('provider_hub.back_to_fleet', 'Back to Fleet Hub')}</span>
            </button>
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-purple-600/20 shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  {t('provider_hub.copilot_title', 'AgriShield Machinery & Fleet Copilot')}
                </h1>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  {t('provider_hub.copilot_tag', 'Strict Machinery Domain')}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('provider_hub.copilot_subtitle', 'Specialized expert for tractors, spray drones, diesel/acre formulas & rental economics')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClearCopilotChat}
            className="p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Clear Chat History"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('provider_hub.copilot_clear_chat', 'Clear Chat')}</span>
          </button>
        </div>

        {/* The Chat Container */}
        <div className="p-4 sm:p-6 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
          {/* Quick Prompt Presets */}
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
              {t('provider_hub.copilot_quick_questions', 'Quick Machinery Inquiries')}
            </p>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
              {COPILOT_PRESETS.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSendCopilot(p.query)}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-indigo-50 dark:bg-slate-900 dark:hover:bg-indigo-950/40 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-bold text-slate-700 dark:text-slate-300 transition-all cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Messages Chat Stream */}
          <div className="min-h-[350px] max-h-[550px] overflow-y-auto py-4 space-y-3.5 pr-1">
            {copilotMessages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={m.id}
                  className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-xs font-black shadow-xs ${isUser
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gradient-to-tr from-purple-600 to-indigo-600 text-white'
                    }`}>
                    {isUser ? (user?.name ? user.name[0].toUpperCase() : 'U') : <Bot className="w-4 h-4" />}
                  </div>

                  <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3.5 text-xs leading-relaxed ${isUser
                    ? 'bg-indigo-600 text-white rounded-tr-none font-medium'
                    : 'bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-tl-none font-normal'
                    }`}>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  </div>
                </div>
              );
            })}

            {copilotLoading && (
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 animate-spin" />
                </div>
                <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl rounded-tl-none p-3.5 text-xs text-slate-500 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping" />
                  <span>{t('provider_hub.copilot_consulting', 'Consulting machinery telemetry & calculating...')}</span>
                </div>
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendCopilot();
            }}
            className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={copilotInput}
              onChange={(e) => setCopilotInput(e.target.value)}
              placeholder={t('provider_hub.copilot_input_placeholder', 'Ask about tractor maintenance, drone battery care, diesel formulas, or rental rates...')}
              className="flex-1 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!copilotInput.trim() || copilotLoading}
              className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-1.5 shadow-md shadow-indigo-600/20 disabled:opacity-50 transition-all cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t('provider_hub.copilot_send_btn', 'Ask Copilot')}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── ROLE GUARD: If a user is logged in as a Farmer, do not show Provider Portal with orders ──
  if (user && user?.role?.toLowerCase() === 'farmer') {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-8 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-xl text-center space-y-6"
        >
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white mx-auto flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <Truck className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
              {t('provider_hub.farmer_account_detected', 'Farmer Account Detected')}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              {t('provider_hub.provider_hub_only', 'Machinery Provider Hub')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
              {t('provider_hub.farmer_logged_in_notice', 'You are currently logged in as a Farmer. The Provider Dashboard is reserved exclusively for registered Machinery & Drone Providers. To book tractors, harvesters, spray drones or track your booking status, please visit Farm Machinery Rentals.')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/equipment-booking')}
              className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Truck className="w-4 h-4" />
              <span>{t('provider_hub.go_to_rentals', 'Go to Farm Machinery Rentals →')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/more')}
              className="w-full sm:w-auto px-6 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
            >
              <span>{t('common.back', 'Back to Tools')}</span>
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const providerDisplayName = user?.provider_profile?.hub_name || user?.provider_profile?.business_name || user?.name || user?.username || 'Agri Machinery Provider';
  const hubVillage = userLocation.village || user?.provider_profile?.hub_name || t('common.not_specified', 'Not Specified');
  const hubDistrict = userLocation.district || user?.district || t('common.not_specified', 'Not Specified');

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 select-none">
      {/* ── TOP HERO BANNER & CONTROL BAR (Clean Borders & Structured Boxes) ── */}
      <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#070e17] p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25 shrink-0">
              <Truck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {providerDisplayName}
                </h1>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border shrink-0 whitespace-nowrap ${
                  providerKycStatus === 'verified'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : providerKycStatus === 'pending'
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
                }`}>
                  {providerKycStatus === 'verified'
                    ? t('provider_hub.kyc_verified_hub', '✓ KYC Verified Hub')
                    : providerKycStatus === 'pending'
                    ? t('provider_hub.kyc_pending_review', 'KYC Pending Review')
                    : t('provider_hub.verified_provider', 'Verified Provider')}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span>{t('provider_hub.base_hub', 'Base Hub:')} <strong>{hubVillage}</strong>, {hubDistrict} (AP)</span>
              </p>
            </div>
          </div>

          {/* Action Pills */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Machinery Provider Helpdesk Link */}
            <button
              type="button"
              onClick={() => navigate('/support')}
              className="px-4 py-2.5 rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-black flex items-center gap-2 transition-all shadow-xs cursor-pointer btn-spring"
              title={t('provider_hub.helpdesk_support', 'Machinery Provider Helpdesk & Support')}
            >
              <Headphones className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>{t('provider_hub.helpdesk_support', 'Helpdesk & Support')}</span>
            </button>

            {/* ── HIGH VISIBILITY ONLINE / OFFLINE TOGGLE BUTTON ── */}
            <button
              type="button"
              onClick={toggleOnlineStatus}
              className={`group relative px-4 py-2 rounded-2xl border text-xs font-black flex items-center gap-3 transition-all cursor-pointer shadow-sm select-none ${isOnline
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500/80 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                : 'bg-rose-50 dark:bg-rose-950/60 border-rose-500/80 text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                }`}
              title={isOnline ? 'Click to toggle Offline / Pause bookings' : 'Click to toggle Online / Start taking bookings'}
            >
              <div className="flex items-center gap-2">
                <div className="relative flex items-center justify-center">
                  <div className={`w-3 h-3 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  {isOnline && <span className="absolute w-4 h-4 rounded-full bg-emerald-400 opacity-75 animate-ping" />}
                </div>
                <div className="text-left">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold leading-none mb-0.5">
                    {t('provider_hub.today_status', "Today's Status")}
                  </p>
                  <span className="text-xs font-black leading-none">
                    {isOnline
                      ? t('provider_hub.online_taking_orders', 'Online Today (Taking Bookings)')
                      : t('provider_hub.offline_orders_paused', 'Offline Today (Orders Paused)')}
                  </span>
                </div>
              </div>

              {/* Modern Switch Pill Graphic */}
              <div className={`w-9 h-5 rounded-full p-0.5 transition-colors duration-200 ease-in-out flex items-center ${isOnline ? 'bg-emerald-600 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'}`}>
                <div className="w-4 h-4 rounded-full bg-white shadow-md transform transition-transform" />
              </div>
            </button>

            <Button
              onClick={() => setIsAddModalOpen(true)}
              className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl px-4 py-2 font-bold text-xs flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
            >
              <Plus className="w-4 h-4" />
              <span>{t('provider_hub.add_machinery_btn', 'Add Machinery')}</span>
            </Button>
          </div>
        </div>

      </div>

      {/* ── 1. OVERVIEW HUB VIEW (Shown when activeTab === 'overview') ── */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Urgent Orders Banner if any actionable pending orders awaiting response */}
          {actionablePendingCount > 0 && (
            <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-amber-500/5 dark:from-amber-950/60 dark:via-amber-900/30 dark:to-transparent border-2 border-amber-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-amber-500/5">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shrink-0 shadow-md shadow-amber-500/30">
                  <Calendar className="w-5 h-5 animate-bounce" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                    <span>{t('provider_hub.urgent_orders_banner', 'You have {{count}} pending farmer booking(s) waiting for response!', { count: actionablePendingCount })}</span>
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {t('provider_hub.urgent_orders_sub', 'Farmers are waiting for confirmation. Accept promptly to secure schedule slots.')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchTab('orders')}
                className="px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20 cursor-pointer shrink-0 active:scale-95 btn-spring"
              >
                <span>{t('provider_hub.review_orders_btn', 'Review & Accept Orders →')}</span>
              </button>
            </div>
          )}

          {/* 4 BEAUTIFUL WORKSTATION CARDS (Boxes with Dedicated Page Switching) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* CARD 1: Machinery Fleet Box */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => switchTab('fleet')}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && switchTab('fleet')}
          className={`relative p-5 sm:p-6 rounded-3xl transition-all duration-300 cursor-pointer text-left group overflow-hidden ${activeTab === 'fleet'
            ? 'bg-gradient-to-br from-indigo-500/10 via-white to-indigo-500/5 dark:from-indigo-950/40 dark:via-[#0c1626] dark:to-[#070e17] border-2 border-indigo-600 dark:border-indigo-400 shadow-xl shadow-indigo-600/10 ring-4 ring-indigo-500/10'
            : 'bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:shadow-lg'
            }`}
        >
          {/* Subtle Ambient Background Watermark */}
          <div className="absolute -right-3 -bottom-3 opacity-[0.04] dark:opacity-[0.06] pointer-events-none group-hover:scale-110 transition-transform duration-500">
            <Truck className="w-28 h-28 text-indigo-600 dark:text-indigo-400" />
          </div>

          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center shadow-lg shadow-indigo-600/25 group-hover:scale-105 transition-transform">
              <Truck className="w-6 h-6" />
            </div>
            {activeTab === 'fleet' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-indigo-600 text-white shadow-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{t('provider_hub.active_page', 'Active Page')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-slate-500 dark:text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                <span>{t('provider_hub.open_page', 'Open Page')}</span>
                <span className="group-hover:translate-x-0.5 transition-transform">→</span>
              </span>
            )}
          </div>

          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-1 tracking-tight">
            {t('provider_hub.machinery_fleet_tab', 'Machinery Fleet')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-4 leading-relaxed">
            {t('provider_hub.machinery_fleet_desc', 'List and manage tractors, spray drones, harvesters & live equipment availability')}
          </p>

          <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">
              {cleanFleetList.length} {cleanFleetList.length === 1 ? t('provider_hub.machine_single', 'Machine') : t('provider_hub.machine_plural', 'Machines')}
            </span>
            <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
              {availableFleetCount} {t('provider_hub.ready_for_hire', 'Ready for Hire')}
            </span>
          </div>
        </div>

        {/* CARD 2: Booking Orders Box */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => switchTab('orders')}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && switchTab('orders')}
          className={`relative p-5 sm:p-6 rounded-3xl transition-all duration-300 cursor-pointer text-left group overflow-hidden ${activeTab === 'orders'
            ? 'bg-gradient-to-br from-amber-500/10 via-white to-amber-500/5 dark:from-amber-950/40 dark:via-[#191508] dark:to-[#070e17] border-2 border-amber-500 dark:border-amber-400 shadow-xl shadow-amber-500/10 ring-4 ring-amber-500/10'
            : 'bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700 hover:shadow-lg'
            }`}
        >
          {/* Subtle Ambient Background Watermark */}
          <div className="absolute -right-3 -bottom-3 opacity-[0.04] dark:opacity-[0.06] pointer-events-none group-hover:scale-110 transition-transform duration-500">
            <Calendar className="w-28 h-28 text-amber-500 dark:text-amber-400" />
          </div>

          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-600 text-white flex items-center justify-center shadow-lg shadow-amber-500/25 group-hover:scale-105 transition-transform">
              <Calendar className="w-6 h-6" />
            </div>
            {activeTab === 'orders' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-amber-500 text-white shadow-xs">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>{t('provider_hub.active_page', 'Active Page')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-slate-500 dark:text-slate-400 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                <span>{t('provider_hub.open_page', 'Open Page')}</span>
                <span className="group-hover:translate-x-0.5 transition-transform">→</span>
              </span>
            )}
          </div>

          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-1 tracking-tight">
            {t('provider_hub.booking_orders_tab', 'Booking Orders')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-4 leading-relaxed">
            {t('provider_hub.booking_orders_desc', 'Direct farmer hire requests, field schedules, dispatching & customer coordination')}
          </p>

          <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            {actionablePendingCount > 0 ? (
              <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-amber-400 text-amber-950 border border-amber-300 inline-flex items-center gap-1 shadow-xs">
                <Zap className="w-3.5 h-3.5 fill-amber-950 text-amber-950 shrink-0" />
                <span>{actionablePendingCount} {t('provider_hub.action_required', 'Action Required')}</span>
              </span>
            ) : confirmedOrdersCount > 0 ? (
              <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                {confirmedOrdersCount} {t('provider_hub.confirmed_active', 'Active')}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                0 {t('provider_hub.pending_status', 'Pending')}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {completedOrdersCount} {t('provider_hub.completed_status', 'Completed')}
            </span>
          </div>
        </div>

        {/* CARD 3: Rental Schedule Calendar Box */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => switchTab('calendar')}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && switchTab('calendar')}
          className={`relative p-5 sm:p-6 rounded-3xl transition-all duration-300 cursor-pointer text-left group overflow-hidden ${activeTab === 'calendar'
            ? 'bg-gradient-to-br from-sky-500/10 via-white to-sky-500/5 dark:from-sky-950/40 dark:via-[#091522] dark:to-[#070e17] border-2 border-sky-500 dark:border-sky-400 shadow-xl shadow-sky-500/10 ring-4 ring-sky-500/10'
            : 'bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 hover:shadow-lg'
            }`}
        >
          {/* Subtle Ambient Background Watermark */}
          <div className="absolute -right-3 -bottom-3 opacity-[0.04] dark:opacity-[0.06] pointer-events-none group-hover:scale-110 transition-transform duration-500">
            <Calendar className="w-28 h-28 text-sky-500 dark:text-sky-400" />
          </div>

          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-sky-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/25 group-hover:scale-105 transition-transform">
              <Calendar className="w-6 h-6" />
            </div>
            {activeTab === 'calendar' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-sky-500 text-white shadow-xs">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>{t('provider_hub.active_page', 'Active Page')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-slate-500 dark:text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                <span>{t('provider_hub.open_page', 'Open Page')}</span>
                <span className="group-hover:translate-x-0.5 transition-transform">→</span>
              </span>
            )}
          </div>

          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-1 tracking-tight">
            {t('provider_hub.calendar_tab', 'Rental Calendar')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-4 leading-relaxed">
            {t('provider_hub.calendar_desc', '7-day & 30-day slot matrix per tractor. Prevent double-booking.')}
          </p>

          <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60">
              7-Day View
            </span>
            <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              Slot Matrix
            </span>
          </div>
        </div>

        {/* CARD 4: Earnings & Ledger Box */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => switchTab('earnings')}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && switchTab('earnings')}
          className={`relative p-5 sm:p-6 rounded-3xl transition-all duration-300 cursor-pointer text-left group overflow-hidden ${activeTab === 'earnings'
            ? 'bg-gradient-to-br from-emerald-500/10 via-white to-emerald-500/5 dark:from-emerald-950/40 dark:via-[#091a13] dark:to-[#070e17] border-2 border-emerald-500 dark:border-emerald-400 shadow-xl shadow-emerald-500/10 ring-4 ring-emerald-500/10'
            : 'bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-lg'
            }`}
        >
          {/* Subtle Ambient Background Watermark */}
          <div className="absolute -right-3 -bottom-3 opacity-[0.04] dark:opacity-[0.06] pointer-events-none group-hover:scale-110 transition-transform duration-500">
            <DollarSign className="w-28 h-28 text-emerald-500 dark:text-emerald-400" />
          </div>

          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center shadow-lg shadow-emerald-500/25 group-hover:scale-105 transition-transform">
              <DollarSign className="w-6 h-6" />
            </div>
            {activeTab === 'earnings' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black bg-emerald-600 text-white shadow-xs">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                <span>{t('provider_hub.active_page', 'Active Page')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                <span>{t('provider_hub.open_page', 'Open Page')}</span>
                <span className="group-hover:translate-x-0.5 transition-transform">→</span>
              </span>
            )}
          </div>

          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-1 tracking-tight">
            {t('provider_hub.earnings_ledger_tab', 'Earnings & Profit')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-4 leading-relaxed">
            {t('provider_hub.earnings_ledger_desc', 'Direct farmer rental collections, diesel expense deductions & net profit')}
          </p>

          <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
              ₹{totalEarnings.toLocaleString('en-IN')}
            </span>
            <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60">
              0% Fee
            </span>
          </div>
        </div>
      </div>

          {/* Overview Hub Quick Telemetry & Status Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Box 1: Fleet Readiness */}
            <div className="p-5 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  {t('provider_hub.fleet_readiness', 'Fleet Readiness')}
                </span>
                <span className="text-2xl font-black text-slate-900 dark:text-white">
                  {availableFleetCount} / {cleanFleetList.length}
                </span>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1">
                  {cleanFleetList.length > 0 ? Math.round((availableFleetCount / cleanFleetList.length) * 100) : 0}% {t('provider_hub.operational_rate', 'Available Now')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchTab('fleet')}
                className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold hover:scale-105 transition-transform cursor-pointer"
                title="Open Fleet"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            {/* Box 2: Completed Jobs Delivered */}
            <div className="p-5 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  {t('provider_hub.completed_jobs_title', 'Jobs Completed')}
                </span>
                <span className="text-2xl font-black text-slate-900 dark:text-white">
                  {completedOrdersCount}
                </span>
                <p className="text-xs text-sky-600 dark:text-sky-400 font-bold mt-1">
                  {t('provider_hub.verified_field_hours', 'Direct Farmer Deliveries')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchTab('orders')}
                className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold hover:scale-105 transition-transform cursor-pointer"
                title="Open Orders"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            {/* Box 3: Total Pocket Profit */}
            <div className="p-5 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  {t('provider_hub.net_pocket_profit', 'Net Pocket Profit')}
                </span>
                <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                  ₹{totalNetPocketProfit.toLocaleString('en-IN')}
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1">
                  {totalEarnings > 0 ? Math.round((totalNetPocketProfit / totalEarnings) * 100) : 100}% {t('provider_hub.profit_margin', 'Margin')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchTab('earnings')}
                className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold hover:scale-105 transition-transform cursor-pointer"
                title="Open Earnings"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. DEDICATED WORKSTATION TOP BAR (Shown when activeTab !== 'overview') ── */}
      {activeTab !== 'overview' && (
        <div className="space-y-4">
          {/* Top Return Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#070e17] p-3 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
            <button
              type="button"
              onClick={() => switchTab('overview')}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950/60 text-slate-800 hover:text-indigo-700 dark:text-slate-100 dark:hover:text-indigo-300 font-extrabold text-xs border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer btn-spring shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('provider_hub.back_to_overview', 'Back to Hub Overview')}</span>
            </button>

            {/* Direct Horizontal Tab Switcher Pills */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 w-full sm:w-auto max-w-full">
              <button
                type="button"
                onClick={() => switchTab('fleet')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'fleet'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-indigo-600 hover:bg-white/60 dark:hover:bg-slate-700/60'
                }`}
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{t('provider_hub.workstation_tab_fleet', 'Fleet')}</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('orders')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'orders'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-amber-600 hover:bg-white/60 dark:hover:bg-slate-700/60'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>{t('provider_hub.workstation_tab_orders', 'Orders')}</span>
                {actionablePendingCount > 0 && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                )}
              </button>
              <button
                type="button"
                onClick={() => switchTab('calendar')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'calendar'
                    ? 'bg-sky-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-sky-600 hover:bg-white/60 dark:hover:bg-slate-700/60'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>{t('provider_hub.workstation_tab_calendar', 'Calendar')}</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('earnings')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'earnings'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-emerald-600 hover:bg-white/60 dark:hover:bg-slate-700/60'
                }`}
              >
                <DollarSign className="w-3.5 h-3.5" />
                <span>{t('provider_hub.workstation_tab_earnings', 'Earnings')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DEDICATED PAGE 1: MACHINERY FLEET INVENTORY ── */}
      {activeTab === 'fleet' && (
        <motion.div
          key="fleet-page"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
          {/* Dedicated Page Header Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-sm">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-1">
                <span>{t('provider_hub.provider_badge', 'Provider Hub')}</span>
                <span>/</span>
                <span>{t('provider_hub.machinery_fleet_tab', 'Machinery Fleet')}</span>
              </div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Truck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>{t('provider_hub.active_inventory_title', 'Active Machinery Inventory')}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('provider_hub.active_inventory_desc', 'Manage your listed tractors, spray drones, and harvest equipment for nearby farmers')}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="px-3 py-1.5 rounded-2xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                {cleanFleetList.length} {cleanFleetList.length === 1 ? t('provider_hub.machine_single', 'Machine') : t('provider_hub.machine_plural', 'Machines')}
              </span>
              <Button
                onClick={() => setIsAddModalOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl px-3.5 py-1.5 font-bold text-xs flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('provider_hub.add_equipment', 'Add Machine')}</span>
              </Button>
            </div>
          </div>

          {/* M-2 FIX 5: Cached Data Warning Banner */}
          {fleetError && cleanFleetList.length > 0 && (
            <div className="p-3 sm:p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/80 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{t('provider_hub.showing_cached_data', 'Showing cached data. Sync failed.')}</span>
              </div>
              <button
                type="button"
                onClick={() => fetchRemoteFleet(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isFleetLoading ? 'animate-spin' : ''}`} />
                <span>{t('provider_hub.retry_sync', 'Retry Sync')}</span>
              </button>
            </div>
          )}

          {/* M-2 FIX 1 & FIX 6: Fleet Loading Skeletons, Error, Empty, and Success states */}
          {isFleetLoading && cleanFleetList.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="fleet-skeleton-loader">
              {[1, 2, 3].map((sk) => (
                <div key={sk} className="bg-white dark:bg-[#070e17] rounded-3xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm animate-pulse space-y-4">
                  <div className="h-44 w-full bg-slate-200 dark:bg-slate-800 rounded-2xl" />
                  <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                  <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
                  <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-xl w-1/3" />
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between">
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : !isFleetLoading && fleetError && cleanFleetList.length === 0 ? (
            <div className="p-12 text-center rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20" data-testid="fleet-error-state">
              <div className="w-16 h-16 rounded-full bg-rose-100 dark:bg-rose-900/40 border border-rose-300 dark:border-rose-800 flex items-center justify-center mx-auto text-rose-600 dark:text-rose-400 mb-3">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h3 className="text-base font-black text-rose-900 dark:text-rose-200">
                {t('provider_hub.fleet_load_error', 'Could not load machinery fleet. Please check your connection and retry.')}
              </h3>
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => fetchRemoteFleet(true)}
                  className="px-4 py-2 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{t('provider_hub.retry_sync', 'Retry Sync')}</span>
                </button>
              </div>
            </div>
          ) : cleanFleetList.length === 0 ? (
            <div className="p-12 text-center rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#070e17]" data-testid="fleet-empty-state">
              <div className="w-16 h-16 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center mx-auto text-indigo-600 dark:text-indigo-400 mb-3">
                <Truck className="w-8 h-8" />
              </div>
              <h3 className="text-base font-black text-slate-800 dark:text-slate-200">
                {t('provider_hub.no_machinery_listed', 'No machinery listed yet')}
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                {t('provider_hub.no_machinery_listed_desc', 'Add your tractors, spray drones, or harvesting equipment to start receiving rental bookings from farmers.')}
              </p>
              <div className="mt-4 flex justify-center">
                <Button
                  onClick={() => setIsAddModalOpen(true)}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl px-4 py-2 font-bold text-xs flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('provider_hub.add_equipment', 'Add Machine')}</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {cleanFleetList.map((machine) => (
                <motion.div
                  key={machine.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white dark:bg-[#070e17] rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-xl hover:border-indigo-400 dark:hover:border-indigo-500 transition-all duration-300 flex flex-col justify-between group"
                >
                  <div>
                    {/* High-res Studio Cutout Machinery Image Container */}
                    <div className="relative h-44 sm:h-48 w-full overflow-hidden rounded-2xl bg-slate-50 dark:bg-slate-800/50 mb-3.5 flex items-center justify-center p-2">
                      <img
                        src={machine.imageUrl || machine.image || getEquipmentFallbackImage(machine.category, machine.title)}
                        alt={machine.title}
                        className="w-full h-full object-cover rounded-xl group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = getEquipmentFallbackImage(machine.category, machine.title);
                        }}
                      />

                      {/* Top Left Badge: Category & Power */}
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-indigo-600/95 text-white backdrop-blur-md shadow-sm flex items-center gap-1">
                          <span>{machine.category === 'drone' ? '🛸' : machine.category === 'irrigation' ? '💧' : machine.category === 'harvester' ? '🌾' : '🚜'}</span>
                          <span className="capitalize">{machine.category || 'Machinery'}</span>
                        </span>
                        {machine.horsepower && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/80 text-white backdrop-blur-md">
                            {machine.horsepower}
                          </span>
                        )}
                      </div>

                      {/* Top Right Badge: Interactive Quick Toggle Availability */}
                      <div className="absolute top-2.5 right-2.5">
                        <button
                          type="button"
                          onClick={() => handleToggleMachineAvailability(machine.id)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider backdrop-blur-md shadow-sm border flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 ${machine.available
                            ? 'bg-emerald-500/90 text-white border-emerald-400 hover:bg-emerald-600'
                            : 'bg-slate-900/85 text-slate-300 border-slate-700 hover:bg-slate-800'
                            }`}
                          title={t('provider_hub.update_status', 'Click to toggle availability')}
                        >
                          <span className={`w-2 h-2 rounded-full ${machine.available ? 'bg-white animate-pulse' : 'bg-slate-400'}`} />
                          <span>{machine.available ? t('provider_hub.available_tag', 'Available') : t('provider_hub.booked_tag', 'Booked')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Machine Title */}
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                      {machine.title}
                    </h3>

                    {/* Operator Specs & Fuel Status */}
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                      <span>{machine.operatorIncluded ? t('provider_hub.driver_included', 'Driver Included') : t('provider_hub.self_drive', 'Self-Drive')}</span>
                      <span>•</span>
                      <span>{machine.fuelIncluded ? t('provider_hub.fuel_included', 'Fuel Included') : t('provider_hub.fuel_extra', 'Fuel Extra')}</span>
                      {machine.dailyAvailableTime && (
                        <>
                          <span>•</span>
                          <span>{machine.dailyAvailableTime}</span>
                        </>
                      )}
                    </p>

                    {/* Pricing Display (Machine-Type Dynamic Unit) */}
                    {(() => {
                      const primaryRate = getMachinePrimaryRate(machine);
                      return (
                        <div className="flex items-baseline gap-1 mt-2.5">
                          <span className="text-xl font-black text-slate-900 dark:text-white">
                            ₹{primaryRate.rate}
                          </span>
                          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                            / {t(primaryRate.unitMeta.perKey, primaryRate.unitMeta.perDefault)}
                          </span>
                          {machine.dailyRate && primaryRate.unitId !== 'day' && (
                            <span className="text-[11px] text-slate-400 font-medium ml-1">
                              (or ₹{machine.dailyRate}/day)
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    {/* Implements tag list */}
                    {machine.implementsIncluded && machine.implementsIncluded.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {machine.implementsIncluded.map((imp, i) => (
                          <span key={i} className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            ⚙️ {imp}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Machinery Engine Running Hours & 250hr Maintenance Meter */}
                    {(() => {
                      const service = getMachineServiceInfo(machine.id);
                      const isDueSoon = service.remaining <= 40;
                      const isOverdue = service.remaining === 0;
                      return (
                        <div className="mt-3 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-black">
                            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                              <Wrench className="w-3.5 h-3.5 text-indigo-500" />
                              <span>{t('provider_hub.engine_hours', 'Engine Running Hours')}</span>
                            </span>
                            <span className="font-mono text-slate-900 dark:text-white">
                              {service.currentHours} / 250 hrs
                            </span>
                          </div>

                          {/* Progress Bar for 250hr Oil Change / Service Interval */}
                          <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${isOverdue
                                ? 'bg-rose-500'
                                : isDueSoon
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                                }`}
                              style={{ width: `${service.percent}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between text-[10px] font-bold">
                            <span className={isOverdue ? 'text-rose-600 dark:text-rose-400 font-black' : isDueSoon ? 'text-amber-600 dark:text-amber-400 font-black' : 'text-slate-400'}>
                              {isOverdue
                                ? `⚠️ ${t('provider_hub.service_urgent', 'Service Due!')}`
                                : `${t('provider_hub.service_due_in', 'Next service in')} ${service.remaining}h`}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleMarkMachineServiced(machine.id, machine.title)}
                              className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              title="Reset 250hr counter after oil change"
                            >
                              {t('provider_hub.mark_serviced', 'Mark Serviced 🛠️')}
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Bottom Meta & Controls */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400 text-[11px] font-bold flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate max-w-[150px]">{machine.locationVillage || machine.village || 'Hub Base'}</span>
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleMachineAvailability(machine.id)}
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {machine.available ? t('provider_hub.mark_busy', 'Mark Busy') : t('provider_hub.mark_free', 'Mark Free')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteModalMachine(machine)}
                        className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-rose-400 dark:hover:border-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                        title={t('provider_hub.delete_machinery_tooltip', 'Delete Machinery Listing')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          {/* Workstation Footer Return Button */}
          <div className="pt-4 flex justify-start">
            <button
              type="button"
              onClick={() => switchTab('overview')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs border border-slate-200 dark:border-slate-800 transition-all cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('provider_hub.back_to_overview', 'Back to Hub Overview')}</span>
            </button>
          </div>
        </motion.div>
      )}

      {/* ── DEDICATED PAGE 2: INCOMING FARMER BOOKING ORDERS ── */}
      {activeTab === 'orders' && (
        <motion.div
          key="orders-page"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
          {/* Dedicated Page Header Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200/90 dark:border-slate-800 shadow-sm">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400 mb-1">
                <span>{t('provider_hub.provider_badge', 'Provider Hub')}</span>
                <span>/</span>
                <span>{t('provider_hub.booking_orders_tab', 'Booking Orders')}</span>
              </div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{t('provider_hub.farmer_requests_title', 'Farmer Rental Booking Orders')}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('provider_hub.farmer_requests_desc', 'Accept, decline, coordinate with farmers, and mark field jobs completed')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {actionablePendingCount > 0 && (
                <span className="px-3 py-1.5 rounded-2xl text-xs font-black bg-amber-400 text-amber-950 border border-amber-300 inline-flex items-center gap-1 shadow-xs">
                  <Zap className="w-3.5 h-3.5 fill-amber-950 text-amber-950 shrink-0" />
                  <span>{actionablePendingCount} {t('provider_hub.action_required', 'Action Required')}</span>
                </span>
              )}
              {confirmedOrdersCount > 0 && (
                <span className="px-3 py-1.5 rounded-2xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  {confirmedOrdersCount} {t('provider_hub.confirmed_active', 'Active')}
                </span>
              )}
              <span className="px-3 py-1.5 rounded-2xl text-xs font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                {cleanBookingsList.length} {cleanBookingsList.length === 1 ? t('provider_hub.order_single', 'Order') : t('provider_hub.order_plural', 'Orders')}
              </span>
            </div>
          </div>

          {/* M-2 FIX 5: Cached Data Warning Banner */}
          {bookingsError && cleanBookingsList.length > 0 && (
            <div className="p-3 sm:p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/80 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{t('provider_hub.showing_cached_data', 'Showing cached data. Sync failed.')}</span>
              </div>
              <button
                type="button"
                onClick={() => fetchProviderBookings(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBookingsLoading ? 'animate-spin' : ''}`} />
                <span>{t('provider_hub.retry_sync', 'Retry Sync')}</span>
              </button>
            </div>
          )}

          {/* M-2 FIX 2 & FIX 7: Bookings Loading Skeletons, Error, Empty, and Success states */}
          {isBookingsLoading && cleanBookingsList.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="orders-skeleton-loader">
              {[1, 2, 3].map((sk) => (
                <div key={sk} className="bg-white dark:bg-[#070e17] rounded-3xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm animate-pulse space-y-4">
                  <div className="h-40 w-full bg-slate-200 dark:bg-slate-800 rounded-2xl" />
                  <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
                  <div className="h-24 bg-slate-200 dark:bg-slate-800 rounded-2xl w-full" />
                  <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-xl w-1/2" />
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2">
                    <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-xl" />
                    <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          ) : !isBookingsLoading && bookingsError && cleanBookingsList.length === 0 ? (
            <div className="p-12 text-center rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20" data-testid="orders-error-state">
              <div className="w-16 h-16 rounded-full bg-rose-100 dark:bg-rose-900/40 border border-rose-300 dark:border-rose-800 flex items-center justify-center mx-auto text-rose-600 dark:text-rose-400 mb-3">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h3 className="text-base font-black text-rose-900 dark:text-rose-200">
                {t('provider_hub.orders_load_error', 'Could not load booking orders. Please check your connection and retry.')}
              </h3>
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => fetchProviderBookings(true)}
                  className="px-4 py-2 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{t('provider_hub.retry_sync', 'Retry Sync')}</span>
                </button>
              </div>
            </div>
          ) : cleanBookingsList.length === 0 ? (
            <div className="p-12 text-center rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#070e17]" data-testid="orders-empty-state">
              <div className="w-16 h-16 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center mx-auto text-indigo-600 dark:text-indigo-400 mb-3">
                <Calendar className="w-8 h-8" />
              </div>
              <h3 className="text-sm font-black text-slate-800 dark:text-slate-200">
                {t('provider_hub.no_bookings_title', 'No Rental Bookings Yet')}
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                {t('provider_hub.no_bookings_desc', 'When farmers in your mandal browse and book machinery, their live rental orders will appear here immediately.')}
              </p>
            </div>
          ) : (
            <>
              {/* Upgrade 4: Multi-Plot Neighbor Cluster Route Saver Banner */}
              {(() => {
                const clusterMap = {};
                cleanBookingsList.forEach(b => {
                  if (b.status === 'confirmed' || b.status === 'in-progress' || b.status === 'pending') {
                    const key = `${b.village || 'Sector'}|${b.bookingDate || 'Scheduled'}`;
                    if (!clusterMap[key]) clusterMap[key] = [];
                    clusterMap[key].push(b);
                  }
                });
                const clusters = Object.entries(clusterMap).filter(([_, list]) => list.length >= 2);
                if (clusters.length === 0) return null;

                return (
                  <div className="space-y-2 mb-4 col-span-full">
                    {clusters.map(([key, list]) => {
                      const [v, d] = key.split('|');
                      return (
                        <div key={key} className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-indigo-500/15 border border-emerald-300 dark:border-emerald-800/80 flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                              🚜
                            </div>
                            <div>
                              <span className="font-black text-slate-900 dark:text-white block">
                                {t('provider_hub.cluster_route_title', 'Neighbor Cluster Route')}: {v} ({d})
                              </span>
                              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                                {t('provider_hub.cluster_route_desc', '{{count}} plots booked in {{village}} on {{date}}. Saves dead-transit diesel!', { count: list.length, village: v, date: d })}
                              </span>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white font-black text-[10px] shrink-0">
                            {list.length} Plots Grouped
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {cleanBookingsList.map((booking) => {
                const farmerPhone = booking.farmerPhone || booking.contactPhone || booking.phone || '';
                const cleanPhone = String(farmerPhone).replace(/[^0-9]/g, '');
                const farmerName = booking.farmerName || t('common.farmer', 'Farmer');
                const equipmentTitle = booking.equipmentTitle || booking.title || t('equipment_hub.title', 'Farm Machinery Rental');
                const village = booking.village || booking.location?.village || booking.location?.mandal || t('common.field_location', 'Field Location');
                const date = booking.bookingDate || booking.date || 'Today';
                const slot = booking.timeSlot || booking.slot || 'Full Day';
                const acres = booking.acres || booking.acreage || '2';
                const crop = booking.targetCrop || booking.crop || 'Field Crop';
                const totalCost = getBookingCost(booking);

                const isPending = !booking.status || booking.status === 'pending';
                const isConfirmed = booking.status === 'confirmed';
                const isWorkFinished = booking.status === 'work_finished';
                const isCompleted = booking.status === 'completed';
                const isDeclined = booking.status === 'rejected' || booking.status === 'declined' || booking.status === 'cancelled';
                const scopeLabel = formatBookingScope(booking, t);
                const specsBadges = formatMachineSpecsList(booking);
                const confirmedWindow = booking.confirmedTimeWindow || booking.scheduledTimeWindow;

                return (
                  <motion.div
                    key={booking.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`bg-white dark:bg-[#070e17] rounded-3xl p-4 sm:p-5 border shadow-sm transition-all duration-300 flex flex-col justify-between group ${isPending
                      ? 'border-amber-300 dark:border-amber-800/80 bg-amber-500/[0.015]'
                      : isConfirmed
                        ? 'border-sky-300 dark:border-sky-800/80'
                        : isWorkFinished
                          ? 'border-indigo-300 dark:border-indigo-700/90 bg-indigo-500/[0.02]'
                          : isCompleted
                            ? 'border-emerald-300 dark:border-emerald-800/80'
                            : 'border-rose-200 dark:border-rose-900/60 bg-rose-500/[0.015]'
                      }`}
                  >
                    <div>
                      {/* High-res Studio Cutout Machinery Image Container */}
                      <div className="relative h-40 sm:h-44 w-full overflow-hidden rounded-2xl bg-slate-50 dark:bg-slate-800/50 mb-3 flex items-center justify-center p-2">
                        <img
                          src={booking.imageUrl || booking.image || getEquipmentFallbackImage(booking.category, equipmentTitle)}
                          alt={equipmentTitle}
                          className="w-full h-full object-cover rounded-xl group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src = getEquipmentFallbackImage(booking.category, equipmentTitle);
                          }}
                        />

                        {/* Top Left Badge: Action Status */}
                        <div className="absolute top-2.5 left-2.5">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase backdrop-blur-md shadow-sm border flex items-center gap-1 ${isCompleted
                            ? 'bg-emerald-600/95 text-white border-emerald-400'
                            : isWorkFinished
                              ? 'bg-indigo-600/95 text-white border-indigo-400'
                              : isDeclined
                                ? 'bg-rose-600/95 text-white border-rose-400'
                                : isConfirmed
                                  ? 'bg-sky-600/95 text-white border-sky-400'
                                  : 'bg-amber-500/95 text-white border-amber-300 animate-pulse'
                            }`}>
                            {(isCompleted || isWorkFinished) && <CheckCircle2 className="w-3 h-3" />}
                            {isConfirmed && <Check className="w-3 h-3 stroke-[2.5]" />}
                            {isDeclined && <X className="w-3 h-3" />}
                            {isPending && <Clock className="w-3 h-3" />}
                            <span>
                              {isPending ? t('provider_hub.pending_action', 'Pending Action') :
                                isConfirmed ? t('provider_hub.confirmed_scheduled', 'Confirmed & Scheduled') :
                                  isWorkFinished ? t('provider_hub.work_finished_collect', 'Work Finished — Collect Pay') :
                                    isCompleted ? t('provider_hub.completed_status', 'Completed & Paid') :
                                      t('provider_hub.declined_tag', 'Declined')}
                            </span>
                          </span>
                        </div>

                        {/* Top Right Voucher Code */}
                        <div className="absolute top-2.5 right-2.5">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-black bg-slate-900/85 text-white backdrop-blur-md shadow-sm">
                            #{booking.id || booking.bookingId}
                          </span>
                        </div>
                      </div>

                      {/* Machine Rented Title */}
                      <h3 className="text-base font-black text-slate-900 dark:text-white leading-tight">
                        {equipmentTitle}
                      </h3>

                      {/* Customer Dossier Card */}
                      <div className="mt-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 font-bold flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-indigo-500" />
                            <span>{t('provider_hub.farmer_label', 'Farmer:')}</span>
                          </span>
                          <strong className="text-slate-900 dark:text-white font-black">{farmerName}</strong>
                        </div>

                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-500 font-bold shrink-0">{t('provider_hub.area_work_label', 'Work Scope:')}</span>
                          <span className="text-slate-800 dark:text-slate-200 font-bold text-right truncate">
                            {scopeLabel} {booking.operation ? `• ${booking.operation}` : ''}
                          </span>
                        </div>

                        {specsBadges.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {specsBadges.slice(0, 4).map((sp, i) => (
                              <span key={i} className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900">
                                {sp}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 font-bold">{t('provider_hub.crop_stage_label', 'Crop / Stage:')}</span>
                          <span className="text-emerald-700 dark:text-emerald-300 font-bold truncate max-w-[170px]">
                            {booking.fieldStatus || crop}
                          </span>
                        </div>

                        {/* Upgrade 5: Assigned Driver Display */}
                        {(booking.assignedDriverName || jobExpensesMap[String(booking.id || booking.bookingId)]?.driverName) && (
                          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800/60">
                            <span className="text-slate-500 font-bold flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 text-amber-500" />
                              <span>{t('provider_hub.driver_assigned', 'Driver Assigned:')}</span>
                            </span>
                            <span className="text-slate-800 dark:text-slate-200 font-bold">
                              {booking.assignedDriverName || jobExpensesMap[String(booking.id || booking.bookingId)]?.driverName}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200/60 dark:border-slate-800 text-slate-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{date} • {String(slot).replace(/^\((.*)\)$/, '$1')}</span>
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            <span className="truncate max-w-[110px]">{village}</span>
                          </span>
                        </div>

                        {confirmedWindow && (
                          <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60 dark:border-slate-800 text-[11px]">
                            <span className="font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{t('provider_hub.confirmed_slot_tag', 'Service Time')}: {confirmedWindow}</span>
                            </span>
                            {isConfirmed && (
                              <button
                                type="button"
                                onClick={() => handleOpenAcceptOrScheduleModal(booking)}
                                className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                {t('provider_hub.adjust_time_btn', 'Adjust Time')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Total Rental Amount Display (Payment System Unlocks ONLY After Finish Work) */}
                      <div className="flex items-center justify-between mt-3 px-1">
                        <div>
                          <p className="text-[10px] uppercase font-bold text-slate-400">
                            {isWorkFinished || isCompleted
                              ? t('provider_hub.final_settlement_amount', 'Final Rental Fare')
                              : t('provider_hub.total_rental_fare', 'Estimated Work Fare')}
                          </p>
                          <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                            ₹{Number(totalCost).toLocaleString('en-IN')}
                          </p>
                        </div>
                        {(isWorkFinished || isCompleted) ? (
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            {t('provider_hub.direct_pay_badge', 'Direct Pay (0% Fee)')}
                          </span>
                        ) : !isDeclined ? (
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            {t('provider_hub.payment_on_finish_only', 'Pay After Finish')}
                          </span>
                        ) : null}
                      </div>

                      {/* Payment Status Badge — Shown STRICTLY After Provider Taps Finish Work */}
                      {(isWorkFinished || isCompleted) && (() => {
                        const bId = String(booking.id || booking.bookingId);
                        const dues = duesMap[bId];
                        const isFullyPaid = isCompleted
                          ? (!dues || dues.balanceDue === 0)
                          : (dues && dues.balanceDue === 0);
                        const hasBalanceDue = dues && dues.balanceDue > 0;

                        return (
                          <div className="mt-2.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold">
                            <span className="text-slate-500 flex items-center gap-1.5">
                              <span>{t('provider_hub.payment_badge', 'Payment:')}</span>
                              <span className={isFullyPaid ? 'text-emerald-600 dark:text-emerald-400 font-black' : hasBalanceDue ? 'text-amber-600 dark:text-amber-400 font-black' : 'text-indigo-600 dark:text-indigo-400 font-black'}>
                                {isFullyPaid
                                  ? `✓ ${t('provider_hub.fully_settled', '100% Paid on Field')}`
                                  : hasBalanceDue
                                  ? `${t('provider_hub.balance_due', 'Due')}: ₹${dues.balanceDue.toLocaleString('en-IN')}`
                                  : booking.farmerPaymentReported
                                  ? `✓ Farmer submitted ${booking.farmerPaymentReported.paymentMode}`
                                  : t('provider_hub.awaiting_payment_collection', 'Ready for Collection (UPI / Cash)')}
                              </span>
                            </span>
                            {hasBalanceDue ? (
                              <button
                                type="button"
                                onClick={() => handleQuickSettleDue(booking)}
                                className="px-2 py-0.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 text-[10px] font-black cursor-pointer transition-colors"
                              >
                                {t('provider_hub.quick_settle_btn', '1-Tap Settle ✓')}
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-medium">
                                {isCompleted ? 'Direct Pay' : '0% Fee'}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Provider Action Buttons (Clean & High Contrast) */}
                    {/* FIX 8: Per-booking action mutex disables button and shows spinner when updating */}
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      {isPending && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={updatingBookingId === (booking.id || booking.bookingId)}
                            onClick={() => handleOpenAcceptOrScheduleModal(booking)}
                            className={`w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer ${updatingBookingId === (booking.id || booking.bookingId) ? 'opacity-50 cursor-not-allowed' : ''
                              }`}
                          >
                            {updatingBookingId === (booking.id || booking.bookingId) ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            )}
                            <span>{t('provider_hub.accept_and_set_time', 'Accept & Set Time')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={updatingBookingId === (booking.id || booking.bookingId)}
                            onClick={() => handleUpdateBookingStatus(booking.id || booking.bookingId, 'rejected')}
                            className={`w-full py-2.5 px-3 rounded-xl border border-rose-300 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer ${updatingBookingId === (booking.id || booking.bookingId) ? 'opacity-50 cursor-not-allowed' : ''
                              }`}
                          >
                            <X className="w-4 h-4" />
                            <span>{t('provider_hub.decline', 'Decline')}</span>
                          </button>
                        </div>
                      )}

                      {isConfirmed && (
                        <div className="space-y-2">
                          {!confirmedWindow && (
                            <button
                              type="button"
                              onClick={() => handleOpenAcceptOrScheduleModal(booking)}
                              className="w-full py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>{t('provider_hub.set_service_time_btn', 'Set Arrival Time (e.g. 2 - 4 PM)')}</span>
                            </button>
                          )}
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={updatingBookingId === (booking.id || booking.bookingId)}
                              onClick={() => handleFinishWorkBooking(booking)}
                              className={`w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer ${updatingBookingId === (booking.id || booking.bookingId) ? 'opacity-50 cursor-not-allowed' : ''
                                }`}
                              title="Tap Finish Work when job is complete on field to open Payment"
                            >
                              {updatingBookingId === (booking.id || booking.bookingId) ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-4 h-4" />
                              )}
                              <span>{t('provider_hub.finish_work_btn', 'Finish Work')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={updatingBookingId === (booking.id || booking.bookingId)}
                              onClick={() => setCancelModalBooking(booking)}
                              className={`w-full py-2.5 px-3 rounded-xl border border-rose-300 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer ${updatingBookingId === (booking.id || booking.bookingId) ? 'opacity-50 cursor-not-allowed' : ''
                                }`}
                            >
                              <X className="w-4 h-4" />
                              <span>{t('provider_hub.cancel_booking', 'Cancel')}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {isWorkFinished && (
                        <button
                          type="button"
                          disabled={updatingBookingId === (booking.id || booking.bookingId)}
                          onClick={() => handleOpenSettlementModal(booking)}
                          className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/20 active:scale-95 transition-all cursor-pointer"
                        >
                          <QrCode className="w-4 h-4" />
                          <span>{t('provider_hub.collect_payment_btn', 'Collect Payment / UPI QR (₹{{cost}})', { cost: totalCost })}</span>
                        </button>
                      )}

                      {isCompleted && (
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-black flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            <span>
                              {(() => {
                                const dues = duesMap[String(booking.id || booking.bookingId)];
                                if (dues && dues.balanceDue > 0) {
                                  return t('provider_hub.completed_with_due', 'Completed (Due: ₹{{due}})', { due: dues.balanceDue.toLocaleString('en-IN') });
                                }
                                return `${t('provider_hub.settled_logged', 'Completed & Paid')} (₹${Number(totalCost).toLocaleString('en-IN')})`;
                              })()}
                            </span>
                          </span>

                          {/* 1-Tap Quick Settle Due Button if any balance is owed */}
                          {(() => {
                            const dues = duesMap[String(booking.id || booking.bookingId)];
                            if (dues && dues.balanceDue > 0) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleQuickSettleDue(booking)}
                                  className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1 shadow-sm active:scale-95 transition-all cursor-pointer"
                                  title="1-Tap Mark Full Balance Paid"
                                >
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  <span>{t('provider_hub.mark_due_paid', 'Mark Due Paid')}</span>
                                </button>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      )}

                      {isDeclined && (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 text-xs font-bold">
                              {booking.status === 'cancelled' ? t('provider_hub.cancelled_tag', 'Cancelled') : t('provider_hub.declined_tag', 'Declined')}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeleteModalBooking(booking)}
                            className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-rose-400 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                            title={t('provider_hub.delete_order_tooltip', 'Delete Order')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {/* Real-World Upgrade 4: 1-Tap Google Maps Plot GPS Navigation */}
                      <button
                        type="button"
                        onClick={() => handleNavigateToPlot(booking)}
                        className="w-full py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        title="Open Google Maps directions to farmer's field"
                      >
                        <Navigation className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>{t('provider_hub.navigate_to_plot', 'Navigate to Plot (GPS)')}</span>
                      </button>

                      {/* Upgrade 7: Emergency Breakdown Status Banner & Button */}
                      {breakdownRecordsMap[String(booking.id || booking.bookingId)] ? (
                        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-[11px] text-rose-800 dark:text-rose-200 flex items-center justify-between">
                          <span className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>{t('provider_hub.breakdown_active_tag', 'Emergency Backup Dispatched')}: {breakdownRecordsMap[String(booking.id || booking.bookingId)].brokenPart} ({breakdownRecordsMap[String(booking.id || booking.bookingId)].remainingAcres} {t('provider_hub.acres_unit', 'Acres')})</span>
                          </span>
                        </div>
                      ) : isConfirmed ? (
                        <button
                          type="button"
                          onClick={() => setBreakdownModalBooking(booking)}
                          className="w-full py-1.5 px-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Wrench className="w-3.5 h-3.5 text-rose-600" />
                          <span>{t('provider_hub.breakdown_report_btn', 'Report Mechanical Breakdown')}</span>
                        </button>
                      ) : null}

                      {/* Real-World Upgrades 2, 3, 5: Quick Billing, Diesel/Driver Cost, & Dues Buttons */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptModalBooking(booking)}
                          className="py-1.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          title="Generate & Share WhatsApp Bill / Receipt"
                        >
                          <Receipt className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Bill</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenExpenseModal(booking)}
                          className="py-1.5 px-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-200 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          title="Log Diesel Liters & Driver Cost to Calculate Pocket Profit"
                        >
                          <Fuel className="w-3.5 h-3.5 text-amber-600" />
                          <span>Fuel/Cost</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenDuesModal(booking)}
                          className={`py-1.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${(() => {
                            const dues = duesMap[String(booking.id || booking.bookingId)];
                            if (dues && dues.balanceDue > 0) {
                              return 'border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200';
                            }
                            return 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200';
                          })()}`}
                          title="Record Advance Paid & Track Pending Balance Dues"
                        >
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>
                            {(() => {
                              const dues = duesMap[String(booking.id || booking.bookingId)];
                              if (dues && dues.balanceDue > 0) return `Due: ₹${dues.balanceDue}`;
                              if (isCompleted) return 'Paid ✓';
                              return 'Dues';
                            })()}
                          </span>
                        </button>
                      </div>

                      {/* Direct Communication Bar: 3 Options (In-App Message, WhatsApp, Call) */}
                      <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => openChatForProviderBooking(booking)}
                          className="flex items-center justify-center gap-1 py-2 px-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                          title={t('provider_hub.in_app_chat_tooltip', 'In-App Direct Chat with Farmer')}
                        >
                          <MessageSquare className="w-3.5 h-3.5 fill-white shrink-0" />
                          <span className="truncate">{t('provider_hub.message_btn', 'Message')}</span>
                        </button>

                        <a
                          href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                            `${t('provider_hub.whatsapp_greeting', 'Hello! Contacting you regarding your machinery booking on AgriShield.')} (${farmerName} - #${booking.id} - ${equipmentTitle})`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-center gap-1 py-2 px-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                          title="WhatsApp"
                        >
                          <span className="text-[12px] leading-none shrink-0">🟢</span>
                          <span className="truncate">WhatsApp</span>
                        </a>

                        <a
                          href={`tel:${cleanPhone}`}
                          className="flex items-center justify-center gap-1 py-2 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs transition-colors"
                          title={t('provider_hub.call_farmer_tooltip', 'Call Farmer')}
                        >
                          <Phone className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span className="truncate">{t('provider_hub.call_btn', 'Call')}</span>
                        </a>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
            </>
          )}

          {/* Workstation Footer Return Button */}
          <div className="pt-4 flex justify-start">
            <button
              type="button"
              onClick={() => switchTab('overview')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs border border-slate-200 dark:border-slate-800 transition-all cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('provider_hub.back_to_overview', 'Back to Hub Overview')}</span>
            </button>
          </div>
        </motion.div>
      )}

      {/* ── DEDICATED PAGE: RENTAL SCHEDULE CALENDAR (Slot Matrix) ── */}
      {activeTab === 'calendar' && (
        <motion.div
          key="calendar-page"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-6"
        >
          {/* Calendar Header Card */}
          <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#070e17] p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-sky-600 dark:text-sky-400 mb-1">
                  <span>{t('provider_hub.provider_badge', 'Provider Hub')}</span>
                  <span>/</span>
                  <span>{t('provider_hub.calendar_tab', 'Rental Calendar')}</span>
                </div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>📅</span>
                  <span>Interactive Machinery Schedule & Slot Matrix</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Visual booking timeline to prevent accidental double-booking during peak agricultural seasons
                </p>
              </div>

              {/* Navigation Controls for 7-Day Window */}
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setCalendarOffsetDays(prev => prev - 7)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Prev 7 Days</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarOffsetDays(0)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${calendarOffsetDays === 0
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                    }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarOffsetDays(prev => prev + 7)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Next 7 Days</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] font-bold">
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>Available / Free</span>
              </span>
              <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <span>Pending Farmer Hire</span>
              </span>
              <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span>Confirmed on Field</span>
              </span>
              <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                <span>Maintenance / Self-Use</span>
              </span>
            </div>
          </div>

          {/* Slot Matrix Table / Grid */}
          <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#070e17] overflow-hidden shadow-sm">
            {cleanFleetList.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-xs">
                No machinery listed in your fleet yet. Add a tractor in the Fleet Hub to view its schedule matrix.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-xs font-black text-slate-700 dark:text-slate-300">
                      <th className="p-4 w-52 min-w-[180px]">Machinery Item</th>
                      {calendarDays.map((day) => (
                        <th
                          key={day.iso}
                          className={`p-3 text-center min-w-[120px] ${day.isToday ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300' : ''
                            }`}
                        >
                          <div className="text-[10px] uppercase font-bold text-slate-400">{day.dayName}</div>
                          <div className="text-sm font-black text-slate-800 dark:text-slate-100">{day.dayNum} {day.monthName}</div>
                          {day.isToday && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-black bg-sky-500 text-white">
                              TODAY
                            </span>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    {cleanFleetList.map((machine) => {
                      return (
                        <tr key={machine.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/30 transition-colors">
                          <td className="p-4 align-top">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0">
                                <img
                                  src={machine.imageUrl || getEquipmentFallbackImage(machine.category, machine.title)}
                                  alt={machine.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-black text-slate-900 dark:text-white truncate max-w-[140px]">
                                  {machine.title}
                                </p>
                                <p className="text-[10px] text-slate-400 font-bold truncate">
                                  {machine.horsepower || machine.category} • ₹{machine.ratePerAcre || machine.hourlyRate}/ac
                                </p>
                              </div>
                            </div>
                          </td>

                          {calendarDays.map((day) => {
                            // Find any active booking on this date for this machine
                            const booking = cleanBookingsList.find((b) => {
                              const bDate = String(b.bookingDate || b.startDate || b.date || '').split('T')[0];
                              const bMachine = b.equipmentId || b.equipment_id;
                              const matchMachine = bMachine ? String(bMachine) === String(machine.id) : true;
                              return matchMachine && bDate === day.iso && ['confirmed', 'in-progress', 'in_progress', 'pending'].includes(b.status || 'pending');
                            });

                            const isBlocked = Boolean(calendarBlocks[`${machine.id}_${day.iso}`]);
                            const blockData = calendarBlocks[`${machine.id}_${day.iso}`];

                            return (
                              <td key={day.iso} className="p-2 align-top text-center border-l border-slate-100 dark:border-slate-800/60">
                                {booking ? (
                                  booking.status === 'pending' ? (
                                    <div
                                      onClick={() => switchTab('orders')}
                                      className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/80 text-amber-800 dark:text-amber-200 text-left space-y-1 cursor-pointer hover:shadow-sm transition-shadow"
                                    >
                                      <div className="flex items-center justify-between">
                                        <span className="text-[9px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">⚡ Pending</span>
                                        <span className="text-[9px] font-mono font-bold">₹{getBookingCost(booking).toLocaleString('en-IN')}</span>
                                      </div>
                                      <p className="font-bold text-[11px] truncate">{booking.farmerName || 'Farmer'}</p>
                                      <p className="text-[10px] text-amber-700/80 dark:text-amber-300/80 truncate">{booking.acres || 2} ac</p>
                                    </div>
                                  ) : (
                                    <div
                                      onClick={() => setReceiptModalBooking(booking)}
                                      className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/80 text-rose-800 dark:text-rose-200 text-left space-y-1 cursor-pointer hover:shadow-sm transition-shadow group"
                                    >
                                      <div className="flex items-center justify-between">
                                        <span className="text-[9px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">🔴 Booked</span>
                                        <span className="text-[9px] font-mono font-bold">₹{getBookingCost(booking).toLocaleString('en-IN')}</span>
                                      </div>
                                      <p className="font-bold text-[11px] truncate">{booking.farmerName || 'Farmer'}</p>
                                      <p className="text-[10px] text-rose-700/80 dark:text-rose-300/80 truncate">{booking.village || 'Field'}</p>
                                    </div>
                                  )
                                ) : isBlocked ? (
                                  <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left space-y-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">🔒 Blocked</span>
                                      <button
                                        type="button"
                                        onClick={() => toggleBlockSlot(machine.id, day.iso)}
                                        className="text-[9px] font-bold text-rose-500 hover:underline cursor-pointer"
                                      >
                                        Unlock
                                      </button>
                                    </div>
                                    <p className="text-[10px] text-slate-600 dark:text-slate-400 font-semibold truncate">
                                      {blockData?.reason || 'Maintenance'}
                                    </p>
                                  </div>
                                ) : (
                                  <div className="p-2 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40 text-left space-y-1.5 group">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[9px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">✨ Free</span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSlotBlockModalData({ machine, dateIso: day.iso, dateStr: `${day.dayNum} ${day.monthName}` });
                                      }}
                                      className="w-full py-1 px-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-sky-400 transition-colors cursor-pointer"
                                    >
                                      + Lock Slot
                                    </button>
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Workstation Footer Return Button */}
          <div className="pt-4 flex justify-start">
            <button
              type="button"
              onClick={() => switchTab('overview')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs border border-slate-200 dark:border-slate-800 transition-all cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('provider_hub.back_to_overview', 'Back to Hub Overview')}</span>
            </button>
          </div>
        </motion.div>
      )}

      {/* ── DEDICATED PAGE 3: EARNINGS & PAYMENT LEDGER ── */}
      {activeTab === 'earnings' && (
        <motion.div
          key="earnings-page"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-6"
        >
          <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#070e17] p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-1">
                  <span>{t('provider_hub.provider_badge', 'Provider Hub')}</span>
                  <span>/</span>
                  <span>{t('provider_hub.earnings_ledger_tab', 'Earnings & Ledger')}</span>
                </div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <IndianRupee className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{t('provider_hub.earnings_title', 'Direct Payout & Settled Ledger')}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('provider_hub.earnings_desc', 'Direct payments received from farmers for completed machinery rentals')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    const rows = (bookingsList || []).filter(Boolean).map(b => {
                      const bid = String(b.id || b.bookingId);
                      const exp = jobExpensesMap[bid] || {};
                      const rev = getBookingCost(b);
                      const hrs = Number(b.acres || 2) || 2;
                      const totExp = Number(exp.totalExpenses || 0);
                      return {
                        id: bid,
                        date: b.bookingDate || b.date || '',
                        machine: b.equipmentTitle || b.title || 'Machinery',
                        farmer: b.farmerName || 'Farmer',
                        hours: hrs,
                        rate: hrs > 0 ? Math.round(rev / hrs) : rev,
                        gross: rev,
                        dieselLiters: exp.dieselLiters || 0,
                        dieselCost: exp.dieselCost || 0,
                        driverWage: exp.driverWage || 0,
                        netProfit: Math.max(0, rev - totExp),
                        status: b.paymentMode || b.status || 'Direct',
                      };
                    });
                    exportProviderFleetLedgerCSV({ bookings: rows, providerName: providerDisplayName });
                  }}
                  className="px-3 py-1.5 rounded-2xl text-xs font-black bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 shadow-xs cursor-pointer transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('provider_hub.export_pnl_csv', 'Export P&L CSV')}</span>
                </button>
                <span className="px-3.5 py-1.5 rounded-2xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>0% Commission (Direct)</span>
                </span>
              </div>
            </div>

            {/* 4 Studio Metric Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t('provider_hub.gross_revenue', 'Gross Revenue')}</p>
                  <DollarSign className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                </div>
                <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">₹{totalEarnings.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-slate-400 mt-1 font-semibold">{completedOrdersCount} field operations total</p>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider">{t('provider_hub.operational_expenses', 'Operating Expenses')}</p>
                  <Fuel className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <p className="text-2xl font-black text-amber-800 dark:text-amber-200 mt-1">₹{totalLoggedExpenses.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1 font-semibold">Diesel fuel & operator wages</p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">{t('provider_hub.net_pocket_profit', 'Net Pocket Profit')}</p>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="text-2xl font-black text-emerald-800 dark:text-emerald-200 mt-1">₹{totalNetPocketProfit.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 font-bold">
                  {totalEarnings > 0 ? `${Math.round((totalNetPocketProfit / totalEarnings) * 100)}% Real Margin` : '100% Retained'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider">{t('provider_hub.balance_due', 'Unpaid Dues (బాకీలు)')}</p>
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                </div>
                <p className="text-2xl font-black text-rose-800 dark:text-rose-200 mt-1">₹{totalPendingDues.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-1 font-bold">
                  {overdueBookingsCount} farmers with balance
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
              <span>
                {t('provider_hub.direct_payments_explanation', 'All equipment rental payments occur directly between you and the farmer (Cash on Field, PhonePe, or Google Pay). AgriShield AI takes 0% commission.')}
              </span>
            </div>
          </div>

          {/* Completed Jobs Feed / History */}
          <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#070e17] p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-500" />
                <span>{t('provider_hub.completed_ops_ledger', 'Completed Operations Ledger')}</span>
              </h3>

              {/* Dues filter toggle */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDuesFilterOnly(false)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    !duesFilterOnly
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  All Orders ({cleanBookingsList.filter(b => b.status === 'completed').length})
                </button>
                <button
                  type="button"
                  onClick={() => setDuesFilterOnly(true)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    duesFilterOnly
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Unpaid Dues Only ({overdueBookingsCount})</span>
                </button>
              </div>
            </div>

            {cleanBookingsList.filter(b => b.status === 'completed').length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 text-xs text-slate-400">
                {t('provider_hub.no_completed_orders', 'No completed orders in the ledger yet. When incoming rental jobs are marked completed, their settled earnings will appear here.')}
              </div>
            ) : (
              <div className="space-y-3">
                {cleanBookingsList
                  .filter(b => b.status === 'completed')
                  .filter(b => {
                    if (!duesFilterOnly) return true;
                    const bId = String(b.id || b.bookingId);
                    const due = duesMap[bId];
                    return due && due.balanceDue > 0;
                  })
                  .map((b) => {
                    const bId = String(b.id || b.bookingId);
                    const totalCost = getBookingCost(b);
                    const exp = jobExpensesMap[bId];
                    const dues = duesMap[bId] || { total: totalCost, advancePaid: totalCost, balanceDue: 0 };
                    const hasDues = dues.balanceDue > 0;

                    return (
                      <div
                        key={b.id || b.bookingId}
                        className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="flex items-start sm:items-center gap-3">
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
                            <img
                              src={b.imageUrl || getEquipmentFallbackImage(b.category, b.equipmentTitle || b.title)}
                              alt={b.equipmentTitle || b.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-black text-slate-900 dark:text-white">
                                {b.equipmentTitle || b.title || 'Machinery'}
                              </p>
                              {hasDues ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                                  ₹{dues.balanceDue.toLocaleString('en-IN')} Due
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300">
                                  100% Settled
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {t('provider_hub.farmer_label', 'Farmer:')} <strong>{b.farmerName || 'Farmer'}</strong> • {b.acres || 2} {t('common.acres', 'Acres')} • {b.village || 'Field'} • {b.bookingDate || 'Recent'}
                            </p>
                            {exp ? (
                              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-1">
                                ⛽ Diesel: {exp.dieselLiters}L (₹{exp.dieselCost}) • 👨‍✈️ Driver: ₹{exp.driverWage} • 💰 Net Profit: ₹{exp.netProfit.toLocaleString('en-IN')}
                              </p>
                            ) : (
                              <p className="text-[10px] text-slate-400 mt-1 italic">
                                No operational diesel/driver expenses logged yet.
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Actions & Financial Badges */}
                        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 border-t md:border-t-0 pt-3 md:pt-0 border-slate-200 dark:border-slate-800">
                          <div className="text-right mr-2">
                            <span className="text-[10px] text-slate-400 font-bold block uppercase">Gross Fee</span>
                            <span className="text-sm font-black text-slate-900 dark:text-white">
                              ₹{totalCost.toLocaleString('en-IN')}
                            </span>
                          </div>

                          {/* Action 1: Digital Bill Receipt */}
                          <button
                            type="button"
                            onClick={() => setReceiptModalBooking(b)}
                            className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            title="View & Share Digital Receipt"
                          >
                            <Receipt className="w-3.5 h-3.5 text-indigo-500" />
                            <span>Bill</span>
                          </button>

                          {/* Action 2: Log Diesel & Driver Expenses */}
                          <button
                            type="button"
                            onClick={() => handleOpenExpenseModal(b)}
                            className="px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-200 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            title="Log Fuel & Driver Expenses"
                          >
                            <Fuel className="w-3.5 h-3.5 text-amber-600" />
                            <span>Expenses</span>
                          </button>

                          {/* 1-Tap Quick Settle in Earnings */}
                          {hasDues && (
                            <button
                              type="button"
                              onClick={() => handleQuickSettleDue(b)}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-xs active:scale-95"
                              title="1-Tap Mark Full Balance Paid"
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                              <span>Mark Paid</span>
                            </button>
                          )}

                          {/* Action 3: Advance & Balance Dues */}
                          <button
                            type="button"
                            onClick={() => handleOpenDuesModal(b)}
                            className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                              hasDues
                                ? 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 hover:bg-rose-100'
                                : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100'
                            }`}
                            title="Update Advance Paid & Balance Dues"
                          >
                            <AlertCircle className={`w-3.5 h-3.5 ${hasDues ? 'text-rose-600' : 'text-emerald-600'}`} />
                            <span>{hasDues ? `Due: ₹${dues.balanceDue}` : 'Settled ✓'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Workstation Footer Return Button */}
          <div className="pt-4 flex justify-start">
            <button
              type="button"
              onClick={() => switchTab('overview')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs border border-slate-200 dark:border-slate-800 transition-all cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('provider_hub.back_to_overview', 'Back to Hub Overview')}</span>
            </button>
          </div>
        </motion.div>
      )}



      {/* ── JOB COMPLETION & PAYMENT SETTLEMENT MODAL ── */}
      {/* ── ACCEPT & SET SERVICE TIME WINDOW MODAL (E.G. 2:00 PM - 4:00 PM) ── */}
      {acceptTimeModalBooking && (() => {
        const bId = String(acceptTimeModalBooking.id || acceptTimeModalBooking.bookingId || 'BK-1');
        const previewWindow = formatTimeWindow(acceptStartTime, acceptEndTime);
        const isPendingAccept = !acceptTimeModalBooking.status || acceptTimeModalBooking.status === 'pending';
        const applyQuickDuration = (hours) => {
          if (!acceptStartTime) return;
          const [h, m] = acceptStartTime.split(':').map(n => parseInt(n, 10) || 0);
          const endH = Math.min(23, h + hours);
          setAcceptEndTime(`${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
        };
        return (
          <div className="fixed inset-0 z-[115] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                      {isPendingAccept
                        ? t('provider_hub.accept_set_time_title', 'Accept & Set Arrival Time')
                        : t('provider_hub.adjust_service_time_title', 'Adjust Service Time Window')}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      #{bId} • {acceptTimeModalBooking.farmerName || 'Farmer'} ({formatBookingScope(acceptTimeModalBooking, t)})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAcceptTimeModalBooking(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmAcceptWithSchedule} className="p-5 space-y-4 text-xs">
                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 space-y-1">
                  <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300 block">
                    {t('provider_hub.farmer_requested_slot_hdr', 'Farmer Requested Slot')}
                  </span>
                  <p className="font-black text-slate-900 dark:text-white">
                    {acceptTimeModalBooking.bookingDate || acceptTimeModalBooking.date} • {acceptTimeModalBooking.timeSlot || acceptTimeModalBooking.slot}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      {t('provider_hub.start_time_label', 'Arrival / Start Time *')}
                    </label>
                    <input
                      type="time"
                      required
                      value={acceptStartTime}
                      onChange={(e) => setAcceptStartTime(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-black text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      {t('provider_hub.end_time_label', 'Finish / End Time *')}
                    </label>
                    <input
                      type="time"
                      required
                      value={acceptEndTime}
                      onChange={(e) => setAcceptEndTime(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-black text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-slate-400 mr-1">{t('provider_hub.quick_duration', 'Quick Span:')}</span>
                  {[2, 3, 4].map((hrs) => (
                    <button
                      key={hrs}
                      type="button"
                      onClick={() => applyQuickDuration(hrs)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-100 dark:bg-slate-800 dark:hover:bg-emerald-950 text-slate-700 dark:text-slate-300 font-bold text-[10px] cursor-pointer"
                    >
                      +{hrs} hrs
                    </button>
                  ))}
                  {previewWindow && (
                    <span className="ml-auto px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black text-[11px]">
                      ⏰ {previewWindow}
                    </span>
                  )}
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {t('provider_hub.operator_name_optional', 'Assign Driver / Pilot (Optional)')}
                  </label>
                  <input
                    type="text"
                    value={acceptOperatorName}
                    onChange={(e) => setAcceptOperatorName(e.target.value)}
                    placeholder={t('provider_hub.operator_name_placeholder', 'e.g. Ramesh Kumar (Operator)')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAcceptTimeModalBooking(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={updatingBookingId === bId || isSavingSchedule}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    {isPendingAccept
                      ? t('provider_hub.confirm_booking_time_btn', 'Confirm & Notify Farmer')
                      : t('provider_hub.save_time_window_btn', 'Update Service Time')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {settlementModalBooking && (() => {
        const bId = String(settlementModalBooking.id || settlementModalBooking.bookingId || 'BK-1');
        const totalCost = getBookingCost(settlementModalBooking);
        const providerName = encodeURIComponent(user?.name || user?.username || 'AgriShield Machinery Hub');
        const upiString = `upi://pay?pa=${encodeURIComponent(providerUpiId)}&pn=${providerName}&am=${settlementAmount}&tn=${encodeURIComponent(`AgriShield Rental #${bId}`)}&cu=INR`;
        const calculatedBalanceDue = settlementMode === 'partial' ? Math.max(0, totalCost - Number(settlementAdvance || 0)) : 0;

        return (
          <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
              {/* Header */}
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      {t('provider_hub.settlement_modal_title', 'Work Finished — Collect Field Payment')}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('provider_hub.official_voucher', 'Booking #')}{bId} • {settlementModalBooking.farmerName || 'Farmer'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSettlementModalBooking(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                {/* Job Finished Summary Banner */}
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-black text-slate-900 dark:text-white text-sm">
                        {settlementModalBooking.equipmentTitle || settlementModalBooking.title || 'Agricultural Machinery'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatBookingScope(settlementModalBooking, t)} • {settlementModalBooking.village || 'Field Sector'}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">{t('provider_hub.total_agreed', 'Payable Amount')}</span>
                      <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">₹{totalCost.toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>{t('provider_hub.settlement_unlocked_label', 'Work Finished Status:')}</span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full font-black text-[10px] bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      {settlementModalBooking.farmerPaymentReported
                        ? `✓ Farmer Submitted (${settlementModalBooking.farmerPaymentReported.paymentMode})`
                        : t('provider_hub.ready_to_collect_pill', '✓ Work Completed — 0% Commission')}
                    </span>
                  </div>
                </div>

                {/* Select Settlement Payment Mode (3 Options) */}
                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-800 dark:text-slate-200 block">
                    {t('provider_hub.choose_settlement_method', 'Select Field Settlement Method:')}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {/* Mode 1: Cash */}
                    <button
                      type="button"
                      onClick={() => { setSettlementMode('cash'); setSettlementAmount(totalCost); }}
                      className={`p-3 rounded-2xl border text-center transition-all cursor-pointer relative ${
                        settlementMode === 'cash'
                          ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-500 text-emerald-900 dark:text-emerald-100 ring-2 ring-emerald-500/20 font-black shadow-xs'
                          : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100/80'
                      }`}
                    >
                      <Banknote className="w-6 h-6 mx-auto mb-1.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-xs block font-bold leading-tight">{t('provider_hub.settle_mode_cash', 'Cash on Field')}</span>
                      <span className="text-[9px] block text-slate-400 font-medium mt-0.5">{t('provider_hub.settle_cash_sub', 'Paper Notes')}</span>
                    </button>

                    {/* Mode 2: UPI QR Code */}
                    <button
                      type="button"
                      onClick={() => { setSettlementMode('upi'); setSettlementAmount(totalCost); }}
                      className={`p-3 rounded-2xl border text-center transition-all cursor-pointer relative ${
                        settlementMode === 'upi'
                          ? 'bg-indigo-50 dark:bg-indigo-950/70 border-indigo-500 text-indigo-900 dark:text-indigo-100 ring-2 ring-indigo-500/20 font-black shadow-xs'
                          : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100/80'
                      }`}
                    >
                      <QrCode className="w-6 h-6 mx-auto mb-1.5 text-indigo-600 dark:text-indigo-400" />
                      <span className="text-xs block font-bold leading-tight">{t('provider_hub.settle_mode_upi', 'UPI QR Code')}</span>
                      <span className="text-[9px] block text-slate-400 font-medium mt-0.5">{t('provider_hub.settle_upi_sub', 'PhonePe / GPay')}</span>
                    </button>

                    {/* Mode 3: Partial Advance + Dues */}
                    <button
                      type="button"
                      onClick={() => { setSettlementMode('partial'); setSettlementAdvance(Math.round(totalCost * 0.5)); }}
                      className={`p-3 rounded-2xl border text-center transition-all cursor-pointer relative ${
                        settlementMode === 'partial'
                          ? 'bg-amber-50 dark:bg-amber-950/70 border-amber-500 text-amber-900 dark:text-amber-100 ring-2 ring-amber-500/20 font-black shadow-xs'
                          : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100/80'
                      }`}
                    >
                      <Scale className="w-6 h-6 mx-auto mb-1.5 text-amber-600 dark:text-amber-400" />
                      <span className="text-xs block font-bold leading-tight">{t('provider_hub.settle_mode_partial', 'Partial + Due')}</span>
                      <span className="text-[9px] block text-slate-400 font-medium mt-0.5">{t('provider_hub.settle_partial_sub', 'Khata Record')}</span>
                    </button>
                  </div>
                </div>

                {/* Option 1 Detail: Cash on Field */}
                {settlementMode === 'cash' && (
                  <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
                    <div className="flex items-center gap-2">
                      <Banknote className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div>
                        <h4 className="font-black text-slate-900 dark:text-white text-xs">
                          {t('provider_hub.cash_settlement_title', 'Confirm Cash Collected in Hand')}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('provider_hub.cash_settlement_desc', 'Verify physical paper currency received from farmer before completing service.')}
                        </p>
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                        {t('provider_hub.cash_amount_received', 'Amount Received (₹)')}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max={totalCost * 2}
                        value={settlementAmount}
                        onChange={(e) => setSettlementAmount(Number(e.target.value) || 0)}
                        className="w-full px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-black text-sm"
                      />
                    </div>
                  </div>
                )}

                {/* Option 2 Detail: Dynamic UPI QR Code */}
                {settlementMode === 'upi' && (
                  <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-slate-900/80 border border-indigo-200 dark:border-indigo-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <QrCode className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <h4 className="font-black text-slate-900 dark:text-white text-xs">
                          {t('provider_hub.upi_qr_live', 'Live UPI Settlement QR')}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => playSmartSoundboxChime(settlementAmount)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-extrabold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                        title="Simulate 4-tone Smart Speaker soundbox chime"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>{t('provider_hub.test_soundbox_btn', 'Soundbox Chime')}</span>
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-4 bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                      <div className="p-2.5 bg-white rounded-xl shadow-xs border border-slate-100 shrink-0">
                        <QRCodeSVG
                          value={upiString}
                          size={130}
                          level="M"
                          includeMargin={false}
                        />
                      </div>
                      <div className="space-y-2 w-full text-center sm:text-left">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">{t('provider_hub.upi_vpa_label', 'Provider UPI ID / VPA')}</span>
                          <span className="font-mono font-black text-xs text-indigo-600 dark:text-indigo-400 break-all">{providerUpiId}</span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">{t('provider_hub.amount_to_receive', 'Amount to Scan')}</span>
                          <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">₹{settlementAmount.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1 justify-center sm:justify-start">
                          <a
                            href={upiString}
                            className="px-2 py-1 rounded-md bg-purple-600 hover:bg-purple-700 text-white font-black text-[10px] inline-flex items-center gap-1 shadow-xs"
                          >
                            <span>PhonePe</span>
                          </a>
                          <a
                            href={upiString}
                            className="px-2 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-black text-[10px] inline-flex items-center gap-1 shadow-xs"
                          >
                            <span>GPay</span>
                          </a>
                          <a
                            href={upiString}
                            className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-black text-[10px] inline-flex items-center gap-1 shadow-xs"
                          >
                            <span>Paytm</span>
                          </a>
                          <a
                            href={upiString}
                            className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] inline-flex items-center gap-1 shadow-xs"
                          >
                            <span>BHIM</span>
                          </a>
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/40 border border-indigo-200/60 dark:border-indigo-900/60 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={settlementUpiVerified}
                        onChange={(e) => setSettlementUpiVerified(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                      />
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        {t('provider_hub.confirm_upi_received', 'I confirmed payment credited to my bank / UPI app')}
                      </span>
                    </label>
                  </div>
                )}

                {/* Option 3 Detail: Partial Advance + Balance Due */}
                {settlementMode === 'partial' && (
                  <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3">
                    <div className="flex items-center gap-2">
                      <Scale className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <div>
                        <h4 className="font-black text-slate-900 dark:text-white text-xs">
                          {t('provider_hub.partial_settlement_title', 'Record Advance & Carry Forward Balance')}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t('provider_hub.partial_settlement_desc', 'Remaining balance will be tracked in Farm Khata and the provider ledger.')}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          {t('provider_hub.advance_received_label', 'Advance Paid (₹)')}
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={totalCost}
                          value={settlementAdvance}
                          onChange={(e) => setSettlementAdvance(Math.max(0, Math.min(totalCost, Number(e.target.value) || 0)))}
                          className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-black text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          {t('provider_hub.balance_due_label', 'Balance Due (₹)')}
                        </label>
                        <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-black text-sm">
                          ₹{calculatedBalanceDue.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setSettlementModalBooking(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
                >
                  {t('common.cancel', 'Cancel')}
                </button>

                <button
                  type="button"
                  disabled={updatingBookingId === bId || (settlementMode === 'upi' && !settlementUpiVerified)}
                  onClick={() => handleConfirmJobSettlement(settlementModalBooking, settlementMode, settlementAmount, settlementAdvance)}
                  className={`px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-2 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer ${
                    (updatingBookingId === bId || (settlementMode === 'upi' && !settlementUpiVerified)) ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  {updatingBookingId === bId ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{t('provider_hub.confirm_settlement_btn', 'Confirm Settlement & Complete Service')}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── DIGITAL RENTAL BILL & RECEIPT MODAL ── */}
      {receiptModalBooking && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t('provider_hub.bill_modal_title', 'Machinery Rental Bill & Receipt')}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {t('provider_hub.official_voucher', 'Official Voucher #')}{receiptModalBooking.id || receiptModalBooking.bookingId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModalBooking(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Bill Voucher Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Printable Voucher Paper Card */}
              <div id="agrishield-rental-invoice" className="p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-4">
                {/* Voucher Branding Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Truck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <div>
                      <span className="font-black text-slate-900 dark:text-white text-sm tracking-tight block">
                        {t('provider_hub.farm_mechanization_network', 'AGRISHIELD FARM MECHANIZATION')}
                      </span>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                        {t('provider_hub.verified_rental_network', 'Verified Machinery Rental Network')}
                      </span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                    {receiptModalBooking.status === 'completed'
                      ? t('provider_hub.paid_invoice_badge', 'PAID INVOICE')
                      : t('provider_hub.booking_receipt_badge', 'BOOKING RECEIPT')}
                  </span>
                </div>

                {/* Farmer & Provider Dual Column */}
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">{t('provider_hub.farmer_recipient_hdr', 'FARMER RECIPIENT')}</span>
                    <p className="font-black text-slate-900 dark:text-white">{receiptModalBooking.farmerName || 'Registered Farmer'}</p>
                    <p className="text-[11px] text-slate-500">{receiptModalBooking.village || 'Field Sector'}, {receiptModalBooking.mandal || 'Andhra Pradesh'}</p>
                    <p className="text-[10px] font-mono text-slate-400 mt-0.5">{receiptModalBooking.farmerPhone || receiptModalBooking.phone || 'Direct Field Dispatch'}</p>
                  </div>
                  <div className="border-l border-slate-100 dark:border-slate-700/60 pl-3">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">{t('provider_hub.issued_by_provider_hdr', 'ISSUED BY PROVIDER')}</span>
                    <p className="font-black text-slate-900 dark:text-white">{user?.name || user?.username || 'Verified Machinery Hub'}</p>
                    <p className="text-[11px] text-slate-500">{userLocation.village || 'Local Hub'}, {userLocation.district || 'Andhra Pradesh'}</p>
                    <p className="text-[10px] font-mono text-slate-400 mt-0.5">{user?.phone || 'Field Dispatch'}</p>
                  </div>
                </div>

                {/* Machinery & Job Details */}
                <div className="space-y-2">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">{t('provider_hub.job_breakdown_hdr', 'JOB BREAKDOWN')}</span>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <div>
                        <span className="font-black text-slate-900 dark:text-white block">
                          {receiptModalBooking.equipmentTitle || receiptModalBooking.title || 'Agricultural Tractor'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {receiptModalBooking.category || 'Machinery'} • {formatBookingScope(receiptModalBooking, t)} • {receiptModalBooking.confirmedTimeWindow || receiptModalBooking.bookingDate || 'Scheduled'}
                        </span>
                      </div>
                      <span className="font-black text-slate-900 dark:text-white">
                        ₹{getBookingCost(receiptModalBooking).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60 flex justify-between items-center text-[11px]">
                      <span className="text-slate-500">{t('provider_hub.advance_paid_label', 'Advance Paid:')}</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        ₹{((duesMap[String(receiptModalBooking.id || receiptModalBooking.bookingId)]?.advancePaid !== undefined) 
                          ? duesMap[String(receiptModalBooking.id || receiptModalBooking.bookingId)].advancePaid 
                          : getBookingCost(receiptModalBooking)).toLocaleString('en-IN')}
                      </span>
                    </div>

                    {duesMap[String(receiptModalBooking.id || receiptModalBooking.bookingId)]?.balanceDue > 0 && (
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-rose-500 font-bold">{t('provider_hub.balance_due_label', 'Balance Due:')}</span>
                        <span className="font-black text-rose-600 dark:text-rose-400">
                          ₹{duesMap[String(receiptModalBooking.id || receiptModalBooking.bookingId)].balanceDue.toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Total Paid Badge */}
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300 block">{t('provider_hub.total_settlement_hdr', 'TOTAL RENTAL SETTLEMENT')}</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400">{t('provider_hub.direct_settlement_sub', 'Direct cash on field / UPI payment (0% commission)')}</span>
                  </div>
                  <span className="text-xl font-black text-emerald-700 dark:text-emerald-300 font-mono">
                    ₹{getBookingCost(receiptModalBooking).toLocaleString('en-IN')}
                  </span>
                </div>

                {/* Payment Mode Stamp Badge */}
                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('provider_hub.settlement_mode_label', 'Settlement Mode')}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                    <span>{String(receiptModalBooking.paymentMode || duesMap[String(receiptModalBooking.id || receiptModalBooking.bookingId)]?.paymentMode || '').includes('UPI') ? '📱' : '💵'}</span>
                    <span>{receiptModalBooking.paymentMode || duesMap[String(receiptModalBooking.id || receiptModalBooking.bookingId)]?.paymentMode || t('provider_hub.paid_cash_field', 'Paid by Cash on Field')}</span>
                  </span>
                </div>

                {/* Upgrade 1: Dynamic UPI QR Code on Bill Voucher (PhonePe / GPay / Paytm / BHIM) */}
                {(() => {
                  const bId = String(receiptModalBooking.id || receiptModalBooking.bookingId || 'BK-1');
                  const dues = duesMap[bId];
                  const payableAmount = (dues && dues.balanceDue > 0) ? dues.balanceDue : getBookingCost(receiptModalBooking);
                  const providerName = encodeURIComponent(user?.name || user?.username || 'AgriShield Machinery Hub');
                  const upiString = `upi://pay?pa=${encodeURIComponent(providerUpiId)}&pn=${providerName}&am=${payableAmount}&tn=${encodeURIComponent(`AgriShield Rental #${bId}`)}&cu=INR`;

                  return (
                    <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50/90 via-white to-purple-50/70 dark:from-slate-900 dark:via-slate-800/90 dark:to-indigo-950/50 border border-indigo-200/90 dark:border-indigo-900/60 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                            <QrCode className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="font-black text-slate-900 dark:text-white text-xs block">
                              {t('provider_hub.upi_settlement_title', 'Direct UPI Settlement (0% Commission)')}
                            </span>
                            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">
                              {t('provider_hub.upi_settlement_desc', 'Instant direct bank payment via PhonePe, Google Pay, Paytm or BHIM.')}
                            </span>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                          {t('provider_hub.zero_commission_tag', '0% Fee')}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-4 bg-white dark:bg-slate-900/90 p-3.5 rounded-xl border border-indigo-100 dark:border-slate-700/60">
                        {/* High-res Crisp QR Code */}
                        <div className="p-2 bg-white rounded-xl shadow-sm border border-slate-200 shrink-0">
                          <QRCodeSVG
                            value={upiString}
                            size={120}
                            level="M"
                            includeMargin={false}
                          />
                        </div>

                        {/* QR Details & Direct Mobile Action */}
                        <div className="flex-1 space-y-2 text-center sm:text-left w-full">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              {t('provider_hub.provider_upi_id', 'Provider UPI ID')}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditingUpi) {
                                  if (customUpiInput.trim()) {
                                    const nextUpi = customUpiInput.trim();
                                    setProviderUpiId(nextUpi);
                                    try { localStorage.setItem('agrishield_provider_upi_id', nextUpi); } catch (_) {}
                                    syncProviderOperationsToCloud({ providerUpiId: nextUpi });
                                  }
                                  setIsEditingUpi(false);
                                } else {
                                  setCustomUpiInput(providerUpiId);
                                  setIsEditingUpi(true);
                                }
                              }}
                              className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{isEditingUpi ? t('provider_hub.save_upi_id', 'Save UPI') : t('provider_hub.edit_upi_id', 'Edit UPI ID')}</span>
                            </button>
                          </div>

                          {isEditingUpi ? (
                            <input
                              type="text"
                              value={customUpiInput}
                              onChange={(e) => setCustomUpiInput(e.target.value)}
                              placeholder="e.g. 9876543210@upi"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold"
                            />
                          ) : (
                            <div className="flex items-center justify-between sm:justify-start gap-2 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-200/60 dark:border-slate-700">
                              <span className="text-xs font-mono font-black text-slate-800 dark:text-slate-200 truncate">
                                {providerUpiId}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (navigator?.clipboard) {
                                    navigator.clipboard.writeText(providerUpiId);
                                    toast.success(t('provider_hub.upi_copied', 'UPI ID copied to clipboard!'));
                                  }
                                }}
                                className="text-slate-400 hover:text-indigo-600 transition-colors p-0.5 cursor-pointer"
                                title="Copy UPI ID"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {/* Direct Mobile App Redirect Button */}
                          <a
                            href={upiString}
                            className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold shadow-sm transition-all active:scale-95 cursor-pointer text-center"
                          >
                            <QrCode className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('provider_hub.open_upi_app', 'Open UPI App (Mobile Pay)')} (₹{payableAmount.toLocaleString('en-IN')})</span>
                          </a>

                          <div className="flex items-center justify-center sm:justify-start gap-1.5 text-[9px] text-slate-400 font-bold">
                            <span>PhonePe</span> • <span>Google Pay</span> • <span>Paytm</span> • <span>BHIM</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Upgrade 8: Before & After Field Work Photo Verification Proof */}
                {(() => {
                  const bId = String(receiptModalBooking.id || receiptModalBooking.bookingId || 'BK-1');
                  const proof = workPhotoProofMap[bId] || {};

                  return (
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="font-black text-slate-900 dark:text-white text-[11px]">
                            {t('provider_hub.photo_proof_title', 'Field Work Photo Verification Proof')}
                          </span>
                        </div>
                        <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          {t('provider_hub.geo_authenticated', 'Verified Field Geo-Stamp')}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        {/* Before Work Photo */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-500 block truncate">
                            {t('provider_hub.before_work_photo', 'Before Work (Unplowed)')}
                          </span>
                          <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 aspect-video flex items-center justify-center group">
                            <img
                              src={proof.before || "https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=400&auto=format&fit=crop&q=80"}
                              alt="Before Work"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <label className="text-[10px] font-bold text-white bg-black/60 px-2 py-1 rounded-lg cursor-pointer">
                                {t('provider_hub.upload_photo', 'Upload Photo')}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => handleUploadPhotoProof(bId, 'before', e)}
                                />
                              </label>
                            </div>
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[8px] font-mono bg-black/70 text-white">
                              GPS: {receiptModalBooking.village || 'Field'} • {receiptModalBooking.bookingDate || 'Scheduled'}
                            </span>
                          </div>
                        </div>

                        {/* After Work Photo */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-500 block truncate">
                            {t('provider_hub.after_work_photo', 'After Work (Completed)')}
                          </span>
                          <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 aspect-video flex items-center justify-center group">
                            <img
                              src={proof.after || "https://images.unsplash.com/photo-1592982537447-7440770cbfc9?w=400&auto=format&fit=crop&q=80"}
                              alt="After Work"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <label className="text-[10px] font-bold text-white bg-black/60 px-2 py-1 rounded-lg cursor-pointer">
                                {t('provider_hub.upload_photo', 'Upload Photo')}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => handleUploadPhotoProof(bId, 'after', e)}
                                />
                              </label>
                            </div>
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[8px] font-mono bg-black/70 text-emerald-300">
                              ✓ Completed • {new Date().toLocaleDateString('en-IN')}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Digital Stamp Seal */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-[10px] text-slate-400 font-mono">
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t('provider_hub.digitally_authenticated', 'Digitally Authenticated by AgriShield Hub')}</span>
                  </div>
                  <span>{new Date().toLocaleDateString('en-IN')}</span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#070e17] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setReceiptModalBooking(null)}
                className="px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {t('provider_hub.close_btn', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => {
                  window.print();
                }}
                className="px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                <span>{t('provider_hub.print_receipt_btn', 'Print Receipt')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleShareReceiptWhatsApp(receiptModalBooking)}
                className="px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-emerald-600/25 transition-transform active:scale-95 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>{t('provider_hub.share_whatsapp_bill', 'Share Bill on WhatsApp')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DIESEL & OPERATOR EXPENSE LOGGER MODAL ── */}
      {expenseModalBooking && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                  <Fuel className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t('provider_hub.log_expenses_title', 'Log Diesel & Driver Expenses')}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {t('provider_hub.calculate_profit_sub', 'Calculate real net profit for {{title}}', { title: expenseModalBooking.equipmentTitle || 'Rental Job' })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpenseModalBooking(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveJobExpenses} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex justify-between items-center">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t('provider_hub.gross_rental_fee', 'Gross Rental Fee')}</span>
                  <span className="text-base font-black text-slate-900 dark:text-white">
                    ₹{getBookingCost(expenseModalBooking).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t('provider_hub.field_area_label', 'Field Area')}</span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {expenseModalBooking.acres || 2} {t('provider_hub.acres_unit', 'Acres')} ({expenseModalBooking.farmerName || 'Farmer'})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                    {t('provider_hub.diesel_liters', 'Diesel Consumed (Liters)')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={dieselLitersInput}
                    onChange={(e) => setDieselLitersInput(e.target.value)}
                    placeholder="e.g. 15"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                    {t('provider_hub.diesel_price_per_l', 'Diesel Rate (₹/L)')}
                  </label>
                  <input
                    type="number"
                    value={dieselPriceInput}
                    onChange={(e) => setDieselPriceInput(e.target.value)}
                    placeholder="94"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                    {t('provider_hub.assign_driver_label', 'Assigned Driver / Operator')}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={driverNameInput}
                      onChange={(e) => setDriverNameInput(e.target.value)}
                      placeholder={t('provider_hub.driver_name_placeholder', 'e.g. Rama Rao')}
                      className="w-full px-3 py-2 pr-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                      <VoiceInputButton size="sm" onTranscript={(txt) => setDriverNameInput(txt)} />
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                    {t('common.phone', 'Driver Phone')}
                  </label>
                  <input
                    type="tel"
                    value={driverPhoneInput}
                    onChange={(e) => setDriverPhoneInput(e.target.value)}
                    placeholder={t('provider_hub.driver_phone_placeholder', 'e.g. +91 9876543210')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                    {t('provider_hub.driver_wage', 'Driver Wage / Bata (₹)')}
                  </label>
                  <input
                    type="number"
                    value={driverWageInput}
                    onChange={(e) => setDriverWageInput(e.target.value)}
                    placeholder="700"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                    {t('provider_hub.misc_expense', 'Misc (Grease/Tolls) (₹)')}
                  </label>
                  <input
                    type="number"
                    value={miscExpenseInput}
                    onChange={(e) => setMiscExpenseInput(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                  />
                </div>
              </div>

              {/* Upgrade 9: Anti-Theft Diesel Consumption Benchmark Standard */}
              {(() => {
                const acresNum = parseFloat(expenseModalBooking.acres || 2) || 2;
                const litersNum = parseFloat(dieselLitersInput) || 0;
                const lPerAcre = acresNum > 0 ? (litersNum / acresNum).toFixed(1) : 0;
                const isHighFuelConsumption = litersNum > 0 && lPerAcre > 5.2;

                return (
                  <div className={`p-3 rounded-2xl border text-xs space-y-1 ${
                    isHighFuelConsumption
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                      : 'bg-indigo-50/60 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900 text-indigo-950 dark:text-indigo-200'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold flex items-center gap-1.5">
                        <Fuel className="w-3.5 h-3.5" />
                        <span>{t('provider_hub.diesel_benchmark_title', 'Fuel Consumption & Anti-Theft Benchmark')}</span>
                      </span>
                      <span className="text-[10px] font-mono font-bold bg-white/70 dark:bg-slate-900/70 px-2 py-0.5 rounded-md">
                        {lPerAcre} L/Acre
                      </span>
                    </div>
                    <p className="text-[10px] leading-relaxed">
                      {isHighFuelConsumption
                        ? t('provider_hub.fuel_alarm_high', '⚠️ Fuel Alert: {{rate}} L/Acre exceeds benchmark ({{norm}} L/Acre). Check idling, leakage or fuel theft.', { rate: lPerAcre, norm: '3.5 - 5.2' })
                        : t('provider_hub.fuel_alarm_normal', '✓ Fuel Efficiency Optimal: {{rate}} L/Acre (Within standard benchmark {{norm}} L/Acre).', { rate: lPerAcre, norm: '3.5 - 5.2' })
                      }
                    </p>
                  </div>
                );
              })()}

              {/* Live Net Profit Preview Box */}
              {(() => {
                const liters = parseFloat(dieselLitersInput) || 0;
                const pricePerL = parseFloat(dieselPriceInput) || 94;
                const fuelTotal = Math.round(liters * pricePerL);
                const wage = parseFloat(driverWageInput) || 0;
                const misc = parseFloat(miscExpenseInput) || 0;
                const expTotal = fuelTotal + wage + misc;
                const gross = getBookingCost(expenseModalBooking);
                const net = Math.max(0, gross - expTotal);
                const margin = gross > 0 ? Math.round((net / gross) * 100) : 0;

                return (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500">{t('provider_hub.total_operating_expenses', 'Total Operating Expenses:')}</span>
                      <span className="font-bold text-rose-600 dark:text-rose-400">-₹{expTotal.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between items-center pt-1.5 border-t border-emerald-200/80 dark:border-emerald-800/60">
                      <div>
                        <span className="font-black text-emerald-900 dark:text-emerald-200 block text-xs">{t('provider_hub.estimated_net_profit', 'Estimated Net Pocket Profit:')}</span>
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">{margin}% {t('provider_hub.operating_margin', 'Operating Margin')}</span>
                      </div>
                      <span className="text-lg font-black text-emerald-700 dark:text-emerald-300 font-mono">
                        ₹{net.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalBooking(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {t('provider_hub.cancel_modal_btn', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black flex items-center gap-1.5 shadow-md shadow-amber-600/30 transition-transform active:scale-95 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{t('provider_hub.save_expenses_btn', 'Save Expenses & Profit')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── ADVANCE & BALANCE DUES MODAL (Udhari Tracker) ── */}
      {duesModalBooking && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t('provider_hub.dues_modal_title', 'Advance Payment & Dues Tracker')}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {t('provider_hub.dues_modal_sub', 'Record cash collected vs pending balance for #{{id}}', { id: duesModalBooking.id || duesModalBooking.bookingId })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDuesModalBooking(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDues} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex justify-between items-center">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t('provider_hub.total_agreed_rental', 'Total Agreed Rental')}</span>
                  <span className="text-base font-black text-slate-900 dark:text-white">
                    ₹{getBookingCost(duesModalBooking).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{t('provider_hub.farmer_label', 'Farmer')}</span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {duesModalBooking.farmerName || 'Farmer'}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                  {t('provider_hub.advance_received_input', 'Advance Cash / UPI Received (₹)')}
                </label>
                <input
                  type="number"
                  value={advancePaidInput}
                  onChange={(e) => setAdvancePaidInput(e.target.value)}
                  placeholder="e.g. 1000"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                  required
                />
              </div>

              {/* Balance Due calculation */}
              {(() => {
                const total = getBookingCost(duesModalBooking);
                const advance = Math.min(total, parseFloat(advancePaidInput) || 0);
                const balance = Math.max(0, total - advance);

                return (
                  <div className={`p-3.5 rounded-2xl border ${
                    balance > 0
                      ? 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/80'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80'
                  } space-y-1`}>
                    <div className="flex justify-between text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">{t('provider_hub.remaining_balance_due', 'Remaining Balance Due')}:</span>
                      <span className={`font-black ${balance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        ₹{balance.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      {balance > 0
                        ? t('provider_hub.dues_pending_notice', 'Farmer will be tracked under Unpaid Dues ledger until fully collected.')
                        : t('provider_hub.dues_cleared_notice', '100% rental fee collected. No pending dues.')}
                    </p>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDuesModalBooking(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {t('provider_hub.cancel_modal_btn', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition-transform active:scale-95 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{t('provider_hub.update_dues_btn', 'Update Dues Record')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── UPGRADE 7: EMERGENCY BREAKDOWN BACKUP DISPATCH MODAL ── */}
      {breakdownModalBooking && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t('provider_hub.breakdown_modal_title', 'Emergency Breakdown Backup Dispatch')}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {t('provider_hub.breakdown_modal_desc', 'Broadcast to nearby verified providers to finish remaining field acreage.')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBreakdownModalBooking(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const bId = String(breakdownModalBooking.id || breakdownModalBooking.bookingId);
                const record = {
                  bookingId: bId,
                  brokenPart: breakdownPartInput,
                  remainingAcres: breakdownRemAcresInput,
                  notes: breakdownNotesInput,
                  reportedAt: new Date().toISOString(),
                  status: 'dispatched'
                };
                setBreakdownRecordsMap(prev => {
                  const updated = { ...prev, [bId]: record };
                  try { localStorage.setItem('agrishield_provider_breakdowns', JSON.stringify(updated)); } catch (_) {}
                  syncProviderOperationsToCloud({ breakdownRecordsMap: updated });
                  return updated;
                });
                toast.success(
                  t('provider_hub.breakdown_active_tag', 'Emergency Backup Dispatched'),
                  t('provider_hub.breakdown_broadcasted_toast', 'Emergency dispatch alert broadcasted to nearby providers!')
                );
                setBreakdownModalBooking(null);
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 space-y-1">
                <span className="text-[10px] text-amber-800 dark:text-amber-300 font-bold uppercase block">
                  {breakdownModalBooking.equipmentTitle || 'Tractor'} • {breakdownModalBooking.farmerName || 'Farmer'}
                </span>
                <span className="text-xs font-black text-slate-900 dark:text-white">
                  Field: {breakdownModalBooking.village || 'Sector'}, {breakdownModalBooking.mandal || 'Hub'} ({breakdownModalBooking.acres || 2} Acres Total)
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                  {t('provider_hub.broken_part_label', 'Mechanical Failure Issue')}
                </label>
                <select
                  value={breakdownPartInput}
                  onChange={(e) => setBreakdownPartInput(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                >
                  <option value="Hydraulic Lift Failure">Hydraulic Lift / Hitch Failure</option>
                  <option value="Engine Overheating / Radiator Burst">Engine Overheating / Radiator Burst</option>
                  <option value="Tire Puncture / Wheel Sinking">Tire Puncture / Mud Sinking</option>
                  <option value="Clutch / PTO Shaft Breakdown">Clutch / PTO Shaft Breakdown</option>
                  <option value="Implement Blade / Tyne Fracture">Rotavator / Implement Fracture</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase text-slate-700 dark:text-slate-300">
                  {t('provider_hub.remaining_acres_label', 'Remaining Field Area (Acres)')}
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={breakdownRemAcresInput}
                  onChange={(e) => setBreakdownRemAcresInput(e.target.value)}
                  placeholder="e.g. 1.5"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setBreakdownModalBooking(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {t('provider_hub.cancel_modal_btn', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shadow-md shadow-rose-600/30 transition-transform active:scale-95 cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>{t('provider_hub.broadcast_backup_btn', 'Broadcast Urgent Backup')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── SLOT BLOCK MODAL (Calendar Lock) ── */}
      {slotBlockModalData && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {t('provider_hub.lock_slot_title', 'Lock Schedule Slot')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSlotBlockModalData(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">{slotBlockModalData.machine.title}</p>
              <p className="text-slate-400">Date: {slotBlockModalData.dateStr || slotBlockModalData.dateIso}</p>
            </div>

            <div className="space-y-1 text-xs">
              <label className="font-bold text-slate-700 dark:text-slate-300">{t('provider_hub.lock_reason_label', 'Lock Reason:')}</label>
              <select
                value={slotBlockReason}
                onChange={(e) => setSlotBlockReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold"
              >
                <option value="Personal Farm Use">{t('provider_hub.reason_personal_farm', 'Personal Farm Use (Sowing/Ploughing)')}</option>
                <option value="Routine Maintenance">{t('provider_hub.reason_maintenance', 'Routine Workshop Maintenance / Greasing')}</option>
                <option value="Operator Unavailable">{t('provider_hub.reason_driver_leave', 'Driver / Operator Leave')}</option>
                <option value="Festive Holiday">{t('provider_hub.reason_festive_holiday', 'Village Festive Break')}</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSlotBlockModalData(null)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
              >
                {t('provider_hub.cancel_modal_btn', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => toggleBlockSlot(slotBlockModalData.machine.id, slotBlockModalData.dateIso, slotBlockReason)}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black shadow-md shadow-sky-600/30 cursor-pointer"
              >
                {t('provider_hub.confirm_lock_btn', 'Confirm Lock')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ADD EQUIPMENT MODAL ── */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md">
          <div className="w-full max-w-lg max-h-[92vh] sm:max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-[#070e17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-4 sm:p-5 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  {t('provider_hub.list_machinery_modal_title', 'List Machinery for Rent')}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('provider_hub.list_machinery_modal_desc', 'Publish your equipment to live farmer rental catalog')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddEquipment} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
                {/* Real-World Upgrade 7: Live Machinery Camera Photo Upload */}
                <div className="space-y-1.5 p-3 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-indigo-950 dark:text-indigo-200 uppercase flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>{t('provider_hub.upload_machine_photo', 'Machinery Photo (Camera / Gallery)')}</span>
                    </label>
                    {newImagePreview && (
                      <button
                        type="button"
                        onClick={() => setNewImagePreview('')}
                        className="text-[10px] text-rose-500 font-bold hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {newImagePreview ? (
                      <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-indigo-200 dark:border-indigo-800 shrink-0">
                        <img src={newImagePreview} alt="Preview" className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center w-full h-24 rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-800 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/40 transition-all cursor-pointer">
                        <Camera className="w-6 h-6 text-indigo-400 mb-1" />
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {newImageLoading ? 'Compressing Image...' : 'Tap to Take Photo or Upload'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleMachineImageChange}
                          className="hidden"
                        />
                      </label>
                    )}
                    {newImagePreview && (
                      <label className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition-colors cursor-pointer">
                        Change Photo
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleMachineImageChange}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">
                    Machinery Title / Model Name *
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. John Deere 5050D 50HP Tractor"
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">
                      Category
                    </label>
                    <select
                      value={newCategory}
                      onChange={(e) => {
                        const cat = e.target.value;
                        setNewCategory(cat);
                        const cfg = MACHINERY_CATEGORY_CONFIG[cat];
                        if (cfg) {
                          setSelectedImplements(cfg.implementsPreset.slice(0, 2));
                          setNewAcreRate(cfg.units[0]?.defaultRate || 1200);
                          setNewHourlyRate(cfg.units[1]?.defaultRate || 800);
                        }
                      }}
                      className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    >
                      <option value="tractor">🚜 Tractor & Implements</option>
                      <option value="drone">🛸 AI Spraying Drone</option>
                      <option value="harvester">🌾 Combine Harvester</option>
                      <option value="irrigation">💧 Irrigation Pump</option>
                      <option value="sprayer">🎒 Boom / Power Sprayer</option>
                      <option value="seeder">🌱 Seed Drill / Planter</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">
                      Power / Tank Capacity
                    </label>
                    <input
                      type="text"
                      value={newHp}
                      onChange={(e) => setNewHp(e.target.value)}
                      placeholder={(MACHINERY_CATEGORY_CONFIG[newCategory] || MACHINERY_CATEGORY_CONFIG.tractor).capacityPlaceholder}
                      className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">
                      {(MACHINERY_CATEGORY_CONFIG[newCategory] || MACHINERY_CATEGORY_CONFIG.tractor).primaryRateLabel}
                    </label>
                    <input
                      type="number"
                      value={newAcreRate}
                      onChange={(e) => setNewAcreRate(e.target.value)}
                      placeholder="e.g. 450"
                      className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">
                      {(MACHINERY_CATEGORY_CONFIG[newCategory] || MACHINERY_CATEGORY_CONFIG.tractor).secondaryRateLabel}
                    </label>
                    <input
                      type="number"
                      value={newHourlyRate}
                      onChange={(e) => setNewHourlyRate(e.target.value)}
                      placeholder="e.g. 800"
                      className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                    />
                  </div>
                </div>

                {/* Real-World Upgrade 6: Initial Machinery Running Hours Input */}
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-indigo-500" />
                      <span>{t('provider_hub.engine_hours', 'Current Engine Hours Meter')}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 font-bold lowercase">250hr service tracker</span>
                  </label>
                  <input
                    type="number"
                    value={newInitialHours}
                    onChange={(e) => setNewInitialHours(e.target.value)}
                    placeholder="e.g. 185"
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
                  />
                </div>

                {/* Operating Available Timings (Replacing Daily Rate) */}
                <div className="space-y-1.5 p-3 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40">
                  <label className="text-[11px] font-black text-indigo-950 dark:text-indigo-200 uppercase flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Available Operating Hours (Daily Timings)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-slate-500 font-bold block mb-1">From Time:</span>
                      <input
                        type="text"
                        value={newAvailableFrom}
                        onChange={(e) => setNewAvailableFrom(e.target.value)}
                        placeholder="e.g. 06:00 AM"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 font-bold block mb-1">To Time:</span>
                      <input
                        type="text"
                        value={newAvailableTo}
                        onChange={(e) => setNewAvailableTo(e.target.value)}
                        placeholder="e.g. 06:00 PM"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {['06:00 AM - 12:00 PM (Morning)', '02:00 PM - 07:00 PM (Evening)', '06:00 AM - 06:00 PM (Full Day)'].map(timing => (
                      <button
                        key={timing}
                        type="button"
                        onClick={() => {
                          const [from, to] = timing.split('(')[0].trim().split(' - ');
                          setNewAvailableFrom(from);
                          setNewAvailableTo(to);
                        }}
                        className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 transition-colors cursor-pointer"
                      >
                        {timing}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Multi-Select Implements & Accessories */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase">
                      Available Implements / Accessories (Multiple Select)
                    </label>
                    <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                      {selectedImplements.length} Selected
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                    {Array.from(new Set([...((MACHINERY_CATEGORY_CONFIG[newCategory]?.implementsPreset) || []), ...IMPLEMENT_OPTIONS])).map((imp) => {
                      const isSelected = selectedImplements.includes(imp);
                      return (
                        <button
                          key={imp}
                          type="button"
                          onClick={() => toggleImplement(imp)}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${isSelected
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:border-indigo-300'
                            }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          <span>{imp}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customImplementInput}
                      onChange={(e) => setCustomImplementInput(e.target.value)}
                      placeholder="+ Add custom implement (e.g. Ridge Maker)"
                      className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomImplement(e);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomImplement}
                      className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-300 transition-colors cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              {/* Sticky Action Footer */}
              <div className="shrink-0 p-3.5 sm:p-4 bg-slate-50/95 dark:bg-[#070e17]/95 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between sm:justify-end gap-3 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {t('provider_hub.cancel_modal_btn', 'Cancel')}
                </button>
                <Button
                  type="submit"
                  className="flex-1 sm:flex-initial bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl px-5 py-2.5 text-xs sm:text-sm font-black shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-98"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{t('provider_hub.save_and_publish_btn', 'Save & Publish to Catalog')}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── CANCEL CONFIRMED BOOKING MODAL (C-2) ── */}
      {cancelModalBooking && (
        <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0b131f] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t('provider_hub.cancel_confirmed_modal_title', 'Cancel Confirmed Booking?')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    #{cancelModalBooking.id || cancelModalBooking.bookingId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalBooking(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.equipment_name', 'Equipment:')}</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {cancelModalBooking.equipmentTitle || cancelModalBooking.title || 'Machinery'}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.farmer_label', 'Farmer:')}</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {cancelModalBooking.farmerName || 'Farmer'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {t('provider_hub.cancellation_reason_label', 'Cancellation Reason:')}
              </label>
              <select
                value={cancelReasonCategory}
                onChange={(e) => setCancelReasonCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                <option value="equipment_breakdown">{t('provider_hub.reason_breakdown', 'Equipment Breakdown / Maintenance')}</option>
                <option value="operator_unavailable">{t('provider_hub.reason_operator', 'Operator Unavailable')}</option>
                <option value="weather_issues">{t('provider_hub.reason_weather', 'Adverse Weather Conditions')}</option>
                <option value="other">{t('provider_hub.reason_other', 'Other Reason')}</option>
              </select>
              <input
                type="text"
                placeholder={t('provider_hub.reason_details_placeholder', 'Additional details (optional)...')}
                value={cancelReasonText}
                onChange={(e) => setCancelReasonText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <p className="text-xs text-amber-600 dark:text-amber-400 leading-relaxed">
              {t('provider_hub.cancellation_warning', 'Cancelling this booking will release the locked time slot and notify the farmer.')}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalBooking(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {t('provider_hub.keep_booking_btn', 'Keep Booking')}
              </button>
              <button
                type="button"
                disabled={updatingBookingId === (cancelModalBooking.id || cancelModalBooking.bookingId)}
                onClick={() => {
                  const reason = cancelReasonText.trim() ? `${cancelReasonCategory}: ${cancelReasonText.trim()}` : cancelReasonCategory;
                  handleCancelBookingWithUndo(cancelModalBooking, reason);
                }}
                className={`px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm shadow-rose-600/30 transition-all active:scale-95 cursor-pointer ${updatingBookingId === (cancelModalBooking.id || cancelModalBooking.bookingId) ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
              >
                <span>{t('provider_hub.confirm_cancellation_btn', 'Confirm Cancellation')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE BOOKING CONFIRMATION MODAL ── */}
      {deleteModalBooking && (
        <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0b131f] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t('provider_hub.delete_booking_modal_title', 'Delete Booking Order?')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    #{deleteModalBooking.id || deleteModalBooking.bookingId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModalBooking(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.equipment_name', 'Equipment:')}</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {deleteModalBooking.equipmentTitle || deleteModalBooking.title || 'Machinery'}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.farmer_label', 'Farmer:')}</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {deleteModalBooking.farmerName || 'Farmer'}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.equipment_status', 'Status:')}</span>
                <span className="font-bold uppercase text-rose-500">
                  {deleteModalBooking.status}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t('provider_hub.delete_booking_warning', 'This order record will be permanently removed from your provider dashboard. This action cannot be undone.')}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalBooking(null)}
                disabled={isDeletingBooking}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {t('provider_hub.cancel_modal_btn', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={confirmDeleteBooking}
                disabled={isDeletingBooking}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm shadow-rose-600/30 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isDeletingBooking ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{t('provider_hub.deleting_btn', 'Deleting...')}</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('provider_hub.delete_permanently_btn', 'Delete Permanently')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE MACHINERY CONFIRMATION MODAL ── */}
      {deleteModalMachine && (
        <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0b131f] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {t('provider_hub.delete_machinery_modal_title', 'Delete Machinery Listing?')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    ID: {deleteModalMachine.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModalMachine(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.equipment_name', 'Equipment:')}</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {deleteModalMachine.title}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.equipment_category', 'Category:')}</span>
                <span className="font-bold capitalize text-slate-900 dark:text-white">
                  {deleteModalMachine.category || 'Tractor'}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span className="text-slate-400">{t('provider_hub.rate_per_acre', 'Rental Rate:')}</span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">
                  ₹{deleteModalMachine.ratePerAcre || deleteModalMachine.hourlyRate || 800} / {deleteModalMachine.ratePerAcre ? t('provider_hub.per_acre_unit', 'Acre') : 'hr'}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t('provider_hub.delete_machinery_warning', 'This machinery will be permanently removed from your fleet and marketplace catalog. Farmers will no longer see or book this machine.')}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalMachine(null)}
                disabled={isDeletingMachine}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {t('provider_hub.cancel_modal_btn', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={confirmDeleteMachine}
                disabled={isDeletingMachine}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm shadow-rose-600/30 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isDeletingMachine ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{t('provider_hub.deleting_btn', 'Deleting...')}</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('provider_hub.delete_permanently_btn', 'Delete Permanently')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          IN-APP DIRECT MESSAGING & 2-WAY VOICE CHAT MODAL FOR PROVIDER
      ═══════════════════════════════════════════════════════════════════ */}
      {activeChatBooking && (
        <div className="fixed inset-0 z-[9999] bg-[#f1f3f9] dark:bg-[#0d1117] flex flex-col w-full h-full overflow-hidden animate-fade-in">
          <GoogleMessageReader
            message={activeChatBooking}
            lang={currentLang}
            onBack={() => setActiveChatBooking(null)}
            onDelete={() => setActiveChatBooking(null)}
          />
        </div>
      )}
    </div>
  );
}
