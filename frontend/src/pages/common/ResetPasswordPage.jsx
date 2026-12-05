import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import API from '../../services/api';
import { Button } from '../../components/ui/index';

const ResetPasswordPage = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!token) {
      setErrorMsg(t('auth.reset.missing_token', 'Password reset link is missing or incomplete. Please request a new reset email.'));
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
      const res = await API.post('/api/auth/reset-password-confirm', {
        token,
        new_password: newPassword,
      });
      setSuccessMsg(
        res?.data?.message ||
          t('auth.reset.success_msg', 'Your password has been updated successfully. You can now sign in.')
      );
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : t('auth.reset.failed_msg', 'Reset link is invalid or has expired. Please request a new reset.')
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
        className="relative z-10 w-full max-w-md rounded-3xl bg-slate-900/90 backdrop-blur-xl border border-white/15 shadow-2xl p-6 sm:p-8 text-white"
      >
        <div className="flex items-center justify-between mb-6">
          <Link to="/" className="inline-flex items-center gap-2.5 group">
            <div className="p-2 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg">
              <Sprout className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="text-base font-black text-white tracking-tight block">
                AgriShield <span className="text-emerald-400">AI</span>
              </span>
              <span className="text-[10px] font-bold text-emerald-300/80 block -mt-0.5">
                {t('auth.reset.portal_subtitle', 'Set New Password')}
              </span>
            </div>
          </Link>
        </div>

        <div className="mb-5">
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
            <KeyRound className="w-6 h-6 text-emerald-400 shrink-0" />
            <span>{t('auth.reset.title', 'Create New Password')}</span>
          </h1>
          <p className="text-xs font-semibold text-slate-300 mt-1.5 leading-relaxed">
            {t('auth.reset.subtitle', 'Enter a new password for your AgriShield account to complete your reset.')}
          </p>
        </div>

        {successMsg ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-100 text-xs font-semibold flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{successMsg}</p>
            </div>
            <Link
              to="/login"
              className="w-full min-h-[44px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <span>{t('auth.reset.sign_in_btn', 'Sign In With New Password')}</span>
            </Link>
          </div>
        ) : !token ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold leading-relaxed">
              {t('auth.reset.missing_token', 'Password reset link is missing or incomplete. Please request a new reset email.')}
            </div>
            <Link
              to="/forgot-password"
              className="w-full min-h-[44px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <span>{t('auth.reset.request_new_btn', 'Request Reset Link')}</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="reset-new-password" className="block text-xs font-extrabold text-white">
                {t('auth.reset.new_password_label', 'New Password')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reset-new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-11 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t('auth.hide_password', 'Hide password') : t('auth.show_password', 'Show password')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reset-confirm-password" className="block text-xs font-extrabold text-white">
                {t('auth.reset.confirm_password_label', 'Confirm New Password')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reset-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
                />
              </div>
            </div>

            <Button
              type="submit"
              loading={loading}
              className="w-full py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-xl"
            >
              {t('auth.reset.submit_btn', 'Update Password')}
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
        )}
      </motion.div>
    </main>
  );
};

export default ResetPasswordPage;
