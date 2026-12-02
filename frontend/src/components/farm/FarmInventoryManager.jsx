import React, { useState, useEffect, useMemo, useCallback } from 'react';
import API from '../../services/api';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Package, Plus, Minus, AlertTriangle, Clock, CheckCircle2, PhoneCall, Shield,
  Calendar, Tag, Layers, RefreshCw, Trash2, ArrowUpRight,
  TrendingDown, Search, Filter, ShieldAlert, Sparkles,
  ChevronRight, X, DollarSign, Sprout, Droplets, Wrench,
  Archive, FileText, Check, AlertCircle, ShoppingCart, Info
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatINR } from '../../utils/cropEconomics';
import { Card, Button, Input, Select, Badge } from '../ui/index';

const INVENTORY_CATEGORIES = [
  { id: 'seeds', labelEn: 'Seeds & Nursery', labelTe: 'విత్తనాలు & నర్సరీ మొలకలు', icon: '🌱', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
  { id: 'fertilizer', labelEn: 'Fertilizers & Nutrients', labelTe: 'ఎరువులు & పోషకాలు', icon: '🧪', color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/20' },
  { id: 'pesticide', labelEn: 'Pesticides & Sprays', labelTe: 'పురుగు మందులు & స్ప్రేలు', icon: '🛡️', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
  { id: 'irrigation', labelEn: 'Irrigation Supplies', labelTe: 'డ్రిప్ & పైపుల సామగ్రి', icon: '💧', color: 'text-cyan-400', bg: 'bg-cyan-500/10 border-cyan-500/20' },
  { id: 'tools', labelEn: 'Tools & Implements', labelTe: 'పనిముట్లు & ఉపకరణాలు', icon: '🔧', color: 'text-purple-400', bg: 'bg-purple-500/10 border-purple-500/20' },
  { id: 'machinery', labelEn: 'Machinery Spares & Fuel', labelTe: 'యంత్రాల స్పేర్స్ & డీజిల్', icon: '🚜', color: 'text-orange-400', bg: 'bg-orange-500/10 border-orange-500/20' },
  { id: 'packaging', labelEn: 'Packaging & Crates', labelTe: 'ప్యాకింగ్ సంచులు & క్రేట్లు', icon: '📦', color: 'text-yellow-400', bg: 'bg-yellow-500/10 border-yellow-500/20' },
  { id: 'other', labelEn: 'Other Supplies', labelTe: 'ఇతర సామగ్రి', icon: '📋', color: 'text-slate-400', bg: 'bg-slate-500/10 border-slate-500/20' }
];

const COMMON_UNITS = [
  { value: 'bags', label: 'Bags (బస్తాలు)' },
  { value: 'kg', label: 'Kilograms (kg / కేజీలు)' },
  { value: 'grams', label: 'Grams (g / గ్రాములు)' },
  { value: 'litres', label: 'Litres (L / లీటర్లు)' },
  { value: 'ml', label: 'Millilitres (ml / మిల్లీలీటర్లు)' },
  { value: 'packets', label: 'Packets (ప్యాకెట్లు)' },
  { value: 'bottles', label: 'Bottles (సీసాలు)' },
  { value: 'crates', label: 'Crates (క్రేట్లు)' },
  { value: 'pieces', label: 'Pieces (సంఖ్య / ముక్కలు)' },
  { value: 'metres', label: 'Metres (మీటర్లు)' }
];

export default function FarmInventoryManager({
  farmId,
  farmName = 'My Farm',
  cropName = 'Tomato',
  onClose,
  onNavigateKhata
}) {
  const { t, i18n } = useTranslation();
  const currentLang = (i18n?.language || 'en').split('-')[0].toLowerCase();
  const isTe = currentLang === 'te';

  // State
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successToast, setSuccessToast] = useState('');

  // Filters
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showUseModal, setShowUseModal] = useState(false);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [activeItem, setActiveItem] = useState(null);

  // Form states
  const [formData, setFormData] = useState({
    item_name: '',
    category: 'fertilizer',
    quantity: '',
    unit: 'bags',
    brand: '',
    active_ingredient: '',
    minimum_quantity: '',
    purchase_date: new Date().toISOString().split('T')[0],
    expiry_date: '',
    batch_number: '',
    vendor: '',
    purchase_price: '',
    field_id: 'Field-1',
    crop_name: cropName,
    notes: '',
    record_in_khata: false
  });

  const [useData, setUseData] = useState({
    quantity_used: '',
    activity: 'Field Application',
    field_id: 'Field-1',
    crop_name: cropName,
    notes: ''
  });

  const [restockData, setRestockData] = useState({
    quantity: '',
    purchase_date: new Date().toISOString().split('T')[0],
    purchase_price: '',
    vendor: '',
    batch_number: '',
    expiry_date: '',
    notes: '',
    record_in_khata: false
  });

  const [submitting, setSubmitting] = useState(false);

  // Fetch Inventory and Summary
  const fetchInventory = useCallback(async () => {
    if (!farmId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const [listRes, sumRes] = await Promise.all([
        API.get(`/api/farms/${farmId}/inventory`),
        API.get(`/api/farms/${farmId}/inventory/summary`)
      ]);
      setItems(listRes.data?.items || []);
      setSummary(sumRes.data || null);
    } catch (err) {
      console.warn('Inventory fetch failed, using local fallback state if offline:', err);
      setErrorMsg(t("auto_te.could_not_fetch_inventory__90408d41dd", "Could not fetch inventory from server."));
    } finally {
      setLoading(false);
    }
  }, [farmId, isTe]);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  // Check for prefilled data from Agrochemical Scanner
  useEffect(() => {
    try {
      const prefillRaw = sessionStorage.getItem('agrishield_inventory_prefill');
      if (prefillRaw) {
        const prefill = JSON.parse(prefillRaw);
        setFormData(prev => ({
          ...prev,
          item_name: prefill.item_name || '',
          brand: prefill.brand || '',
          category: prefill.category || 'pesticide',
          active_ingredient: prefill.active_ingredient || '',
          notes: prefill.notes || ''
        }));
        setShowAddModal(true);
        sessionStorage.removeItem('agrishield_inventory_prefill');
        setSuccessToast(t("auto_te.prefilled_scanned_agrochem_061beb6595", "Prefilled scanned agrochemical details. Please confirm quantity to save."));
        setTimeout(() => setSuccessToast(''), 5000);
      }
    } catch (_) {}
  }, [isTe]);

  // Filtered Items
  const filteredItems = useMemo(() => {
    return items.filter(item => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (selectedStatus !== 'all' && item.status !== selectedStatus) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = (item.item_name || '').toLowerCase().includes(q);
        const brandMatch = (item.brand || '').toLowerCase().includes(q);
        const activeMatch = (item.active_ingredient || '').toLowerCase().includes(q);
        if (!nameMatch && !brandMatch && !activeMatch) return false;
      }
      return true;
    });
  }, [items, selectedCategory, selectedStatus, searchQuery]);

  // Handle Add Item
  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!formData.item_name.trim()) {
      setErrorMsg(t("auto_te.please_enter_item_name_7980e098df", "Please enter item name."));
      return;
    }
    const qty = parseFloat(formData.quantity);
    if (isNaN(qty) || qty < 0) {
      setErrorMsg(t("auto_te.please_enter_a_valid_quant_5150946c51", "Please enter a valid quantity >= 0."));
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const payload = {
        item_name: formData.item_name.trim(),
        category: formData.category,
        quantity: qty,
        unit: formData.unit,
        brand: formData.brand.trim() || null,
        active_ingredient: formData.active_ingredient.trim() || null,
        minimum_quantity: formData.minimum_quantity ? parseFloat(formData.minimum_quantity) : null,
        purchase_date: formData.purchase_date || null,
        expiry_date: formData.expiry_date || null,
        batch_number: formData.batch_number.trim() || null,
        vendor: formData.vendor.trim() || null,
        purchase_price: formData.purchase_price ? parseFloat(formData.purchase_price) : null,
        field_id: formData.field_id || null,
        crop_name: formData.crop_name || null,
        notes: formData.notes.trim() || null,
        record_in_khata: Boolean(formData.record_in_khata && formData.purchase_price && parseFloat(formData.purchase_price) > 0)
      };

      await API.post(`/api/farms/${farmId}/inventory`, payload);
      setShowAddModal(false);
      setFormData({
        item_name: '',
        category: 'fertilizer',
        quantity: '',
        unit: 'bags',
        brand: '',
        active_ingredient: '',
        minimum_quantity: '',
        purchase_date: new Date().toISOString().split('T')[0],
        expiry_date: '',
        batch_number: '',
        vendor: '',
        purchase_price: '',
        field_id: 'Field-1',
        crop_name: cropName,
        notes: '',
        record_in_khata: false
      });
      setSuccessToast(t("auto_te.material_added_to_inventor_f1762d6d42", "Material added to inventory successfully!"));
      setTimeout(() => setSuccessToast(''), 4000);
      fetchInventory();
    } catch (err) {
      const msg = err.response?.data?.detail || err.message;
      setErrorMsg(msg || (t("auto_te.failed_to_add_inventory_it_025612ebe7", "Failed to add inventory item.")));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Use Stock
  const handleUseStock = async (e) => {
    e.preventDefault();
    if (!activeItem) return;
    const qtyUsed = parseFloat(useData.quantity_used);
    if (isNaN(qtyUsed) || qtyUsed <= 0) {
      setErrorMsg(t("auto_te.quantity_used_must_be_grea_e538700545", "Quantity used must be greater than zero."));
      return;
    }
    if (qtyUsed > activeItem.quantity) {
      setErrorMsg(t("auto_te.cannot_use_more_than_curre_834ac87dea", { defaultValue: "Cannot use more than current stock ({{v0}} {{v1}}).", v0: activeItem.quantity, v1: activeItem.unit }));
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      await API.post(`/api/farms/${farmId}/inventory/${activeItem.id}/use`, {
        quantity_used: qtyUsed,
        activity: useData.activity || 'Field Application',
        field_id: useData.field_id || null,
        crop_name: useData.crop_name || null,
        notes: useData.notes.trim() || null
      });
      setShowUseModal(false);
      setUseData({
        quantity_used: '',
        activity: 'Field Application',
        field_id: 'Field-1',
        crop_name: cropName,
        notes: ''
      });
      setSuccessToast(t("auto_te.material_usage_logged_succ_7c7a80713d", "Material usage logged successfully!"));
      setTimeout(() => setSuccessToast(''), 4000);
      fetchInventory();
    } catch (err) {
      const msg = err.response?.data?.detail || err.message;
      setErrorMsg(msg || (t("auto_te.failed_to_log_usage_fb1559bcfe", "Failed to log usage.")));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Restock
  const handleRestock = async (e) => {
    e.preventDefault();
    if (!activeItem) return;
    const qty = parseFloat(restockData.quantity);
    if (isNaN(qty) || qty <= 0) {
      setErrorMsg(t("auto_te.restock_quantity_must_be_g_884b4dbf4d", "Restock quantity must be greater than zero."));
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      await API.post(`/api/farms/${farmId}/inventory/${activeItem.id}/restock`, {
        quantity: qty,
        purchase_date: restockData.purchase_date || null,
        purchase_price: restockData.purchase_price ? parseFloat(restockData.purchase_price) : null,
        vendor: restockData.vendor.trim() || null,
        batch_number: restockData.batch_number.trim() || null,
        expiry_date: restockData.expiry_date || null,
        notes: restockData.notes.trim() || null,
        record_in_khata: Boolean(restockData.record_in_khata && restockData.purchase_price && parseFloat(restockData.purchase_price) > 0)
      });
      setShowRestockModal(false);
      setRestockData({
        quantity: '',
        purchase_date: new Date().toISOString().split('T')[0],
        purchase_price: '',
        vendor: '',
        batch_number: '',
        expiry_date: '',
        notes: '',
        record_in_khata: false
      });
      setSuccessToast(t("auto_te.stock_restocked_successful_89d8f44dcb", "Stock restocked successfully!"));
      setTimeout(() => setSuccessToast(''), 4000);
      fetchInventory();
    } catch (err) {
      const msg = err.response?.data?.detail || err.message;
      setErrorMsg(msg || (t("auto_te.failed_to_restock_item_ff938da3d7", "Failed to restock item.")));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Archive
  const handleArchive = async (item) => {
    if (!window.confirm(t("auto_te.archive_v0_historical_usag_0e009573be", { defaultValue: "Archive \"{{v0}}\"? Historical usage remains preserved.", v0: item.item_name }))) {
      return;
    }
    try {
      await API.delete(`/api/farms/${farmId}/inventory/${item.id}`);
      setSuccessToast(t("auto_te.item_archived_successfully_257452db6c", "Item archived successfully."));
      setTimeout(() => setSuccessToast(''), 3000);
      fetchInventory();
    } catch (err) {
      setErrorMsg(t("auto_te.failed_to_archive_item_ce92183b31", "Failed to archive item."));
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'out_of_stock':
        return <Badge variant="outline" className="bg-slate-500/10 text-slate-400 border-slate-500/20">{t("auto_te.out_of_stock_e990b6285e", "Out of Stock")}</Badge>;
      case 'expired':
        return <Badge variant="outline" className="bg-rose-500/10 text-rose-400 border-rose-500/20">{t("auto_te.expired_24fe48030f", "Expired")}</Badge>;
      case 'expiring_soon':
        return <Badge variant="outline" className="bg-amber-500/10 text-amber-400 border-amber-500/20">{t("auto_te.expiring_soon_89e39e9f60", "Expiring Soon")}</Badge>;
      case 'low_stock':
        return <Badge variant="outline" className="bg-orange-500/10 text-orange-400 border-orange-500/20">{t("auto_te.low_stock_011b75e510", "Low Stock")}</Badge>;
      default:
        return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20">{t("auto_te.in_stock_69d08bd5f8", "In Stock")}</Badge>;
    }
  };

  const getCategoryMeta = (catId) => {
    return INVENTORY_CATEGORIES.find(c => c.id === catId) || INVENTORY_CATEGORIES[INVENTORY_CATEGORIES.length - 1];
  };

  return (
    <div className="space-y-6">

      {/* Top Banner / Breadcrumb */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-3xl bg-gradient-to-br from-emerald-50 via-teal-50 to-slate-50 dark:from-emerald-950/40 dark:via-slate-900/60 dark:to-slate-950 border border-emerald-200 dark:border-emerald-500/20 shadow-md">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              <Package className="w-5 h-5" />
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {t("auto_te.smart_farm_inventory_manag_7b36c8b234", "Smart Farm Inventory Manager")}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {t("auto_te.physical_material_stock_lo_ed82400c89", { defaultValue: "Physical material stock, low-stock alerts & Khata link for {{v0}}", v0: farmName })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchInventory}
            disabled={loading}
            className="border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer bg-white dark:bg-transparent"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t("auto_te.refresh_63a6a88c06", "Refresh")}</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowAddModal(true)}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer shadow-md shadow-emerald-600/30"
          >
            <Plus className="w-4 h-4 mr-1" />
            <span>{t("auto_te.add_material_83ccac56e0", "+ Add Material")}</span>
          </Button>
        </div>
      </div>

      {/* Notifications / Alerts */}
      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg('')} className="p-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {successToast && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Items */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
            <span>{t("auto_te.total_items_bc906a7564", "Total Items")}</span>
            <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            {summary ? summary.total_items : items.length}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            {t("auto_te.active_stock_entries_50e80c28f0", "Active stock entries")}
          </div>
        </div>

        {/* Low Stock Warning */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
            <span>{t("auto_te.low_stock_011b75e510", "Low Stock")}</span>
            <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
            {summary ? summary.low_stock_count : items.filter(i => i.status === 'low_stock').length}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            {t("auto_te.items_at_or_below_minimum_5ee30542d2", "Items at or below minimum")}
          </div>
        </div>

        {/* Expired / Expiring */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
            <span>{t("auto_te.expiry_alerts_f55dbb3493", "Expiry Alerts")}</span>
            <Clock className="w-4 h-4 text-rose-500 dark:text-rose-400" />
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
            {(summary?.expired_count || 0) + (summary?.expiring_soon_count || 0)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            {summary?.expired_count || 0} {t("auto_te.expired_c4bfb2a0ba", "expired")}, {summary?.expiring_soon_count || 0} {t("auto_te.soon_cd9bd96e12", "soon")}
          </div>
        </div>

        {/* Total Stock Value */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
            <span>{t("auto_te.remaining_stock_value_81cd577ce0", "Remaining Stock Value")}</span>
            <DollarSign className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {formatINR(summary ? summary.total_stock_value : 0)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            {t("auto_te.remaining_stock_basis_56ef43913a", "Remaining stock basis")}
          </div>
        </div>
      </div>

      {/* Seasonal Input Requirement Estimator & Agronomic Benchmark */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-cyan-500/10 border border-emerald-500/25 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black uppercase text-emerald-800 dark:text-emerald-400 tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t("auto_te.seasonal_input_requirement_948ef66971", "Seasonal Input Requirement Estimator")}</span>
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
            ICAR Benchmark
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900/70 border border-emerald-500/15 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">{t("auto_te.recommended_seed_stock_a3f5be4a13", "Recommended Seed Stock")}</span>
            <strong className="text-slate-800 dark:text-slate-100 font-black text-sm block">
              {t("auto_te.certified_hybrid_seeds_fe058c59b7", "Certified Hybrid Seeds")}
            </strong>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              {t("auto_te.ensure_bio_fungicide_seed__e110e6bd73", "Ensure bio-fungicide seed treatment before nursery sowing.")}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900/70 border border-emerald-500/15 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">{t("auto_te.basal_fertilizer_reserve_be00263a7c", "Basal Fertilizer Reserve")}</span>
            <strong className="text-slate-800 dark:text-slate-100 font-black text-sm block">
              {t("auto_te.urea_dap_mop_stocks_635750f569", "Urea, DAP & MOP Stocks")}
            </strong>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              {t("auto_te.store_dry_on_wooden_pallet_0d071c49a8", "Store dry on wooden pallets away from ground dampness.")}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900/70 border border-emerald-500/15 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">{t("auto_te.crop_protection_buffer_55f7cd7433", "Crop Protection Buffer")}</span>
            <strong className="text-slate-800 dark:text-slate-100 font-black text-sm block">
              {t("auto_te.neem_oil_contact_sprays_2f25310b54", "Neem Oil & Contact Sprays")}
            </strong>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              {t("auto_te.keep_1_preventative_spray__9de42eb00d", "Keep 1 preventative spray bottle ready for early infestation.")}
            </p>
          </div>
        </div>
      </div>

      {/* Agrochemical Safe Storage & Triple-Rinse Guide */}
      <div className="p-3.5 rounded-2xl bg-amber-500/10 dark:bg-amber-500/[0.08] border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <div className="space-y-0.5">
            <strong className="text-amber-900 dark:text-amber-300 font-bold block">
              {t("auto_te.agrochemical_safe_storage__aa244c371c", "Agrochemical Safe Storage & Triple-Rinse Protocol")}
            </strong>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {t("auto_te.store_chemicals_locked_awa_5dfa0cd4f5", "Store chemicals locked away from livestock feed and grain. Triple-rinse empty pesticide containers into the spray tank, puncture, and bury safely.")}
            </p>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          {/* Search */}
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={t("auto_te.search_material_chemical_o_a612a32270", "Search material, chemical, or brand...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500/50"
            />
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0">{t("auto_te.status_24a23d7871", "Status:")}</span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500/50 cursor-pointer"
            >
              <option value="all">{t("auto_te.all_statuses_a775fc840b", "All Statuses")}</option>
              <option value="in_stock">{t("auto_te.in_stock_69d08bd5f8", "In Stock")}</option>
              <option value="low_stock">{t("auto_te.low_stock_011b75e510", "Low Stock")}</option>
              <option value="expiring_soon">{t("auto_te.expiring_soon_30d_708f35e5b6", "Expiring Soon (<30d)")}</option>
              <option value="expired">{t("auto_te.expired_24fe48030f", "Expired")}</option>
              <option value="out_of_stock">{t("auto_te.out_of_stock_e990b6285e", "Out of Stock")}</option>
            </select>
          </div>
        </div>

        {/* Category Horizontal Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t("auto_te.all_materials_887a803197", "All Materials")} ({items.length})
          </button>
          {INVENTORY_CATEGORIES.map(cat => {
            const count = items.filter(i => i.category === cat.id).length;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{isTe ? cat.labelTe.split(' ')[0] : cat.labelEn.split(' ')[0]}</span>
                <span className="opacity-70 text-[10px]">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Stock Items Grid */}
      {loading ? (
        <div className="p-12 text-center text-slate-400 text-xs">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-400" />
          <span>{t("auto_te.loading_farm_inventory_c48d84d88e", "Loading farm inventory...")}</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-12 rounded-3xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <Package className="w-10 h-10 mx-auto text-slate-400 dark:text-slate-600" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {t("auto_te.no_inventory_items_found_a847232b73", "No inventory items found")}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t("auto_te.record_your_farm_inputs_se_afb30dca4a", "Record your farm inputs, seeds, fertilizers, or scan bottles to keep track of physical stock.")}
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowAddModal(true)}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            <span>{t("auto_te.add_first_material_f3bc5ee02e", "Add First Material")}</span>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map(item => {
            const catMeta = getCategoryMeta(item.category);
            const isZero = item.quantity <= 0.00001;
            const minQty = item.minimum_quantity;
            const hasMin = minQty !== null && minQty !== undefined;
            const progress = hasMin && minQty > 0 ? Math.min(100, Math.round((item.quantity / minQty) * 100)) : 100;

            return (
              <div
                key={item.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between space-y-3 shadow-xs"
              >
                <div>
                  {/* Top Bar: Category & Status */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider flex items-center gap-1 border ${catMeta.bg}`}>
                      <span>{catMeta.icon}</span>
                      <span className={catMeta.color}>{isTe ? catMeta.labelTe.split(' ')[0] : catMeta.labelEn.split(' ')[0]}</span>
                    </span>
                    {getStatusBadge(item.status)}
                  </div>

                  {/* Item Name & Brand */}
                  <div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                      {item.item_name}
                    </h4>
                    {item.brand && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        {item.brand}
                      </p>
                    )}
                  </div>

                  {/* Quantity Display */}
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        {t("auto_te.available_stock_e525c3b945", "Available Stock")}
                      </span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className={`text-xl font-black ${isZero ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {item.quantity}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                          {item.unit}
                        </span>
                      </div>
                    </div>

                    {item.remaining_stock_value !== null && item.remaining_stock_value > 0 && (
                      <div className="text-right">
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                          {t("auto_te.stock_value_de6f0a4a98", "Stock Value")}
                        </span>
                        <span className="text-xs font-black text-slate-800 dark:text-slate-200 mt-0.5 block">
                          {formatINR(item.remaining_stock_value)}
                        </span>
                        {item.cost_per_unit && (
                          <span className="text-[9px] text-slate-400 dark:text-slate-500">
                            @ ₹{item.cost_per_unit}/{item.unit}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Minimum stock bar */}
                  {hasMin && (
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>{t("auto_te.min_threshold_63b3a89e28", "Min Threshold:")} {minQty} {item.unit}</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            progress <= 50 ? 'bg-rose-500' : progress <= 100 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, progress)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Details / Metas */}
                  <div className="mt-3 space-y-1 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/60 pt-2">
                    {item.active_ingredient && (
                      <div className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400/90 truncate">
                        <span className="font-semibold text-slate-500">{t("auto_te.active_3d091e856c", "Active:")}</span>
                        <span className="truncate">{item.active_ingredient}</span>
                      </div>
                    )}
                    {item.expiry_date && (
                      <div className="flex items-center gap-1 text-[10px]">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span className="text-slate-500">{t("auto_te.expiry_6ae13d44aa", "Expiry:")}</span>
                        <span className={item.status === 'expired' ? 'text-rose-600 dark:text-rose-400 font-bold' : item.status === 'expiring_soon' ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-slate-700 dark:text-slate-300'}>
                          {item.expiry_date}
                        </span>
                      </div>
                    )}
                    {item.vendor && (
                      <div className="text-[10px] text-slate-500 flex items-center justify-between gap-1">
                        <span className="truncate">{t("auto_te.vendor_6e848e0444", "Vendor:")} {item.vendor}</span>
                        <a
                          href="tel:18001801551"
                          className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold flex items-center gap-1 hover:underline shrink-0"
                          title="Call Dealer / Kisan Call Center"
                        >
                          <PhoneCall className="w-2.5 h-2.5" />
                          <span>Call</span>
                        </a>
                      </div>
                    )}
                    {item.category === 'pesticide' && (
                      <div className="flex items-center justify-between text-[10px] pt-1">
                        <span className="font-bold text-slate-500">CIBRC Hazard:</span>
                        <span className="px-1.5 py-0.5 rounded font-black text-[9px] bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950 dark:text-amber-200">
                          🟡 Blue/Yellow Triangle (PPE Required)
                        </span>
                      </div>
                    )}
                    {item.khata_tx_id && (
                      <div className="flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{t("auto_te.recorded_in_farm_khata_d8c2d53f45", "Recorded in Farm Khata")}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isZero}
                      onClick={() => {
                        setActiveItem(item);
                        setUseData(prev => ({ ...prev, quantity_used: '' }));
                        setShowUseModal(true);
                      }}
                      className="px-2.5 py-1 text-xs font-bold border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                    >
                      <Minus className="w-3 h-3 mr-1" />
                      <span>{t("auto_te.use_ad8783089f", "Use")}</span>
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setActiveItem(item);
                        setRestockData(prev => ({ ...prev, quantity: '' }));
                        setShowRestockModal(true);
                      }}
                      className="px-2.5 py-1 text-xs font-bold border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 mr-1" />
                      <span>{t("auto_te.add_111e7bf6f4", "+ Add")}</span>
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={t("auto_te.usage_history_554bcf7de9", "Usage History")}
                      onClick={() => {
                        setActiveItem(item);
                        setShowHistoryModal(true);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title={t("auto_te.archive_item_112c84f740", "Archive Item")}
                      onClick={() => handleArchive(item)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ══════════ MODAL: ADD MATERIAL ══════════ */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="relative max-w-lg w-full bg-slate-900 rounded-3xl p-6 border border-slate-700 shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400"><Plus className="w-4 h-4" /></span>
                <h3 className="font-bold text-white text-base">
                  {t("auto_te.add_new_farm_material_b4cdc4926a", "Add New Farm Material")}
                </h3>
              </div>
              <button onClick={() => setShowAddModal(false)} className="p-1.5 rounded-xl text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleAddItem} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.material_product_name_a6393d36ae", "Material / Product Name *")}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Urea, Arka Rakshak Seeds, Mancozeb"
                    value={formData.item_name}
                    onChange={(e) => setFormData({ ...formData, item_name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.category_39fe0ae62d", "Category *")}
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    {INVENTORY_CATEGORIES.map(c => (
                      <option key={c.id} value={c.id}>{isTe ? c.labelTe : c.labelEn}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.unit_866d692a3f", "Unit *")}
                  </label>
                  <select
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    {COMMON_UNITS.map(u => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.initial_quantity_8fc5a5531a", "Initial Quantity *")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    min="0"
                    placeholder="e.g. 10"
                    value={formData.quantity}
                    onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.minimum_stock_alert_reorde_80fe45769c", "Minimum Stock Alert (Reorder)")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 2"
                    value={formData.minimum_quantity}
                    onChange={(e) => setFormData({ ...formData, minimum_quantity: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.brand_company_c4be7b4568", "Brand / Company")}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. IFFCO, Bayer, Syngenta"
                    value={formData.brand}
                    onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.active_ingredient_60eef6572f", "Active Ingredient")}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Nitrogen 46%, Mancozeb 75%"
                    value={formData.active_ingredient}
                    onChange={(e) => setFormData({ ...formData, active_ingredient: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.purchase_date_286798f285", "Purchase Date")}
                  </label>
                  <input
                    type="date"
                    value={formData.purchase_date}
                    onChange={(e) => setFormData({ ...formData, purchase_date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.expiry_date_5abc7a3ac0", "Expiry Date")}
                  </label>
                  <input
                    type="date"
                    value={formData.expiry_date}
                    onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.total_purchase_price_89543e0e87", "Total Purchase Price (₹)")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 2500"
                    value={formData.purchase_price}
                    onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.vendor_dealer_5ef9ae0396", "Vendor / Dealer")}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Balaji Agro Agency"
                    value={formData.vendor}
                    onChange={(e) => setFormData({ ...formData, vendor: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* B17 Khata Sync Option */}
              {formData.purchase_price && parseFloat(formData.purchase_price) > 0 && (
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-blue-300 block">
                      {t("auto_te.record_this_purchase_in_di_46be44f65a", "Record this purchase in Digital Farm Khata?")}
                    </span>
                    <span className="text-[10px] text-blue-400/80">
                      {t("auto_te.records_v0_expense_linked__1939eb13f6", { defaultValue: "Records ₹{{v0}} expense linked to this stock without duplicates", v0: formData.purchase_price })}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={formData.record_in_khata}
                    onChange={(e) => setFormData({ ...formData, record_in_khata: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <Button variant="outline" size="sm" type="button" onClick={() => setShowAddModal(false)} className="cursor-pointer">
                  {t("auto_te.cancel_ea4788705e", "Cancel")}
                </Button>
                <Button variant="primary" size="sm" type="submit" isLoading={submitting} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer">
                  {t("auto_te.save_stock_1f7261f070", "Save Stock")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════ MODAL: USE STOCK ══════════ */}
      {showUseModal && activeItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative max-w-md w-full bg-slate-900 rounded-3xl p-6 border border-slate-700 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-amber-500/20 text-amber-400"><Minus className="w-4 h-4" /></span>
                <h3 className="font-bold text-white text-base">
                  {t("auto_te.record_material_usage_a6c5111c3f", "Record Material Usage")}
                </h3>
              </div>
              <button onClick={() => setShowUseModal(false)} className="p-1.5 rounded-xl text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <h4 className="text-xs font-black text-white">{activeItem.item_name}</h4>
              <p className="text-[11px] text-slate-400">{activeItem.brand}</p>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-xs text-slate-400 font-semibold">{t("auto_te.current_stock_a1be148d40", "Current Stock:")}</span>
                <span className="text-sm font-black text-emerald-400">{activeItem.quantity} {activeItem.unit}</span>
              </div>
            </div>

            <form onSubmit={handleUseStock} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  {t("auto_te.quantity_used_v0_6e01579aa5", { defaultValue: "Quantity Used ({{v0}}) *", v0: activeItem.unit })}
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  min="0.001"
                  max={activeItem.quantity}
                  placeholder={`Max: ${activeItem.quantity}`}
                  value={useData.quantity_used}
                  onChange={(e) => setUseData({ ...useData, quantity_used: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  {t("auto_te.activity_purpose_7b6c6ff2db", "Activity / Purpose")}
                </label>
                <input
                  type="text"
                  placeholder="e.g. Basal Dose, Top Dressing, Pest Spray"
                  value={useData.activity}
                  onChange={(e) => setUseData({ ...useData, activity: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.field_6f16a5f8ff", "Field")}
                  </label>
                  <input
                    type="text"
                    value={useData.field_id}
                    onChange={(e) => setUseData({ ...useData, field_id: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.crop_d388632d05", "Crop")}
                  </label>
                  <input
                    type="text"
                    value={useData.crop_name}
                    onChange={(e) => setUseData({ ...useData, crop_name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  {t("auto_te.notes_f4c6f851b0", "Notes")}
                </label>
                <textarea
                  rows="2"
                  placeholder="Optional usage notes..."
                  value={useData.notes}
                  onChange={(e) => setUseData({ ...useData, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <Button variant="outline" size="sm" type="button" onClick={() => setShowUseModal(false)} className="cursor-pointer">
                  {t("auto_te.cancel_ea4788705e", "Cancel")}
                </Button>
                <Button variant="primary" size="sm" type="submit" isLoading={submitting} className="bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer">
                  {t("auto_te.confirm_usage_b0b2d4bf7e", "Confirm Usage")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════ MODAL: RESTOCK ══════════ */}
      {showRestockModal && activeItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative max-w-md w-full bg-slate-900 rounded-3xl p-6 border border-slate-700 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-blue-500/20 text-blue-400"><Plus className="w-4 h-4" /></span>
                <h3 className="font-bold text-white text-base">
                  {t("auto_te.restock_material_d59085135f", "Restock Material")}
                </h3>
              </div>
              <button onClick={() => setShowRestockModal(false)} className="p-1.5 rounded-xl text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <h4 className="text-xs font-black text-white">{activeItem.item_name}</h4>
              <p className="text-[11px] text-slate-400">{activeItem.brand}</p>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-xs text-slate-400 font-semibold">{t("auto_te.current_stock_a1be148d40", "Current Stock:")}</span>
                <span className="text-sm font-black text-emerald-400">{activeItem.quantity} {activeItem.unit}</span>
              </div>
            </div>

            <form onSubmit={handleRestock} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  {t("auto_te.quantity_to_add_v0_d78bf4f47c", { defaultValue: "Quantity to Add ({{v0}}) *", v0: activeItem.unit })}
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  min="0.001"
                  placeholder="e.g. 5"
                  value={restockData.quantity}
                  onChange={(e) => setRestockData({ ...restockData, quantity: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.purchase_price_c4dc01a246", "Purchase Price (₹)")}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="Optional ₹"
                    value={restockData.purchase_price}
                    onChange={(e) => setRestockData({ ...restockData, purchase_price: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">
                    {t("auto_te.purchase_date_286798f285", "Purchase Date")}
                  </label>
                  <input
                    type="date"
                    value={restockData.purchase_date}
                    onChange={(e) => setRestockData({ ...restockData, purchase_date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {restockData.purchase_price && parseFloat(restockData.purchase_price) > 0 && (
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-blue-300 block">
                      {t("auto_te.record_in_farm_khata_78071eb3d5", "Record in Farm Khata?")}
                    </span>
                    <span className="text-[10px] text-blue-400/80">
                      {t("auto_te.records_v0_restock_expense_147f12da6e", { defaultValue: "Records ₹{{v0}} restock expense in Khata", v0: restockData.purchase_price })}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={restockData.record_in_khata}
                    onChange={(e) => setRestockData({ ...restockData, record_in_khata: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <Button variant="outline" size="sm" type="button" onClick={() => setShowRestockModal(false)} className="cursor-pointer">
                  {t("auto_te.cancel_ea4788705e", "Cancel")}
                </Button>
                <Button variant="primary" size="sm" type="submit" isLoading={submitting} className="bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer">
                  {t("auto_te.add_stock_eaeb862536", "Add Stock")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════ MODAL: USAGE HISTORY ══════════ */}
      {showHistoryModal && activeItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative max-w-lg w-full bg-slate-900 rounded-3xl p-6 border border-slate-700 shadow-2xl space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-purple-500/20 text-purple-400"><Clock className="w-4 h-4" /></span>
                <div>
                  <h3 className="font-bold text-white text-base leading-tight">
                    {t("auto_te.stock_usage_history_dd1583897a", "Stock Usage History")}
                  </h3>
                  <p className="text-xs text-slate-400">{activeItem.item_name}</p>
                </div>
              </div>
              <button onClick={() => setShowHistoryModal(false)} className="p-1.5 rounded-xl text-slate-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="overflow-y-auto space-y-2 flex-1 pr-1">
              {(!activeItem.usage_history || activeItem.usage_history.length === 0) ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  {t("auto_te.no_previous_usage_recorded_b69174d7b9", "No previous usage recorded for this item.")}
                </div>
              ) : (
                [...activeItem.usage_history].reverse().map((entry, idx) => (
                  <div key={entry.log_id || idx} className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-rose-400">-{entry.quantity_used} {activeItem.unit}</span>
                        <span className="text-xs font-bold text-slate-300">{entry.activity || 'Field Application'}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-1">
                        <span>{entry.date}</span>
                        {entry.crop_name && <span>• {entry.crop_name}</span>}
                        {entry.field_id && <span>• {entry.field_id}</span>}
                      </div>
                      {entry.notes && (
                        <p className="text-[10px] text-slate-400 mt-0.5 italic">"{entry.notes}"</p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-800 shrink-0 flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setShowHistoryModal(false)} className="cursor-pointer">
                {t("auto_te.close_d3d2e61733", "Close")}
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
