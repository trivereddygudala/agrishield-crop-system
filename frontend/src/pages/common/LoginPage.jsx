import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { User, UserPlus, ArrowRight, ArrowLeft, Lock, Eye, EyeOff, ShieldCheck, Globe, Fingerprint, ScanFace, Truck, Sprout } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/index';
import { useToast } from '../../components/ui/toast';
import { useTranslation } from 'react-i18next';
import LanguageSelectModal from '../../components/common/LanguageSelectModal';
import { getLanguageByCode } from '../../data/languages';
import LoginSuccessOverlay from '../../components/animations/LoginSuccessOverlay';
import { authenticateWithBiometrics, isBiometricSupported } from '../../utils/biometricAuth';
import FarmerBiometricModal from '../../components/common/FarmerBiometricModal';
import AgriShieldWatermark from '../../components/auth/AgriShieldWatermark';
import API from '../../services/api';

const LoginPage = () => {
  const { t, i18n } = useTranslation();
  const isTe = i18n.language === 'te';
  const { login, biometricLogin, googleLogin, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('farmer'); // 'farmer' | 'equipment_provider'
  const [rememberMe, setRememberMe] = useState(true);
  const [botTrap, setBotTrap] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [successUser, setSuccessUser] = useState(null);
  const isLoggingInRef = useRef(false);

  // ── Biometric 1-Tap Sign-In State ──
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [savedBiometricUser, setSavedBiometricUser] = useState(null);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [showBioLoginModal, setShowBioLoginModal] = useState(false);
  const [bioModalTargetCid, setBioModalTargetCid] = useState(null);
  const [bioModalAccount, setBioModalAccount] = useState('');
  const [bioModalError, setBioModalError] = useState('');

  useEffect(() => {
    const checkBio = async () => {
      const supported = await isBiometricSupported();
      setBiometricSupported(supported);
      const savedEmail = localStorage.getItem('agrishield_biometric_email');
      const savedCid = localStorage.getItem('agrishield_biometric_cid');
      if (savedEmail && savedCid) {
        setSavedBiometricUser({ email: savedEmail, credentialId: savedCid });
        setEmail(prev => prev || savedEmail);
      }
    };
    checkBio();
  }, []);

  const from = location.state?.from || null;
  const currentLang = getLanguageByCode(i18n.language);

  // Redirect only if user was ALREADY logged in before visiting /login
  useEffect(() => {
    if (user && !isLoggingInRef.current && !showSuccess) {
      if (user.role === 'equipment_provider') {
        navigate('/provider/dashboard', { replace: true });
      } else if (user.role === 'admin') {
        navigate('/admin', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    }
  }, [user, navigate, showSuccess]);

  // Session-expired toast
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('expired') === 'true') {
      toast.warning(
        t('auth.login.session_expired_title', 'Session Expired'),
        t('auth.login.session_expired_desc', 'Please sign in again to access your dashboard.')
      );
    }
  }, [location, toast, t]);

  // Immediate destination navigation helper
  const navigateToDestination = useCallback((targetUser) => {
    const userRole = targetUser?.role || (targetUser?.user?.role) || role;
    if (userRole === 'equipment_provider') {
      navigate('/provider/dashboard', { replace: true });
    } else if (userRole === 'admin') {
      navigate('/admin', { replace: true });
    } else {
      navigate(from || '/dashboard', { replace: true });
    }
  }, [navigate, from, role]);

  const handleSuccessDone = useCallback(() => {
    setShowSuccess(false);
    isLoggingInRef.current = false;
    navigateToDestination(successUser || user);
  }, [successUser, user, navigateToDestination]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;

    if (!email || !password) {
      const msg = t("auto_te.please_enter_your_username_d83912de5c", "Please enter your username and password.");
      setErrorMsg(msg);
      toast.error('Validation Error', msg);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    isLoggingInRef.current = true;

    try {
      const loggedUser = await login(email, password, rememberMe, botTrap);
      setSuccessUser(loggedUser);
      toast.success(
        t('auth.login.welcome_back_toast', 'Welcome Back!'),
        t('auth.login.login_success', 'Authentication successful.')
      );
      setShowSuccess(true);
    } catch (err) {
      isLoggingInRef.current = false;
      console.error(err);
      const raw = err.response?.data?.detail;
      const detail = Array.isArray(raw)
        ? raw.map(e => e.msg || JSON.stringify(e)).join(', ')
        : (typeof raw === 'string' ? raw : (t("auto_te.incorrect_username_or_pass_58ec30dc25", "Incorrect username or password. Please try again.")));
      setErrorMsg(detail);
      toast.error(t('auth.login.login_failed', 'Login Failed'), detail);
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricSignIn = async () => {
    if (loading || biometricLoading || showSuccess) return;
    
    const accountToUse = (email || savedBiometricUser?.email || '').trim();
    if (!accountToUse) {
      const msg = t("auto_te.please_enter_your_username_0c9e5c50f3", "Please enter your username above first.");
      setErrorMsg(msg);
      toast.warning(t("auto_te.username_required_223775955d", "Username Required"), msg);
      return;
    }

    setBiometricLoading(true);
    setErrorMsg('');

    try {
      let targetCredentialId = savedBiometricUser?.credentialId || null;
      try {
        const checkRes = await API.get('/api/auth/biometric/check', {
          params: { account: accountToUse }
        });
        const bioInfo = checkRes.data;

        if (bioInfo && !bioInfo.biometric_enabled) {
          const setupNeededMsg = t("auto_te.biometric_sign_in_is_not_y_e0fd87b681", { defaultValue: "Biometric sign-in is not yet enabled for this account ({{v0}}). Please sign in with your password first, then enable Fingerprint in Settings.", v0: accountToUse });
          setErrorMsg(setupNeededMsg);
          toast.info(t("auto_te.biometric_setup_required_731e7792c3", "Biometric Setup Required"), setupNeededMsg);
          setBiometricLoading(false);
          return;
        }

        if (bioInfo?.credential_ids?.length > 0) {
          targetCredentialId = bioInfo.credential_ids[0];
        }
      } catch (checkErr) {
        console.warn('Biometric account check failed, trying local credential:', checkErr);
      }

      if (!targetCredentialId) {
        const noCredMsg = t("auto_te.no_registered_biometric_pa_39a3dcfce4", "No registered biometric passkey found. Please sign in with your password.");
        setErrorMsg(noCredMsg);
        toast.info(t("auto_te.password_login_required_2bfe584c90", "Password Login Required"), noCredMsg);
        setBiometricLoading(false);
        return;
      }

      setBioModalAccount(accountToUse);
      setBioModalTargetCid(targetCredentialId);
      setBioModalError('');
      setShowBioLoginModal(true);
      await executeBiometricAuth(accountToUse, targetCredentialId);
    } catch (err) {
      console.error(err);
      setBiometricLoading(false);
    }
  };

  const executeBiometricAuth = async (accountToUse, targetCid) => {
    setBiometricLoading(true);
    setBioModalError('');
    try {
      const result = await authenticateWithBiometrics(targetCid);
      
      if (!result.success) {
        setBiometricLoading(false);
        if (result.noCredential) {
          const noCredMsg = t("auto_te.no_passkey_found_on_this_d_b1299aed2b", "No passkey found on this device. Please sign in with your password.");
          setBioModalError(noCredMsg);
          return;
        }

        if (result.cancelled) {
          const cancelMsg = t("auto_te.biometric_scan_was_cancell_f9f55da56f", "Biometric scan was cancelled. Please try again.");
          setBioModalError(cancelMsg);
          return;
        }

        setBioModalError(result.error || (t("auto_te.biometric_authentication_f_0ee2f78587", "Biometric authentication failed.")));
        return;
      }

      setShowBioLoginModal(false);
      isLoggingInRef.current = true;
      const loggedUser = await biometricLogin(accountToUse, result.credential_id);
      setSuccessUser(loggedUser);
      toast.success(
        t('auth.login.welcome_back_toast', 'Welcome Back!'),
        t('auth.login.login_success', 'Biometric identity verified successfully.')
      );
      setShowSuccess(true);
    } catch (err) {
      isLoggingInRef.current = false;
      console.error('Biometric authentication failed:', err);
      const raw = err.response?.data?.detail;
      const msg = typeof raw === 'string' ? raw : (t("auto_te.biometric_sign_in_failed_7852d9b6de", "Biometric sign-in failed."));
      setBioModalError(msg);
      toast.error('Biometric Login Failed', msg);
    } finally {
      setBiometricLoading(false);
    }
  };

  // ── Firebase Google 1-Tap Sign-In ──
  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setErrorMsg('');
    try {
      isLoggingInRef.current = true;
      const loggedUser = await googleLogin(role);
      setSuccessUser(loggedUser);
      toast.success(
        t('auth.login.welcome_back_toast', 'Welcome Back!'),
        t('auth.login.login_success', 'Google identity verified successfully.')
      );
      setShowSuccess(true);
    } catch (err) {
      isLoggingInRef.current = false;
      console.error('Google sign-in error:', err);
      const msg = err.response?.data?.detail || err.message || (t("auto_te.google_sign_in_failed_c8658f2f64", "Google sign-in failed."));
      setErrorMsg(msg);
      toast.error('Google Sign-In', msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <>
      {showSuccess && (
        <LoginSuccessOverlay
          userName={successUser?.name || successUser?.username || email.split('@')[0] || 'Farmer'}
          userRole={successUser?.role || role}
          isBiometric={Boolean(bioModalAccount)}
          onDone={handleSuccessDone}
        />
      )}

      {/* Fullscreen Golden Dawn Agricultural Backdrop (Concept 1) */}
      <main 
        className="relative min-h-screen w-full flex flex-col sm:flex-row items-center justify-center p-4 sm:p-6 bg-cover bg-center select-none overflow-x-hidden"
        style={{ backgroundImage: `url('/images/farmer_auth_bg.webp')` }}
      >
        {/* Scenic Darkening Scrim for High Outdoor Contrast & Readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-slate-950/75 backdrop-blur-[2px] pointer-events-none" />

        {/* Top Navigation Bar: Return to Main Page + Language Switcher */}
        <div className="w-full max-w-md sm:max-w-none flex items-center justify-between mb-2 sm:mb-0 sm:absolute sm:top-6 sm:left-6 sm:right-6 z-30 pointer-events-none">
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
          className="w-full max-w-md rounded-3xl bg-slate-950/85 backdrop-blur-2xl border-2 border-emerald-500/40 shadow-[0_25px_70px_rgba(0,0,0,0.85)] p-6 sm:p-8 relative overflow-hidden z-10 my-4 text-white"
        >
          {/* Subtle Transparent AgriShield Emblem Watermark in Card Background */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0">
            <AgriShieldWatermark className="w-96 h-96 opacity-[0.14] text-emerald-400" />
          </div>

          <div className="relative z-10">
            {/* Header: Logo & Role Badge */}
            <div className="flex items-center justify-between mb-4">
              <Link to="/" className="inline-flex items-center gap-2.5 group">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-lg shadow-emerald-500/40">
                  <Sprout className="w-6 h-6 text-white" />
                </div>
                <div>
                  <span className="font-black text-white tracking-tight text-xl font-display block drop-shadow-sm">
                    AgriShield <span className="text-emerald-400">AI</span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-300/80 block -mt-0.5">
                    {t("auto_te.smart_agriculture_portal_43d8418a23", "Smart Agriculture Portal")}
                  </span>
                </div>
              </Link>

              <span className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border transition-all ${
                role === 'equipment_provider'
                  ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50 shadow-[0_0_12px_rgba(99,102,241,0.4)]'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
              }`}>
                {role === 'equipment_provider' ? (t("auto_te.provider_27703c8f15", "Provider")) : (t("auto_te.farmer_8bf7aa45ee", "Farmer"))}
              </span>
            </div>

            {/* Welcoming Heading */}
            <div className="mt-2 mb-5">
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight drop-shadow-sm">
                {t("auto_te.welcome_back_d6504885eb", "Welcome Back")}
              </h1>
              <p className="text-xs font-semibold text-slate-300 mt-1">
                {t("auto_te.don_t_have_an_account_yet_07557093cc", "Don't have an account yet?")}{' '}
                <Link to="/register" className="inline-flex items-center min-h-[24px] py-0.5 font-black text-emerald-400 hover:text-emerald-300 underline underline-offset-2">
                  {t("auto_te.create_account_739405e73c", "Create Account")}
                </Link>
              </p>
            </div>

            {/* ── ROLE SWITCHER WITH SMOOTH SLIDING PILL (Farmer vs Equipment Provider) ── */}
            <div className="mb-5 p-1.5 rounded-2xl bg-black/40 border border-white/15 grid grid-cols-2 gap-2 relative">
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
                    className={`relative flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-colors cursor-pointer z-10 ${
                      isSelected ? 'text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="login-role-pill"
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

            {/* Quick Biometric 1-Tap Sign-In Box (If Device Supports) */}
            {biometricSupported && (
              <div className="mb-5">
                <button
                  type="button"
                  disabled={biometricLoading || loading}
                  onClick={handleBiometricSignIn}
                  className="w-full p-3 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border-2 border-emerald-400/50 text-white font-black text-xs flex items-center justify-between transition-all cursor-pointer active:scale-[0.99] shadow-[0_0_15px_rgba(16,185,129,0.25)]"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-1.5 rounded-xl bg-emerald-500 text-white shadow-md shadow-emerald-500/50">
                      {biometricLoading ? <ScanFace className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
                    </div>
                    <span className="font-extrabold text-white text-sm">
                      {t("auto_te.1_tap_biometric_sign_in_93e92b866a", "1-Tap Biometric Sign In")}
                    </span>
                  </div>
                  <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-md bg-emerald-400 text-slate-950 shadow-xs">
                    Fast
                  </span>
                </button>

                <div className="relative my-4 flex items-center justify-center">
                  <div className="w-full border-t border-white/20" />
                  <span className="absolute px-3 bg-slate-950 text-[10px] font-black text-slate-300 uppercase tracking-widest">
                    {t("auto_te.or_with_password_a2dc4854d6", "OR WITH PASSWORD")}
                  </span>
                </div>
              </div>
            )}

            {/* Error Message Alert with Shake Micro-Interaction */}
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

            {/* Credentials Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Bot Trap */}
              <input
                type="text"
                name="website"
                value={botTrap}
                onChange={(e) => setBotTrap(e.target.value)}
                style={{ display: 'none' }}
                tabIndex={-1}
                autoComplete="off"
              />

              {/* Phone Number, Email, or Username Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm">
                  {t("auth_pin.login_identifier_label", "Phone Number or Username")}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-emerald-600">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("auth_pin.login_identifier_placeholder", "e.g. 9876543210 or farmer1")}
                    className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                  />
                </div>
              </div>

              {/* PIN or Password Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-extrabold text-white tracking-wide drop-shadow-sm">
                    {t("auth_pin.login_pin_label", "PIN or Password")}
                  </label>
                  <Link to="/forgot-password" className="inline-flex items-center min-h-[24px] py-0.5 text-xs font-extrabold text-emerald-400 hover:text-emerald-300">
                    {t("auto_te.forgot_password_38c8c1f415", "Forgot Password?")}
                  </Link>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-emerald-600">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-11 py-3.5 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 shadow-md transition-all outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? t('auth.hide_password', 'Hide password') : t('auth.show_password', 'Show password')}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 min-h-[24px] py-1 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-6 h-6 p-1 rounded border-slate-300 text-emerald-500 focus:ring-emerald-400 accent-emerald-500"
                  />
                  <span>{t("auto_te.remember_me_on_this_phone_d19cdd8b04", "Remember me on this phone")}</span>
                </label>
              </div>

              {/* Submit Action Button */}
              <div className="pt-2">
                <Button
                  type="submit"
                  loading={loading}
                  className={`w-full py-4 rounded-2xl font-black text-sm uppercase tracking-wider text-white shadow-xl transition-all duration-300 cursor-pointer active:scale-[0.99] border ${
                    role === 'equipment_provider'
                      ? 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 shadow-[0_0_25px_rgba(99,102,241,0.55)] border-indigo-300/40'
                      : 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 shadow-[0_0_25px_rgba(16,185,129,0.55)] border-emerald-300/40'
                  }`}
                >
                  {loading
                    ? (t("auto_te.signing_in_4381b667ec", "Signing in..."))
                    : (t("auto_te.login_to_field_eeca84e677", "LOGIN TO FIELD"))}
                </Button>
              </div>

              {/* Prominent Create Account Button directly under Sign In */}
              <div>
                <Link
                  to="/register"
                  data-testid="login-create-account-btn"
                  className="w-full py-3.5 px-4 rounded-2xl border-2 border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 hover:text-white font-black text-xs sm:text-sm tracking-wide flex items-center justify-center gap-2.5 transition-all duration-200 active:scale-[0.99] shadow-lg shadow-emerald-950/30"
                >
                  <UserPlus className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{t("auth_pin.new_user_create_account", "New User? Create Account")}</span>
                  <ArrowRight className="w-4 h-4 text-emerald-300 shrink-0" />
                </Link>
              </div>

              {/* Or Divider */}
              <div className="relative my-3 flex items-center justify-center">
                <div className="border-t border-white/20 w-full" />
                <span className="bg-slate-900/90 px-3 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                  {t("auto_te.or_1d00e7dce6", "OR")}
                </span>
                <div className="border-t border-white/20 w-full" />
              </div>

              {/* Google 1-Tap Sign-In Button */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading || googleLoading}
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
                    ? (t("auto_te.connecting_to_google_2314cc4fd9", "Connecting to Google...")) 
                    : (t("auto_te.continue_with_google_a7f3dfc629", "Continue with Google"))}
                </span>
              </button>
            </form>

            {/* Bottom Footer Info (Cleaned: removed '256-bit SSL Protected') */}
            <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-center text-xs font-bold text-slate-300">
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                AgriShield Guard v2.0
              </span>
            </div>
          </div>
        </motion.div>
      </main>

      {/* Biometric Guidance Modal */}
      <FarmerBiometricModal
        isOpen={showBioLoginModal}
        onClose={() => setShowBioLoginModal(false)}
        mode="login"
        accountName={bioModalAccount}
        onStartScan={() => executeBiometricAuth(bioModalAccount, bioModalTargetCid)}
        isScanning={biometricLoading}
        errorMsg={bioModalError}
      />
    </>
  );
};

export default LoginPage;
