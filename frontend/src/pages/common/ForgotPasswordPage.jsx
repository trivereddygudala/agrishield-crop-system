import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, Phone, ShieldAlert, ShieldCheck, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import API from '../../services/api';
import { Button } from '../../components/ui/index';

const ForgotPasswordPage = () => {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [notes, setNotes] = useState('');
  const [botTrap, setBotTrap] = useState('');
  const [checkResult, setCheckResult] = useState(null);
  const [submittedData, setSubmittedData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');

  const handleCheckAccount = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmed = identifier.trim();
    if (trimmed.length < 2) {
      setErrorMsg(t('auth.forgot.invalid_identifier', 'Please enter your username or registered email.'));
      return;
    }

    setLoading(true);
    try {
      const res = await API.post('/api/auth/forgot-password/check', {
        identifier: trimmed,
        contact_phone: contactPhone.trim() || undefined,
        bot_trap: botTrap || undefined,
      });
      setCheckResult(res?.data || { verified: false, review_mode: true });
      setStep(2);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : t('auth.forgot.failed_msg', 'Unable to submit password-reset request right now. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmed = identifier.trim();
    if (trimmed.length < 2) {
      setStep(1);
      setErrorMsg(t('auth.forgot.invalid_identifier', 'Please enter your username or registered email.'));
      return;
    }
    if (newPassword.length < 4) {
      setErrorMsg(t('auth.reset.too_short', 'Password must be at least 4 characters long.'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg(t('auth.reset.mismatch', 'Passwords do not match.'));
      return;
    }

    setLoading(true);
    try {
      const res = await API.post('/api/auth/forgot-password', {
        identifier: trimmed,
        contact_phone: contactPhone.trim() || undefined,
        notes: notes.trim() || undefined,
        new_password: newPassword,
        bot_trap: botTrap || undefined,
      });
      setSubmittedData(res?.data || null);
      setSubmittedMsg(
        res?.data?.message ||
          t(
            'auth.forgot.submitted_msg',
            'If an account matches those details, a password-reset link or support ticket has been processed for AgriShield Support.'
          )
      );
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : t('auth.forgot.failed_msg', 'Unable to submit password-reset request right now. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="relative min-h-screen w-full flex items-center justify-center p-4 sm:p-6 bg-cover bg-center overflow-x-hidden"
      style={{ backgroundImage: `url('/images/farmer_auth_bg.webp')` }}
    >
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/65 to-slate-950/80 backdrop-blur-[2px] pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-md rounded-3xl bg-slate-950/85 backdrop-blur-2xl border-2 border-emerald-500/40 shadow-[0_25px_70px_rgba(0,0,0,0.85)] p-6 sm:p-8 relative z-10 text-white"
      >
        <div className="flex items-center justify-between mb-5">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-lg shadow-emerald-500/40">
              <Sprout className="w-6 h-6 text-white" />
            </div>
            <div>
              <span className="font-black text-white tracking-tight text-xl block">
                AgriShield <span className="text-emerald-400">AI</span>
              </span>
              <span className="text-[10px] font-bold text-emerald-300/80 block -mt-0.5">
                {t('auth.forgot.portal_subtitle', 'Account Recovery')}
              </span>
            </div>
          </Link>
        </div>

        <div className="mb-4">
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
            <KeyRound className="w-6 h-6 text-emerald-400 shrink-0" />
            <span>{t('auth.forgot.title', 'Reset Password')}</span>
          </h1>
          <p className="text-xs font-semibold text-slate-300 mt-1.5 leading-relaxed">
            {step === 1
              ? t(
                  'auth.forgot.subtitle',
                  'Enter your username or email and registered phone number to verify your account.'
                )
              : t(
                  'auth.forgot.step2_subtitle',
                  'Choose your new password. It will stay safely encrypted until an administrator approves your request.'
                )}
          </p>
        </div>

        {!submittedMsg && (
          <div className="mb-5 grid grid-cols-2 gap-2" aria-label="Password reset steps">
            <div
              className={`px-3 py-2 rounded-xl border text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${
                step === 1
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300/80'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 font-black text-[10px] flex items-center justify-center shrink-0">
                1
              </span>
              <span className="truncate">{t('auth.forgot.step1_label', 'Verify Account')}</span>
            </div>
            <div
              className={`px-3 py-2 rounded-xl border text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${
                step === 2
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full font-black text-[10px] flex items-center justify-center shrink-0 ${
                  step === 2 ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                }`}
              >
                2
              </span>
              <span className="truncate">{t('auth.forgot.step2_label', 'Set New Password')}</span>
            </div>
          </div>
        )}

        {submittedMsg ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-100 text-xs font-semibold flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5 leading-relaxed">
                <p>{submittedMsg}</p>
                {submittedData?.approval_required && (
                  <p className="text-[11px] text-emerald-200/90">
                    {t(
                      'auth.forgot.approval_pending_note',
                      'Once AgriShield Admin approves this request, your chosen password will activate immediately.'
                    )}
                  </p>
                )}
                {submittedData?.email_sent && (
                  <p className="text-[11px] text-sky-200/90">
                    {t(
                      'auth.forgot.email_dispatched_note',
                      'A reset link email was also sent to your registered inbox.'
                    )}
                  </p>
                )}
              </div>
            </div>
            <Link
              to="/login"
              className="w-full min-h-[44px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('auth.forgot.back_to_login', 'Back to Login')}</span>
            </Link>
          </div>
        ) : step === 1 ? (
          <form onSubmit={handleCheckAccount} className="space-y-4">
            <input
              type="text"
              name="website"
              value={botTrap}
              onChange={(e) => setBotTrap(e.target.value)}
              style={{ display: 'none' }}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
            />

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="forgot-identifier" className="block text-xs font-extrabold text-white">
                {t('auth_pin.forgot_identifier_label', 'Phone Number, Username or Email')}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="forgot-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={t('auth_pin.forgot_identifier_placeholder', 'e.g. 9876543210 or farmer1')}
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="forgot-phone" className="block text-xs font-extrabold text-white">
                {t('auth.forgot.phone_label', 'Registered / WhatsApp Phone (Recommended)')}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="forgot-phone"
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder={t('auth.forgot.phone_placeholder', '10-digit mobile number')}
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
                />
              </div>
            </div>

            <Button
              type="submit"
              loading={loading}
              className="w-full py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-xl"
            >
              {t('auth.forgot.verify_btn', 'Verify & Continue')}
            </Button>

            <div className="pt-2 flex items-center justify-between text-xs font-bold">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 min-h-[24px] py-1 text-emerald-400 hover:text-emerald-300"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('auth.forgot.back_to_login', 'Back to Login')}</span>
              </Link>
              <span className="flex items-center gap-1.5 text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                AgriShield Guard v2.0
              </span>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div
              className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                checkResult?.verified
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-black">
                  {checkResult?.verified ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
                  )}
                  <span>
                    {checkResult?.verified
                      ? t('auth.forgot.verified_badge', 'Account & Phone Verified')
                      : t('auth.forgot.review_badge', 'Admin Review Required')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setErrorMsg('');
                    setCheckResult(null);
                  }}
                  className="text-[11px] font-extrabold underline text-white/90 hover:text-white cursor-pointer"
                >
                  {t('auth.forgot.edit_details_btn', 'Change')}
                </button>
              </div>
              <p className="text-[11px] leading-relaxed opacity-90">
                {checkResult?.verified && checkResult?.display_name
                  ? `${checkResult.display_name} (${identifier.trim()}) — `
                  : ''}
                {checkResult?.message ||
                  t(
                    'auth.forgot.review_mode_note',
                    'Enter your desired new password below. An administrator will verify and approve your request.'
                  )}
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="forgot-new-password" className="block text-xs font-extrabold text-white">
                {t('auth.reset.new_password_label', 'New Password')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="forgot-new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('auth.reset.new_password_placeholder', 'Enter at least 4 characters')}
                  className="w-full pl-10 pr-11 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="forgot-confirm-password" className="block text-xs font-extrabold text-white">
                {t('auth.reset.confirm_password_label', 'Confirm New Password')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="forgot-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t('auth.reset.confirm_password_placeholder', 'Re-enter new password')}
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="forgot-notes" className="block text-xs font-extrabold text-white">
                {t('auth.forgot.notes_label', 'Additional Details (Optional)')}
              </label>
              <textarea
                id="forgot-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('auth.forgot.notes_placeholder', 'Village / District or account notes')}
                className="w-full px-4 py-2.5 rounded-2xl bg-white text-slate-950 font-semibold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setErrorMsg('');
                }}
                className="px-4 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-black text-xs uppercase tracking-wider border border-white/15 transition-colors cursor-pointer"
              >
                {t('auth.forgot.back_step_btn', 'Back')}
              </button>
              <Button
                type="submit"
                loading={loading}
                className="flex-1 py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-xl"
              >
                {t('auth.forgot.submit_approval_btn', 'Submit for Admin Approval')}
              </Button>
            </div>

            <div className="pt-2 flex items-center justify-between text-xs font-bold">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 min-h-[24px] py-1 text-emerald-400 hover:text-emerald-300"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('auth.forgot.back_to_login', 'Back to Login')}</span>
              </Link>
              <span className="flex items-center gap-1.5 text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                AgriShield Guard v2.0
              </span>
            </div>
          </form>
        )}
      </motion.div>
    </main>
  );
};

export default ForgotPasswordPage;
