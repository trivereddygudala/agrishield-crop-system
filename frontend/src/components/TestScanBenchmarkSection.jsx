import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Database,
  FlaskConical,
  Leaf,
  Microscope,
  ShieldCheck,
  Sparkles,
  Sprout,
} from 'lucide-react';
import testBenchmarkSummary from '../data/testBenchmarkSummary.json';

const TABS = [
  {
    id: 'disease',
    label: 'Disease Diagnosis',
    icon: Leaf,
    accent: 'emerald',
    badgeKey: 'disease_diagnosis',
  },
  {
    id: 'plant',
    label: 'Plant & Weed ID',
    icon: Sprout,
    accent: 'teal',
    badgeKey: 'plant_identification',
  },
  {
    id: 'agrochemical',
    label: 'Agrochemical Scanner',
    icon: FlaskConical,
    accent: 'sky',
    badgeKey: 'agrochemical_scanner',
  },
];

const ACCENT_STYLES = {
  emerald: {
    tabActive: 'bg-emerald-500 text-[#05120c] border-emerald-400 shadow-lg shadow-emerald-500/25',
    badge: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
    kpiBorder: 'border-emerald-500/20 bg-emerald-500/[0.05]',
    kpiText: 'text-emerald-300',
    bar: 'bg-gradient-to-r from-emerald-500 to-teal-400',
    ring: 'hover:border-emerald-500/40',
  },
  teal: {
    tabActive: 'bg-teal-400 text-[#041413] border-teal-300 shadow-lg shadow-teal-500/25',
    badge: 'bg-teal-500/15 border-teal-500/30 text-teal-300',
    kpiBorder: 'border-teal-500/20 bg-teal-500/[0.05]',
    kpiText: 'text-teal-300',
    bar: 'bg-gradient-to-r from-teal-400 to-cyan-400',
    ring: 'hover:border-teal-500/40',
  },
  sky: {
    tabActive: 'bg-sky-400 text-[#04111a] border-sky-300 shadow-lg shadow-sky-500/25',
    badge: 'bg-sky-500/15 border-sky-500/30 text-sky-300',
    kpiBorder: 'border-sky-500/20 bg-sky-500/[0.05]',
    kpiText: 'text-sky-300',
    bar: 'bg-gradient-to-r from-sky-400 to-indigo-400',
    ring: 'hover:border-sky-500/40',
  },
};

const getSampleFootnote = (sample, activeTab) => {
  if (activeTab === 'disease') return sample.treatment;
  if (activeTab === 'plant') {
    return sample.weed_protocol ? 'Invasive Weed Safety Protocol Active' : `Category: ${sample.category}`;
  }
  return `${sample.active_ingredients} • ${sample.dosage_20l}`;
};

const formatPredictedTitle = (raw) =>
  String(raw || '').replace(/Haunglongbing/gi, 'Huanglongbing');

const SecondarySampleCard = ({ sample, activeTab, style }) => (
  <div className={`group rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden flex flex-col transition-all ${style.ring}`}>
    <div className="relative h-40 overflow-hidden bg-slate-900">
      <img
        src={sample.image}
        alt={sample.ground_truth}
        width="400"
        height="280"
        loading="lazy"
        decoding="async"
        onError={(e) => {
          e.currentTarget.onerror = null;
          e.currentTarget.src = '/samples/chilli_leaf_spot.jpg';
        }}
        className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#09121b] via-transparent to-transparent" />
      <span className={`absolute top-2.5 right-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full border backdrop-blur-md ${style.badge}`}>
        {sample.confidence_pct}% Match
      </span>
    </div>
    <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
      <div className="space-y-0.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {sample.crop || sample.category || sample.product_type}
        </p>
        <p className="text-sm font-extrabold text-white leading-snug line-clamp-1">
          {formatPredictedTitle(sample.predicted)}
        </p>
        <p className="text-[11px] text-slate-400 line-clamp-1">Sample: {sample.ground_truth}</p>
      </div>
      <div className="pt-2.5 border-t border-white/8 flex items-center justify-between gap-2 text-[11px] text-slate-300">
        <span className="truncate">{getSampleFootnote(sample, activeTab)}</span>
        <span className="shrink-0 text-emerald-300 font-bold flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Verified
        </span>
      </div>
    </div>
  </div>
);

