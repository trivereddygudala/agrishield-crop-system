import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { User, Lock, Eye, EyeOff, MapPin, ShieldCheck, Globe, Sprout, Truck, ArrowRight, ArrowLeft, Check, Phone, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/index';
import { useToast } from '../../components/ui/toast';
import { useTranslation } from 'react-i18next';
import LanguageSelectModal from '../../components/common/LanguageSelectModal';
import { SUPPORTED_LANGUAGES, getLanguageByCode } from '../../data/languages';
import { applyAppLanguage } from '../../utils/languageController';
import { useSpeechReader } from '../../hooks/useSpeechReader';
import FarmerCropPicker from '../../components/auth/FarmerCropPicker';
import AgriShieldWatermark from '../../components/auth/AgriShieldWatermark';
import LoginSuccessOverlay from '../../components/animations/LoginSuccessOverlay';

const PROVIDER_EQUIPMENT_OPTIONS = [
  { id: 'tractor', name: 'Tractor & Implements', teluguName: 'ట్రాక్టర్ & నాగలి', icon: '🚜', desc: 'Ploughing, rotavating, sowing & hauling' },
  { id: 'drone', name: 'AI Spraying Drone', teluguName: 'స్ప్రేయింగ్ డ్రోన్', icon: '🛸', desc: 'Ultra-low volume pesticide & fertilizer spray' },
  { id: 'irrigation', name: 'Irrigation & Borewell Pumps', teluguName: 'నీటి పంపులు', icon: '💧', desc: 'Diesel/solar pumps, drip & sprinkler lines' },
  { id: 'harvester', name: 'Combine Harvester', teluguName: 'కోత యంత్రం', icon: '🌾', desc: 'Paddy, maize, wheat & sugarcane harvesting' }
];

const RegisterPage = () => {
  const { t, i18n } = useTranslation();
  const isTe = i18n.language === 'te';
  const { register, googleLogin, user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [googleLoading, setGoogleLoading] = useState(false);

  // Multi-step registration flow: Step 1 = Profile Details, Step 2 = Role Configuration, Step 3 = Phone Number & Quick PIN
  const [step, setStep] = useState(1);
  const [role, setRole] = useState('farmer'); // 'farmer' | 'equipment_provider'

  // Step 1: Identity & Location (credentials collected at final Step 3)
  const [name, setName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [phone, setPhone] = useState('');
  const [credentialMode, setCredentialMode] = useState('pin'); // 'pin' | 'password'
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [village, setVillage] = useState('');
  const [district, setDistrict] = useState('Prakasam');
  const [botTrap, setBotTrap] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState(i18n.language || 'en');
  const [langModalOpen, setLangModalOpen] = useState(false);

  // Step 2 (Farmer): 8 Selected Crops
  const [selectedCrops, setSelectedCrops] = useState(['Tomato', 'Chilli', 'Rice', 'Cotton']);

  // Step 2 (Equipment Provider): Fleet Types & Hub
  const [equipmentTypes, setEquipmentTypes] = useState(['tractor']);
  const [providerRadiusKm, setProviderRadiusKm] = useState(25);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [registeredUser, setRegisteredUser] = useState(null);
  const isRegisteringRef = useRef(false);

  const currentLang = getLanguageByCode(i18n.language);
  const { speak, stop: stopSpeech, speakingId } = useSpeechReader();

  const handleQuickLanguageSwitch = async (langCode) => {
    const clean = String(langCode || 'en').split('-')[0].toLowerCase();
    setPreferredLanguage(clean);
    try {
      await applyAppLanguage(clean, { markExplicit: true, syncPool: false });
    } catch (_) {}
  };

  const handleSpeakStepGuide = () => {
    if (speakingId === 'reg_step_guide') {
      stopSpeech();
      return;
    }
    const text = step === 1
      ? t('auth_pin.voice_step1', 'Step 1. Select your language, enter your name, your village, and your district, then tap Next.')
      : step === 2
        ? (role === 'farmer'
          ? t('auth_pin.voice_step2_farmer', 'Step 2. Tap the crops you grow on your farm, then tap Next for phone and PIN.')
          : t('auth_pin.voice_step2_provider', 'Step 2. Select the machinery you rent out and service distance, then tap Next for phone and PIN.'))
        : t('auth_pin.voice_step3', 'Final step. Enter your 10-digit mobile number and set a 4-digit PIN, then tap Complete Registration.');
    speak(text, 'reg_step_guide', i18n.language || preferredLanguage || 'en');
  };

  // Sync preferredLanguage if i18n language changes
  useEffect(() => {
    if (i18n.language) {
      setPreferredLanguage(i18n.language);
    }
  }, [i18n.language]);

  // Redirect only if user was ALREADY logged in before visiting /register
  useEffect(() => {
    if (user && !isRegisteringRef.current && !showSuccess) {
      if (user.role === 'equipment_provider') {
        navigate('/provider/dashboard', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    }
  }, [user, navigate, showSuccess]);

  const handleRegisterSuccessDone = useCallback(() => {
    const destRole = (registeredUser?.role || role || 'farmer').toLowerCase();
    setShowSuccess(false);
    isRegisteringRef.current = false;
    navigate(destRole === 'equipment_provider' ? '/provider/dashboard' : '/dashboard', { replace: true });
  }, [registeredUser, role, navigate]);

  const toggleEquipmentType = (typeId) => {
    if (equipmentTypes.includes(typeId)) {
      if (equipmentTypes.length > 1) {
        setEquipmentTypes(equipmentTypes.filter(t => t !== typeId));
      } else {
        toast.info('At least one machinery category is required');
      }
    } else {
      setEquipmentTypes([...equipmentTypes, typeId]);
    }
  };

  const normalizePhoneDigits = (rawPhone) => {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : digits;
  };

  const validateStep1 = () => {
    setErrorMsg('');
    const trimmedName = name.trim();
    if (!trimmedName || !village.trim() || !district.trim()) {
      const msg = t("auth_pin.step1_required", "Please enter your name, village and district.");
      setErrorMsg(msg);
      toast.error(t("auth_pin.error_title", "Check Details"), msg);
      return false;
    }
    return true;
  };

  const validateStep2 = () => {
    setErrorMsg('');
    if (role === 'farmer' && selectedCrops.length === 0) {
      const msg = t("auto_te.please_select_at_least_1_c_6d09edac7d", "Please select at least 1 crop.");
      setErrorMsg(msg);
      toast.warning(t("auth_pin.crop_required_title", "Select Crop"), msg);
      return false;
    }
    if (role === 'equipment_provider' && equipmentTypes.length === 0) {
      const msg = t("auto_te.please_select_at_least_1_m_290af0d022", "Please select at least 1 machinery category.");
      setErrorMsg(msg);
      toast.warning(t("auth_pin.machinery_required_title", "Select Machinery"), msg);
      return false;
    }
    return true;
  };

  const validateStep3 = () => {
    setErrorMsg('');
    const phoneDigits = normalizePhoneDigits(phone);
    if (phoneDigits.length !== 10) {
      const msg = t("auth_pin.invalid_phone", "Please enter a valid 10-digit mobile number.");
      setErrorMsg(msg);
      toast.error(t("auth_pin.error_title", "Check Details"), msg);
      return false;
    }

    if (!password || !confirmPassword) {
      const msg = credentialMode === 'pin'
        ? t("auth_pin.pin_required", "Please enter and confirm your 4-digit PIN.")
        : t("auth_pin.password_required", "Please enter and confirm your password.");
      setErrorMsg(msg);
      toast.error(t("auth_pin.error_title", "Check Details"), msg);
      return false;
    }

    if (credentialMode === 'pin' && !/^\d{4,12}$/.test(password.trim())) {
      const msg = t("auth_pin.pin_digits_only", "Quick PIN must be at least 4 numbers (e.g. 2580).");
      setErrorMsg(msg);
      toast.error(t("auth_pin.error_title", "Check Details"), msg);
      return false;
    }

    if (password.length < 4) {
      const msg = t("auto_te.password_must_be_at_least__c8681a1ea4", "Password must be at least 4 characters long.");
      setErrorMsg(msg);
      toast.error(t("auth_pin.error_title", "Check Details"), msg);
      return false;
    }

    if (password !== confirmPassword) {
      const msg = t("auto_te.passwords_do_not_match_ple_ad588853e1", "Passwords do not match. Please re-enter.");
      setErrorMsg(msg);
      toast.error(t("auth_pin.error_title", "Check Details"), msg);
      return false;
    }

    return true;
  };

  const handleNextStep1 = (e) => {
    e.preventDefault();
    if (validateStep1()) {
      setStep(2);
    }
  };

  const handleNextStep2 = (e) => {
    e.preventDefault();
    if (validateStep2()) {
      setStep(3);
    }
  };

  // ── Firebase Google 1-Tap Sign-Up ──
  const handleGoogleSignUp = async () => {
    setGoogleLoading(true);
    try {
      isRegisteringRef.current = true;
      const loggedUser = await googleLogin(role);
      setRegisteredUser(loggedUser);
      toast.success(
        t('auth.register.success_toast', 'Welcome to AgriShield!'),
        t('auth.register.google_success', 'Account created with Google successfully.')
      );
      setShowSuccess(true);
    } catch (err) {
      isRegisteringRef.current = false;
      console.error('Google sign-up error:', err);
      const msg = err.response?.data?.detail || err.message || (t("auto_te.google_sign_up_failed_320ffea52f", "Google sign-up failed."));
      toast.error('Google Sign-Up', msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg('');

    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!validateStep3()) {
      setStep(3);
      return;
    }

    const trimmedName = name.trim();
    const phoneDigits = normalizePhoneDigits(phone);
    let email = emailInput.trim();
    if (!email) {
      const cleanSlug = trimmedName.toLowerCase().replace(/[^a-z0-9]/g, '');
      email = trimmedName.includes('@')
        ? trimmedName.toLowerCase()
        : `${cleanSlug || 'kisan'}_${phoneDigits.slice(-4)}@agrishield.com`;
    }

    setLoading(true);
    isRegisteringRef.current = true;

    try {
      const farmLocationStr = [village, district, 'Andhra Pradesh'].filter(Boolean).join(', ');

      const createdUser = await register(
        trimmedName,
        email,
        password.trim(),
        preferredLanguage,
        botTrap,
        role,
        {
          phone: phoneDigits,
          mobile: phoneDigits,
          selected_crops: role === 'farmer' ? selectedCrops : [],
          equipment_types: role === 'equipment_provider' ? equipmentTypes : [],
          farm_location: farmLocationStr,
          location_details: {
            village,
            district,
            state: 'Andhra Pradesh',
            radius_km: role === 'equipment_provider' ? providerRadiusKm : undefined
          }
        }
      );

      localStorage.setItem('farmer_village', village);
      localStorage.setItem('farmer_district', district);
      localStorage.setItem('farmer_phone', phoneDigits);
      localStorage.setItem('user_role', role);

      if (role === 'farmer') {
        localStorage.setItem('agrishield_selected_crops', JSON.stringify(selectedCrops));
      }

      setRegisteredUser(createdUser || { name: trimmedName, role });
      toast.success(
        t('auth.register.success_title', 'Account Created!'),
        role === 'equipment_provider'
          ? (t("auto_te.welcome_to_the_equipment_p_9072531256", "Welcome to the Equipment Provider Hub!"))
          : (t("auto_te.welcome_to_agrishield_ai_269a058e68", "Welcome to AgriShield AI!"))
      );
      setShowSuccess(true);
    } catch (err) {
      isRegisteringRef.current = false;
      console.error(err);
      const raw = err.response?.data?.detail;
      const detail = Array.isArray(raw)
        ? raw.map(e => e.msg || JSON.stringify(e)).join(', ')
        : (typeof raw === 'string' ? raw : (t("auto_te.failed_to_create_account_p_c03d1afcd8", "Failed to create account. Please check your information.")));
      setErrorMsg(detail);
      toast.error('Registration Failed', detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {showSuccess && (
        <LoginSuccessOverlay
          userName={registeredUser?.name || name || 'Farmer'}
          userRole={registeredUser?.role || role}
          isRegistration
          onDone={handleRegisterSuccessDone}
        />
      )}
      <main
        className="relative min-h-screen w-full flex flex-col sm:flex-row items-center justify-center p-4 sm:p-6 bg-cover bg-center select-none overflow-x-hidden"
        style={{ backgroundImage: `url('/images/farmer_auth_bg.webp')` }}
      >
        {/* Scenic Darkening Scrim for High Outdoor Contrast & Readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-slate-950/75 backdrop-blur-[2px] pointer-events-none" />

        {/* Top Navigation Bar: Return to Main Page + Language Switcher */}
        <div className="w-full max-w-lg sm:max-w-none flex items-center justify-between mb-3 sm:mb-0 sm:absolute sm:top-6 sm:left-6 sm:right-6 z-30 pointer-events-none">
          <Link
            to="/"
            className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/30 text-xs font-black text-white transition-all backdrop-blur-md shadow-lg"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-300" />
            <span>{t("auth.return_to_main", "Return to Main Page")}</span>
          </Link>

          <button
            type="button"
            onClick={() => setLangModalOpen(true)}
            className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/20 hover:bg-white/30 border border-white/30 text-xs font-black text-white transition-all backdrop-blur-md shadow-lg"
          >
            <Globe className="w-4 h-4 text-emerald-300" />
            <span>{currentLang?.nativeName || 'English'}</span>
          </button>
        </div>

        <LanguageSelectModal isOpen={langModalOpen} onClose={() => setLangModalOpen(false)} />

        {/* ── Central Frosted Glass Card with Transparent AgriShield Watermark ── */}
        <motion.div
          initial={{ opacity: 0, y: 25, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-lg rounded-3xl bg-slate-950/85 backdrop-blur-2xl border-2 border-emerald-500/40 shadow-[0_25px_70px_rgba(0,0,0,0.85)] p-6 sm:p-8 relative overflow-hidden z-10 my-4 text-white"
        >
          {/* Subtle Transparent AgriShield Emblem Watermark in Card Background */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0">
            <AgriShieldWatermark className="w-96 h-96 opacity-[0.14] text-emerald-400" />
          </div>

          <div className="relative z-10">
            {/* Header: Logo, Brand & Step Indicator */}
            <div className="flex items-center justify-between mb-3">
              <Link to="/" className="inline-flex items-center gap-2.5 group">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-lg shadow-emerald-500/40">
                  <Sprout className="w-6 h-6 text-white" />
                </div>
                <div>
                  <span className="font-black text-white tracking-tight text-xl font-display block drop-shadow-sm">
                    AgriShield <span className="text-emerald-400">AI</span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-300/80 block -mt-0.5">
                    {t("auto_te.farmer_registration_3a89dc3eb6", "Farmer Registration")}
                  </span>
                </div>
              </Link>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSpeakStepGuide}
                  aria-label={speakingId === 'reg_step_guide' ? t("auth_pin.stop_voice_guide", "Stop voice help") : t("auth_pin.listen_voice_guide", "Listen to instructions")}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-black flex items-center gap-1 border transition-all cursor-pointer ${
                    speakingId === 'reg_step_guide'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-sm'
                      : 'bg-white/15 hover:bg-white/25 text-emerald-200 border-white/20'
                  }`}
                >
                  {speakingId === 'reg_step_guide' ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{speakingId === 'reg_step_guide' ? t("auth_pin.stop_listen", "Stop") : t("auth_pin.listen", "Listen")}</span>
                </button>
                <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 shadow-[0_0_10px_rgba(16,185,129,0.3)]">
                  {t("auth_pin.step_badge", "Step {{step}} of 3", { step })}
                </span>
              </div>
            </div>

            {/* Inline 8-Language Native Pill Bar (Step 1) so farmers pick their language immediately */}
            {step === 1 && (
              <div className="mt-2 mb-3 p-2.5 rounded-2xl bg-black/40 border border-emerald-400/25">
                <p className="text-[11px] font-black text-emerald-300 mb-2 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  <span>{t("auth_pin.choose_language", "Select Your Language")}</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const isActive = (i18n.language || 'en').split('-')[0].toLowerCase() === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => handleQuickLanguageSwitch(lang.code)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${
                          isActive
                            ? 'bg-emerald-500 text-slate-950 border-emerald-200 shadow-sm shadow-emerald-500/40'
                            : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
                        }`}
                      >
                        {lang.nativeName}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Heading */}
            <div className="mt-2 mb-4">
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight drop-shadow-sm">
                {step === 1
                  ? (t("auto_te.create_account_739405e73c", "Create Account"))
                  : step === 2
                    ? (role === 'farmer' ? (t("auto_te.your_8_ai_crops_321c509c37", "Your 8 AI Crops")) : (t("auto_te.machinery_fleet_setup_88a2b31d73", "Machinery Fleet Setup")))
                    : (t("auth_pin.final_step_title", "Phone Number & Quick PIN"))}
              </h1>
              <p className="text-xs font-semibold text-slate-300 mt-1">
                {t("auto_te.already_have_an_account_21bdc5689c", "Already have an account?")}{' '}
                <Link to="/login" className="inline-flex items-center min-h-[24px] font-black text-emerald-400 hover:text-emerald-300 underline underline-offset-2">
                  {t("auto_te.sign_in_f2fdea440d", "Sign In")}
                </Link>
              </p>
            </div>

            {/* ── ROLE SWITCHER WITH SMOOTH SLIDING PILL (Step 1) ── */}
            {step === 1 && (
              <div className="mb-4 p-1.5 rounded-2xl bg-black/40 border border-white/15 grid grid-cols-2 gap-2 relative">
                {[
                  { id: 'farmer', label: t("auto_te.farmer_8bf7aa45ee", "Farmer"), Icon: Sprout, activeClass: 'from-emerald-600 to-teal-600 border-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.7)]' },
                  { id: 'equipment_provider', label: t("auto_te.equipment_provider_2777bb7427", "Equipment Provider"), Icon: Truck, activeClass: 'from-indigo-600 to-purple-600 border-indigo-300 shadow-[0_0_25px_rgba(99,102,241,0.7)]' }
                ].map(({ id, label, Icon, activeClass }) => {
                  const isSelected = role === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRole(id)}
                      className={`relative flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-colors cursor-pointer z-10 ${isSelected ? 'text-white' : 'text-slate-300 hover:text-white'
                        }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="register-role-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className={`absolute inset-0 rounded-xl bg-gradient-to-r border-2 -z-10 ${activeClass}`}
                        />
                      )}
                      <Icon className={`w-4 h-4 ${isSelected ? 'text-white' : 'text-slate-400'}`} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Error Banner with Shake Micro-Interaction */}
            <AnimatePresence>
              {errorMsg && (
                <motion.div
                  key={errorMsg}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: [0, -8, 8, -5, 5, 0] }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.36 }}
                  className="mb-4 p-3 rounded-2xl bg-rose-500/20 border-2 border-rose-500/50 text-rose-200 text-xs font-bold leading-relaxed"
                >
                  {errorMsg}
                </motion.div>
              )}
            </AnimatePresence>

            {/* ══ STEP 1: Profile & Farm Location ══ */}
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.form
                  key="reg-step-1"
                  initial={{ opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  onSubmit={handleNextStep1}
                  className="space-y-3.5"
                >
                  {/* Honeypot Bot Trap */}
                  <input
                    type="text"
                    name="bot_trap"
                    value={botTrap}
                    onChange={(e) => setBotTrap(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    style={{ display: 'none', position: 'absolute', left: '-9999px', opacity: 0 }}
                  />

                  {/* Name */}
                  <div className="space-y-1">
                    <label className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm">
                      {role === 'equipment_provider' ? (t("auto_te.provider_business_name_4ff8189022", "Provider / Business Name")) : (t("auto_te.full_name_6300580296", "Full Name"))}
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-emerald-600">
                        <User className="h-4 w-4" />
                      </div>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={role === 'equipment_provider' ? t("auth_pin.provider_name_placeholder", "e.g. Balaji Agro Machinery Hub") : (t("auto_te.e_g_ramesh_reddy_1784c26c6a", "e.g. Ramesh Reddy"))}
                        className="w-full pl-10 pr-3.5 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                      />
                    </div>
                  </div>

                  {/* Optional Username / Email */}
                  <div className="space-y-1">
                    <label className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm">
                      {t("auth_pin.username_optional", "Username (Optional)")}
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-emerald-600">
                        <User className="h-4 w-4" />
                      </div>
                      <input
                        type="text"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder={t("auto_te.e_g_farmer1_or_your_userna_f6125c8268", "e.g. farmer1 or your username")}
                        className="w-full pl-10 pr-3.5 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                      />
                    </div>
                  </div>

                  {/* Location: Village & District */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{role === 'equipment_provider' ? (t("auto_te.hub_village_town_21c7763082", "Hub Village/Town")) : (t("auto_te.village_abc63490c8", "Village"))}</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={village}
                        onChange={(e) => setVillage(e.target.value)}
                        placeholder={t("auth_pin.village_placeholder", "e.g. Pasupugallu")}
                        className="w-full px-3.5 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm">
                        {t("auto_te.district_e0bb2f66e5", "District")}
                      </label>
                      <input
                        type="text"
                        required
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        placeholder={t("auth_pin.district_placeholder", "e.g. Prakasam")}
                        className="w-full px-3.5 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                      />
                    </div>
                  </div>

                  {/* Next Step Button */}
                  <div className="pt-2">
                    <Button
                      type="submit"
                      className={`w-full py-4 rounded-2xl font-black text-xs uppercase tracking-wider text-white shadow-xl flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99] border ${role === 'equipment_provider'
                        ? 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 shadow-[0_0_25px_rgba(99,102,241,0.55)] border-indigo-300/40'
                        : 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 shadow-[0_0_25px_rgba(16,185,129,0.55)] border-emerald-300/40'
                        }`}
                    >
                      <span>{role === 'farmer' ? (t("auto_te.next_select_crops_52bcfc8dd7", "Next: Select Crops")) : (t("auto_te.next_setup_fleet_9eae1ed19f", "Next: Setup Fleet"))}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </div>

                  {/* Or Divider */}
                  <div className="relative my-3 flex items-center justify-center">
                    <div className="border-t border-white/20 w-full" />
                    <span className="bg-slate-900/90 px-3 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                      {t("auto_te.or_1d00e7dce6", "OR")}
                    </span>
                    <div className="border-t border-white/20 w-full" />
                  </div>

                  {/* Google 1-Tap Sign-Up Button */}
                  <button
                    type="button"
                    onClick={handleGoogleSignUp}
                    disabled={googleLoading}
                    className="w-full py-3.5 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-extrabold text-xs sm:text-sm shadow-lg flex items-center justify-center gap-3 transition-all duration-200 border border-slate-200 cursor-pointer active:scale-[0.99] disabled:opacity-60"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>
                      {googleLoading
                        ? (t("auto_te.creating_account_with_goog_97b14a76b4", "Creating Account with Google..."))
                        : (t("auto_te.sign_up_instantly_with_goo_7ef0c61e09", "Sign up instantly with Google"))}
                    </span>
                  </button>
                </motion.form>
              )}

              {/* ══ STEP 2: Role Configuration ══ */}
              {step === 2 && (
                <motion.form
                  key="reg-step-2"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  onSubmit={handleNextStep2}
                  className="space-y-4"
                >
                  {/* 2A: For Farmer -> 8 Selected Crops Picker */}
                  {role === 'farmer' ? (
                    <div>
                      <FarmerCropPicker
                        selectedCrops={selectedCrops}
                        onChange={setSelectedCrops}
                        isTe={isTe}
                        maxCrops={8}
                      />
                    </div>
                  ) : (
                    /* 2B: For Equipment Provider -> Fleet Categories */
                    <div className="space-y-3.5">
                      <div>
                        <label className="text-xs font-black text-white">
                          {t("auto_te.select_machinery_categorie_240dfb2a5c", "Select Machinery Categories You Provide for Rent")}
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {PROVIDER_EQUIPMENT_OPTIONS.map((item) => {
                          const isSelected = equipmentTypes.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleEquipmentType(item.id)}
                              className={`p-3 rounded-2xl border text-left flex items-start gap-2.5 transition-all cursor-pointer ${isSelected
                                ? 'bg-indigo-600 text-white border-2 border-indigo-300 shadow-[0_0_15px_rgba(99,102,241,0.6)]'
                                : 'bg-slate-900/80 border-white/15 text-slate-300 hover:bg-slate-800'
                                }`}
                            >
                              <span className="text-2xl">{item.icon}</span>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between">
                                  <p className="text-xs font-black truncate">{t(`auth_pin.equip_${item.id}_name`, isTe ? item.teluguName : item.name)}</p>
                                  {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                                </div>
                                <p className="text-[10px] text-slate-300/80 mt-0.5 line-clamp-1">{t(`auth_pin.equip_${item.id}_desc`, item.desc)}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Operational Coverage Radius */}
                      <div className="p-3 rounded-2xl bg-black/40 border border-white/15">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-black text-white">
                            {t("auto_te.service_radius_d162a53cf9", "Service Radius")}
                          </label>
                          <span className="text-xs font-black text-indigo-300">
                            {providerRadiusKm} km
                          </span>
                        </div>
                        <input
                          type="range"
                          min="5"
                          max="100"
                          step="5"
                          value={providerRadiusKm}
                          onChange={(e) => setProviderRadiusKm(Number(e.target.value))}
                          className="w-full accent-indigo-500 cursor-pointer"
                        />
                        <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
                          <span>{t("auth_pin.radius_local", "5 km (Local)")}</span>
                          <span>{t("auth_pin.radius_mandal", "50 km (Mandal)")}</span>
                          <span>{t("auth_pin.radius_district", "100 km (District)")}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Back and Next to Phone + PIN Actions */}
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="px-4 py-3.5 rounded-2xl border border-white/20 text-xs font-bold text-slate-200 hover:bg-white/10 transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{t("auto_te.back_0557fa923d", "Back")}</span>
                    </button>

                    <Button
                      type="submit"
                      className={`flex-1 py-4 rounded-2xl font-black text-xs uppercase tracking-wider text-white shadow-xl flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99] border ${role === 'equipment_provider'
                        ? 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 shadow-[0_0_25px_rgba(99,102,241,0.55)] border-indigo-300/40'
                        : 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 shadow-[0_0_25px_rgba(16,185,129,0.55)] border-emerald-300/40'
                        }`}
                    >
                      <span>{t("auth_pin.next_phone_pin", "Next: Phone & Quick PIN")}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </div>
                </motion.form>
              )}

              {/* ══ STEP 3: Final Step — Phone Number & Quick PIN / Password ══ */}
              {step === 3 && (
                <motion.form
                  key="reg-step-3"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  onSubmit={handleSubmit}
                  className="space-y-4"
                >
                  {/* Mobile Number Input */}
                  <div className="space-y-1.5">
                    <label htmlFor="reg-phone-input" className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{t("auth_pin.mobile_number_label", "Mobile Number (10 Digits)")}</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-emerald-600 font-black text-xs">
                        +91
                      </div>
                      <input
                        id="reg-phone-input"
                        type="tel"
                        inputMode="numeric"
                        required
                        maxLength={14}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/[^\d\s+-]/g, ''))}
                        placeholder={t("auth_pin.mobile_placeholder", "e.g. 9876543210")}
                        className="w-full pl-12 pr-4 py-3.5 rounded-2xl bg-white text-slate-950 font-black tracking-wider text-base placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                      />
                    </div>
                  </div>

                  {/* PIN vs Password Toggle */}
                  <div className="p-1 rounded-2xl bg-black/40 border border-white/15 grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'pin', label: t("auth_pin.mode_pin", "4-Digit Quick PIN") },
                      { id: 'password', label: t("auth_pin.mode_password", "Text Password") }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCredentialMode(opt.id)}
                        className={`py-2 px-3 rounded-xl text-xs font-black transition-all cursor-pointer ${credentialMode === opt.id
                          ? 'bg-emerald-600 text-white shadow-md border border-emerald-300/60'
                          : 'text-slate-300 hover:text-white'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* PIN / Password Inputs in 2 Columns */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="reg-pin-input" className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5 text-emerald-400" />
                        <span>
                          {credentialMode === 'pin'
                            ? t("auth_pin.pin_label", "Quick PIN (4+ Digits)")
                            : t("auto_te.password_dc647eb65e", "Password")}
                        </span>
                      </label>
                      <div className="relative">
                        <input
                          id="reg-pin-input"
                          type={showPassword ? 'text' : 'password'}
                          inputMode={credentialMode === 'pin' ? 'numeric' : 'text'}
                          required
                          value={password}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPassword(credentialMode === 'pin' ? val.replace(/\D/g, '').slice(0, 12) : val);
                          }}
                          placeholder={credentialMode === 'pin' ? '••••' : '••••••••'}
                          className="w-full px-3.5 pr-9 py-3 rounded-2xl bg-white text-slate-950 font-black tracking-widest text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute inset-y-0 right-0 pr-3 min-w-[32px] flex items-center justify-end text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="reg-confirm-pin-input" className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm">
                        {credentialMode === 'pin'
                          ? t("auth_pin.confirm_pin_label", "Confirm PIN")
                          : t("auto_te.confirm_password_887f7db126", "Confirm Password")}
                      </label>
                      <div className="relative">
                        <input
                          id="reg-confirm-pin-input"
                          type={showConfirmPassword ? 'text' : 'password'}
                          inputMode={credentialMode === 'pin' ? 'numeric' : 'text'}
                          required
                          value={confirmPassword}
                          onChange={(e) => {
                            const val = e.target.value;
                            setConfirmPassword(credentialMode === 'pin' ? val.replace(/\D/g, '').slice(0, 12) : val);
                          }}
                          placeholder={credentialMode === 'pin' ? '••••' : '••••••••'}
                          className="w-full px-3.5 pr-9 py-3 rounded-2xl bg-white text-slate-950 font-black tracking-widest text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute inset-y-0 right-0 pr-3 min-w-[32px] flex items-center justify-end text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] font-bold text-emerald-200/90 bg-emerald-500/15 border border-emerald-400/30 rounded-xl px-3 py-2 leading-relaxed">
                    {t("auth_pin.no_otp_note", "No OTP needed. Next time sign in directly using your mobile number and PIN.")}
                  </p>

                  {/* Back and Final Submit Actions */}
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="px-4 py-3.5 rounded-2xl border border-white/20 text-xs font-bold text-slate-200 hover:bg-white/10 transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{t("auto_te.back_0557fa923d", "Back")}</span>
                    </button>

                    <Button
                      type="submit"
                      loading={loading}
                      className={`flex-1 py-4 rounded-2xl font-black text-xs uppercase tracking-wider text-white shadow-xl transition-all cursor-pointer active:scale-[0.99] border ${role === 'equipment_provider'
                        ? 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 shadow-[0_0_25px_rgba(99,102,241,0.55)] border-indigo-300/40'
                        : 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 shadow-[0_0_25px_rgba(16,185,129,0.55)] border-emerald-300/40'
                        }`}
                    >
                      {loading
                        ? (t("auto_te.creating_account_b0a8eb9f56", "Creating Account..."))
                        : (t("auto_te.complete_registration_aa4bc3749e", "COMPLETE REGISTRATION"))}
                    </Button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Bottom Footer Info (Cleaned: removed '256-bit Secure') */}
            <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-center text-xs font-bold text-slate-300">
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                {t("auth_pin.verified_platform", "AgriShield Verified Platform")}
              </span>
            </div>
          </div>
        </motion.div>
      </main>
    </>
  );
};

export default RegisterPage;
