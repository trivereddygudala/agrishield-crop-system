import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, KeyRound, Mail, Phone, ShieldCheck, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import API from '../../services/api';
import { Button } from '../../components/ui/index';

const ForgotPasswordPage = () => {
  const { t } = useTranslation();
  const [identifier, setIdentifier] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [botTrap, setBotTrap] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmed = identifier.trim();
    if (trimmed.length < 2) {
      setErrorMsg(t('auth.forgot.invalid_identifier', 'Please enter your username or registered email.'));
      return;
    }

    setLoading(true);
    try {
      const res = await API.post('/api/auth/forgot-password', {
        identifier: trimmed,
        contact_phone: contactPhone.trim() || undefined,
        notes: notes.trim() || undefined,
        bot_trap: botTrap || undefined,
      });
      setSubmittedMsg(
        res?.data?.message ||
          t(
            'auth.forgot.submitted_msg',
            'If an account matches those details, a password-reset link or support ticket has been processed for AgriShield Support.'
          )
      );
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

        <div className="mb-5">
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
            <KeyRound className="w-6 h-6 text-emerald-400 shrink-0" />
            <span>{t('auth.forgot.title', 'Reset Password')}</span>
          </h1>
          <p className="text-xs font-semibold text-slate-300 mt-1.5 leading-relaxed">
            {t(
              'auth.forgot.subtitle',
              'Enter your username or email to request a password reset from AgriShield Support.'
            )}
          </p>
        </div>

        {submittedMsg ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-100 text-xs font-semibold flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{submittedMsg}</p>
            </div>
            <Link
              to="/login"
              className="w-full min-h-[44px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('auth.forgot.back_to_login', 'Back to Login')}</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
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
                {t('auth.forgot.identifier_label', 'Username or Email')}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="forgot-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={t('auth.forgot.identifier_placeholder', 'e.g. farmer1 or email@agrishield.com')}
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white text-slate-950 font-bold text-sm placeholder-slate-400 border-2 border-white/50 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/30 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="forgot-phone" className="block text-xs font-extrabold text-white">
                {t('auth.forgot.phone_label', 'WhatsApp / Callback Phone (Recommended)')}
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

            <Button
              type="submit"
              loading={loading}
              className="w-full py-3.5 rounded-2xl font-black text-xs uppercase tracking-wider bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-xl"
            >
              {t('auth.forgot.submit_btn', 'Request Password Reset')}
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

export default ForgotPasswordPage;
