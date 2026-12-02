import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  FileSpreadsheet,
  Download,
  Share2,
  X,
  CheckCircle,
  Truck,
  Receipt,
  Scale
} from 'lucide-react';
import {
  exportEquipmentRentalVoucherPDF,
  exportProviderFleetLedgerCSV,
  exportFarmerKhataCSV
} from '../../utils/exportReportingHub';
import { buildWhatsAppLink } from '../../utils/audioChime';
import { useToast } from '../ui/toast';

export default function UniversalExportModal({
  isOpen,
  onClose,
  defaultType = 'voucher',
  contextData = {}
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [exportType, setExportType] = useState(defaultType); // 'voucher' | 'fleet' | 'khata'
  const [isExporting, setIsExporting] = useState(false);

  const handleDownload = async () => {
    setIsExporting(true);
    try {
      if (exportType === 'voucher') {
        exportEquipmentRentalVoucherPDF({
          bookingId: contextData.bookingId || 'BK-1042',
          machineTitle: contextData.machineTitle || 'John Deere 5050D 4WD Tractor',
          machineType: contextData.machineType || 'Tractor',
          farmerName: contextData.farmerName || 'Ravi Kumar',
          farmerPhone: contextData.farmerPhone || '+91 98765 43210',
          providerName: contextData.providerName || 'Srinivasa Agro Rentals',
          hoursWorked: contextData.hoursWorked || 8,
          hourlyRate: contextData.hourlyRate || 950,
          advancePaid: contextData.advancePaid || 2000,
        });
        toast.success(
          t('export.success_title', 'PDF Voucher Generated'),
          t('export.success_voucher', 'Official equipment rental receipt downloaded successfully.')
        );
      } else if (exportType === 'fleet') {
        exportProviderFleetLedgerCSV({
          providerName: contextData.providerName || 'Srinivasa Agro Fleet',
          bookings: contextData.bookings || [],
        });
        toast.success(
          t('export.success_title', 'Fleet Ledger Exported'),
          t('export.success_fleet', 'Excel/CSV machinery utilization ledger downloaded.')
        );
      } else if (exportType === 'khata') {
        exportFarmerKhataCSV({
          farmerName: contextData.farmerName || 'AgriShield Farmer',
          entries: contextData.entries || [],
        });
        toast.success(
          t('export.success_title', 'Khata Sheet Exported'),
          t('export.success_khata', 'Seasonal crop ledger exported for bank KCC verification.')
        );
      }
      onClose();
    } catch (err) {
      toast.error('Export Failed', err.message || 'Could not generate report.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleWhatsAppShare = () => {
    let msg = `🌾 *AgriShield AI Official Farm Report*\n`;
    if (exportType === 'voucher') {
      msg += `🚜 *Equipment Rental Voucher*: ${contextData.bookingId || 'BK-1042'}\n`;
      msg += `• Machine: ${contextData.machineTitle || 'John Deere 5050D'}\n`;
      msg += `• Farmer: ${contextData.farmerName || 'Ravi Kumar'}\n`;
      msg += `• Net Balance: ₹${((contextData.hoursWorked || 8) * (contextData.hourlyRate || 950) - (contextData.advancePaid || 2000)).toLocaleString('en-IN')}\n`;
    } else if (exportType === 'fleet') {
      msg += `📊 *Fleet Ledger Summary*: ${contextData.providerName || 'Agro Rentals'}\n`;
      msg += `• Monthly machinery hours and diesel logs recorded.\n`;
    } else {
      msg += `📝 *Farm Khata Statement*: Verified seasonal cost sheet.\n`;
    }
    msg += `\nVerified on AgriShield AI Platform.`;

    const url = buildWhatsAppLink('', msg);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
        />

        {/* Modal Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 z-10 space-y-5"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {t('export.modal_title', 'Formal Reporting & Export Hub')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('export.modal_sub', 'Download bank-ready official PDF vouchers and Excel CSV ledgers.')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Report Options Selector */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
              {t('export.select_format', 'Select Report Document:')}
            </label>

            {/* Option 1: PDF Rental Voucher */}
            <button
              type="button"
              onClick={() => setExportType('voucher')}
              className={`w-full flex items-center justify-between p-3.5 rounded-2xl text-left border transition-all ${
                exportType === 'voucher'
                  ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-900 dark:text-slate-100">
                    {t('export.voucher_title', 'Equipment Rental Voucher (PDF)')}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('export.voucher_desc', 'Official A4 receipt with QR code, advance paid & signature blocks.')}
                  </p>
                </div>
              </div>
              {exportType === 'voucher' && (
                <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
            </button>

            {/* Option 2: Fleet Ledger CSV */}
            <button
              type="button"
              onClick={() => setExportType('fleet')}
              className={`w-full flex items-center justify-between p-3.5 rounded-2xl text-left border transition-all ${
                exportType === 'fleet'
                  ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-900 dark:text-slate-100">
                    {t('export.fleet_title', 'Fleet Operations Ledger (Excel / CSV)')}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('export.fleet_desc', 'Machinery utilization, diesel liters, driver wage, and net pocket profit.')}
                  </p>
                </div>
              </div>
              {exportType === 'fleet' && (
                <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
            </button>

            {/* Option 3: Farmer Khata CSV */}
            <button
              type="button"
              onClick={() => setExportType('khata')}
              className={`w-full flex items-center justify-between p-3.5 rounded-2xl text-left border transition-all ${
                exportType === 'khata'
                  ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-900 dark:text-slate-100">
                    {t('export.khata_title', 'Farmer Seasonal Khata Cost Sheet (Excel / CSV)')}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('export.khata_desc', 'Bank KCC crop loan statement with itemized inflow & expense outflow.')}
                  </p>
                </div>
              </div>
              {exportType === 'khata' && (
                <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
            </button>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={handleDownload}
              disabled={isExporting}
              className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-extrabold text-xs text-white bg-emerald-600 hover:bg-emerald-700 shadow-md shadow-emerald-600/20 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? t('export.generating', 'Generating Document...') : t('export.download_btn', 'Download Official File')}</span>
            </button>

            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl font-bold text-xs text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title="Share report summary on WhatsApp"
            >
              <Share2 className="w-4 h-4 text-emerald-500" />
              <span className="hidden sm:inline">WhatsApp</span>
            </button>
          </div>
        </motion.div>
      </div>
      )}
    </AnimatePresence>
  );
}