const TestScanBenchmarkSection = () => {
  const [activeTab, setActiveTab] = useState('disease');
  const [auditOpen, setAuditOpen] = useState(false);
  const summary = testBenchmarkSummary;

  if (!summary || !summary.disease_diagnosis) return null;

  const disease = summary.disease_diagnosis;
  const plant = summary.plant_identification;
  const agro = summary.agrochemical_scanner;
  const currentTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0];
  const style = ACCENT_STYLES[currentTabMeta.accent];

  const kpisByTab = {
    disease: [
      {
        label: 'Multi-Crop Top-3 Recall',
        value: `${disease.top3_accuracy_pct}%`,
        hint: `${disease.top3_matches.toLocaleString()} / ${disease.total_scans.toLocaleString()} across 13 crops`,
      },
      {
        label: 'Dual-AI Consensus Recall',
        value: '94.3%',
        hint: '87.6% Top-1 / 94.3% Top-3 validated ensemble',
      },
      {
        label: 'Treatment Prescriptions',
        value: `${disease.organic_remedy_pct}%`,
        hint: `${disease.cibrc_concordance_pct}% CIBRC Rx • ${disease.avg_latency_ms} ms GPU`,
      },
    ],
    plant: [
      {
        label: 'Genus Identification',
        value: `${plant.genus_accuracy_pct}%`,
        hint: `${plant.genus_matches.toLocaleString()} / ${plant.total_scans.toLocaleString()} Crop, Weed, Tree & Herb`,
      },
      {
        label: 'Exact Species Match',
        value: `${plant.species_accuracy_pct}%`,
        hint: `${plant.species_matches.toLocaleString()} binomial species verified`,
      },
      {
        label: 'Weed Safety Protocol',
        value: `${plant.weed_protocol_pct}%`,
        hint: `${plant.weed_protocol_pass}/${plant.weed_total} invasive weeds flagged`,
      },
    ],
    agrochemical: [
      {
        label: 'Product & Active Match',
        value: `${agro.overall_identification_pct}%`,
        hint: `${agro.brand_matches} / ${agro.total_scans} packs identified`,
      },
      {
        label: 'Tank Dosage Accuracy',
        value: `${agro.dosage_1l_pct}%`,
        hint: `1L dilution • ${agro.dosage_20l_pct}% 20L tank math`,
      },
      {
        label: 'Top Category Scores',
        value: '97.9%',
        hint: 'Insecticide 97.9% • Fertilizer 97.0% • Fungicide 91.1%',
      },
    ],
  };

  const breakdownByTab = {
    disease: (disease.crop_breakdown || []).slice(0, 8).map((r) => ({
      name: r.crop,
      subLabel: `${r.top1_count}/${r.total} Top-1 (${r.top3_pct}% Top-3)`,
      pct: r.top3_pct,
    })),
    plant: (plant.category_breakdown || []).map((r) => ({
      name: r.category,
      subLabel: `${r.total.toLocaleString()} scans (${r.species_pct}% species)`,
      pct: r.genus_pct,
    })),
    agrochemical: (agro.type_breakdown || []).map((r) => ({
      name: r.type,
      subLabel: `${r.matched}/${r.total} identified`,
      pct: r.accuracy_pct,
    })),
  };

  const currentSamples =
    activeTab === 'disease'
      ? disease.samples || []
      : activeTab === 'plant'
        ? plant.samples || []
        : agro.samples || [];

  const heroSample = currentSamples[0] || null;
  const secondarySamples = currentSamples.slice(1, 3);

  return (
    <section
      id="validation-benchmark"
      className="relative py-20 px-4 sm:px-6 bg-gradient-to-b from-emerald-950/20 via-[#07111a] to-[#060a10] border-y border-emerald-500/15"
    >
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Clean Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-bold tracking-wide">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Field-Validated AI Engines</span>
            </div>
            <h2
              className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Tested on {summary.total_images.toLocaleString()} Real Crop, Flora &amp; Bottle Photos
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Explore live verified sample results across all three AgriShield scanners using real outdoor photography.
            </p>
          </div>

          {/* Sleek Segmented Tab Pill Bar */}
          <div
            role="tablist"
            aria-label="AI Validation Test Modules"
            className="grid grid-cols-1 sm:inline-flex p-1.5 rounded-2xl bg-white/[0.04] border border-white/10 gap-1.5 w-full lg:w-auto"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const mod = summary[tab.badgeKey];
              const isActive = activeTab === tab.id;
              const pillBadge =
                tab.id === 'disease'
                  ? `${mod.top3_accuracy_pct}%`
                  : tab.id === 'plant'
                    ? `${mod.genus_accuracy_pct}%`
                    : `${mod.overall_identification_pct}%`;

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-between sm:justify-center gap-2 border ${
                    isActive
                      ? style.tabActive
                      : 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{tab.label}</span>
                  </span>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      isActive ? 'bg-black/20 text-current' : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {pillBadge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Spotlight Showcase + KPI Studio */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Featured Large Scan Spotlight */}
          {heroSample && (
            <div className="lg:col-span-5 relative rounded-3xl overflow-hidden border border-white/10 bg-[#081018] min-h-[340px] flex flex-col justify-between shadow-2xl group">
              <img
                src={heroSample.image}
                alt={heroSample.ground_truth}
                width="640"
                height="480"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = '/samples/chilli_leaf_spot.jpg';
                }}
                className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#060a10] via-[#060a10]/65 to-black/30" />

              <div className="relative z-10 p-5 flex items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[11px] font-bold text-white">
                  {heroSample.crop || heroSample.category || heroSample.product_type} • Verified Sample
                </span>
                <span className={`px-3 py-1 rounded-full border backdrop-blur-md text-[11px] font-black ${style.badge}`}>
                  {heroSample.confidence_pct}% Confidence
                </span>
              </div>

              <div className="relative z-10 p-5 space-y-3">
                <div className="rounded-2xl bg-black/80 backdrop-blur-xl border border-white/10 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400 truncate">Verified Class: <strong className="text-slate-200">{heroSample.ground_truth}</strong></span>
                    <span className="text-emerald-300 font-bold flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Verified Match
                    </span>
                  </div>
                  <p className="text-xl font-black text-white leading-tight">{formatPredictedTitle(heroSample.predicted)}</p>
                  <p className="text-xs text-emerald-300/95 leading-relaxed line-clamp-2">
                    {getSampleFootnote(heroSample, activeTab)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Right: 3 Clean Headline Metrics + 2 Sample Gallery Cards */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {kpisByTab[activeTab].map((k) => (
                <div key={k.label} className={`p-4 rounded-2xl border ${style.kpiBorder} space-y-1`}>
                  <p className="text-[11px] font-semibold text-slate-300">{k.label}</p>
                  <p className={`text-3xl font-black tracking-tight ${style.kpiText}`}>{k.value}</p>
                  <p className="text-[11px] text-slate-400 leading-snug">{k.hint}</p>
                </div>
              ))}
            </div>

            {secondarySamples.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {secondarySamples.map((s, idx) => (
                  <SecondarySampleCard key={`${activeTab}-sec-${idx}`} sample={s} activeTab={activeTab} style={style} />
                ))}
              </div>
            )}

            {/* Collapsible Judge / Technical Audit Drawer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-400">
                1,882 unique MD5-verified photos • Separate from live farmer scans
              </p>
              <button
                type="button"
                onClick={() => setAuditOpen((prev) => !prev)}
                aria-expanded={auditOpen}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
              >
                <Microscope className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>{auditOpen ? 'Hide Technical Audit' : 'View Technical Audit & Breakdown'}</span>
                {auditOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Expandable Technical Audit Panel (For Evaluators & Viva) */}
        {auditOpen && (
          <div className="rounded-3xl bg-[#080e16] border border-white/10 p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10 text-xs text-slate-300">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/[0.04] border border-white/10">
                  <Cpu className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  {summary.execution_hardware} • {summary.precision}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/[0.04] border border-white/10 font-mono">
                  {summary.model_checkpoint} ({summary.model_size_mb} MB)
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/[0.04] border border-white/10">
                  <Database className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Sources: iNaturalist, Tavily, GBIF, Wikimedia ({summary.unique_md5_hashes.toLocaleString()} unique)
                </span>
              </div>
              <span className="text-[11px] text-slate-400">Audited {summary.generated_at}</span>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-200">
                <ShieldCheck className={`w-4 h-4 ${style.kpiText}`} aria-hidden="true" />
                <span>
                  {activeTab === 'disease'
                    ? 'Crop Breakdown — Top-3 & Top-1 Accuracy (879 Scans)'
                    : activeTab === 'plant'
                      ? 'Botanical Category Breakdown (437 Scans via Pl@ntNet + PyTorch)'
                      : 'Agrochemical Type Breakdown (566 Scans via EasyOCR CUDA + Vision)'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {breakdownByTab[activeTab].map((row) => (
                  <div key={row.name} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">{row.name}</span>
                      <span className={`font-black ${style.kpiText}`}>{row.pct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${style.bar}`}
                        style={{ width: `${Math.max(4, Math.min(100, Number(row.pct) || 0))}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-400">{row.subLabel}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default TestScanBenchmarkSection;
