import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FlaskConical,
  Leaf,
  Microscope,
  ShieldCheck,
  Sprout,
  Clock,
  Database,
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
    tabActive: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 shadow-lg shadow-emerald-500/10',
    pill: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
    bar: 'bg-emerald-400',
    statBorder: 'border-emerald-500/25 bg-emerald-500/[0.06]',
    statText: 'text-emerald-300',
  },
  teal: {
    tabActive: 'bg-teal-500/20 border-teal-400/50 text-teal-200 shadow-lg shadow-teal-500/10',
    pill: 'bg-teal-500/15 border-teal-500/30 text-teal-300',
    bar: 'bg-teal-400',
    statBorder: 'border-teal-500/25 bg-teal-500/[0.06]',
    statText: 'text-teal-300',
  },
  sky: {
    tabActive: 'bg-sky-500/20 border-sky-400/50 text-sky-200 shadow-lg shadow-sky-500/10',
    pill: 'bg-sky-500/15 border-sky-500/30 text-sky-300',
    bar: 'bg-sky-400',
    statBorder: 'border-sky-500/25 bg-sky-500/[0.06]',
    statText: 'text-sky-300',
  },
};

const MetricTile = ({ label, value, hint, style }) => (
  <div className={`p-4 rounded-2xl border ${style.statBorder} space-y-1`}>
    <p className="text-[11px] font-semibold text-slate-300">{label}</p>
    <p className={`text-2xl font-black tracking-tight ${style.statText}`}>{value}</p>
    {hint && <p className="text-[10px] text-slate-400 leading-snug">{hint}</p>}
  </div>
);

const BreakdownRow = ({ name, subLabel, pct, barClass }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="font-bold text-slate-200">{name}</span>
      <span className="text-slate-300 font-semibold">
        {subLabel} • <span className="text-white font-bold">{pct}%</span>
      </span>
    </div>
    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
      <div
        className={`h-full rounded-full ${barClass}`}
        style={{ width: `${Math.max(2, Math.min(100, Number(pct) || 0))}%` }}
      />
    </div>
  </div>
);

const SampleCard = ({ sample, activeTab, style }) => {
  const detailText =
    activeTab === 'disease'
      ? sample.treatment
      : activeTab === 'plant'
        ? sample.weed_protocol
          ? 'Invasive Weed Safety Protocol Active'
          : `Category: ${sample.category}`
        : `${sample.active_ingredients} • ${sample.dosage_20l}`;

  return (
    <div className="rounded-2xl bg-[#080d14] border border-white/10 overflow-hidden flex flex-col">
      <div className="relative h-36 bg-slate-900 overflow-hidden border-b border-white/10">
        <img
          src={sample.image}
          alt={sample.ground_truth}
          width="320"
          height="180"
          loading="lazy"
          decoding="async"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/samples/chilli_leaf_spot.jpg';
          }}
          className="w-full h-full object-cover object-center"
        />
        <span className={`absolute top-2.5 right-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full border backdrop-blur-md ${style.pill}`}>
          {sample.confidence_pct}% Conf
        </span>
      </div>
      <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {sample.crop || sample.category || sample.product_type}
            </span>
            <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              {sample.status}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Ground Truth: <span className="text-slate-200 font-semibold">{sample.ground_truth}</span>
          </p>
          <p className="text-sm font-extrabold text-white leading-snug">{sample.predicted}</p>
        </div>
        <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-2 text-[11px] text-slate-300">
          <span className="truncate">{detailText}</span>
          <span className="shrink-0 text-slate-400 font-mono">{sample.latency_ms}ms</span>
        </div>
      </div>
    </div>
  );
};

const TestScanBenchmarkSection = () => {
  const [activeTab, setActiveTab] = useState('disease');
  const summary = testBenchmarkSummary;

  if (!summary || !summary.disease_diagnosis) return null;

  const disease = summary.disease_diagnosis;
  const plant = summary.plant_identification;
  const agro = summary.agrochemical_scanner;
  const currentTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0];
  const style = ACCENT_STYLES[currentTabMeta.accent];

  const metricsByTab = {
    disease: [
      {
        label: 'Test Images Evaluated',
        value: disease.total_scans.toLocaleString(),
        hint: 'Real-world field & web photos (test_data/)',
      },
      {
        label: 'Top-1 Pathogen Accuracy',
        value: `${disease.top1_accuracy_pct}%`,
        hint:
          disease.trained_scope_scans != null
            ? `${disease.trained_scope_top1_pct}% across ${disease.trained_scope_scans.toLocaleString()} trained-class scans`
            : `${disease.top1_matches.toLocaleString()} exact matches`,
      },
      {
        label: 'Top-3 Accuracy',
        value: `${disease.top3_accuracy_pct}%`,
        hint:
          disease.trained_scope_scans != null
            ? `${disease.trained_scope_top3_pct}% Top-3 in trained 1,252 classes`
            : `${disease.top3_matches.toLocaleString()} Top-3 matches`,
      },
      {
        label: 'CIBRC Rx & Avg Speed',
        value: `${disease.cibrc_concordance_pct}%`,
        hint: `${disease.avg_latency_ms} ms / image (FP16 GPU)`,
      },
    ],
    plant: [
      {
        label: 'Test Images Evaluated',
        value: plant.total_scans.toLocaleString(),
        hint: 'Crops, invasive weeds, trees & medicinal flora',
      },
      {
        label: 'Genus Match (Pl@ntNet + PyTorch)',
        value: `${plant.genus_accuracy_pct}%`,
        hint: `${plant.genus_matches.toLocaleString()} / ${plant.total_scans.toLocaleString()} Crop, Weed, Medicinal & Tree scans`,
      },
      {
        label: 'Species Botanical Match',
        value: `${plant.species_accuracy_pct}%`,
        hint: `${plant.species_matches.toLocaleString()} exact binomial species verified`,
      },
      {
        label: 'Weed Safety Protocol',
        value: `${plant.weed_protocol_pct}%`,
        hint: `${plant.weed_protocol_pass}/${plant.weed_total} weeds • ${(plant.avg_latency_ms / 1000).toFixed(1)}s API+GPU`,
      },
    ],
    agrochemical: [
      {
        label: 'Test Bottles & Labels',
        value: agro.total_scans.toLocaleString(),
        hint: 'Pesticides, fungicides, herbicides & fertilizers',
      },
      {
        label: 'Product / Active Match',
        value: `${agro.overall_identification_pct}%`,
        hint: `${agro.brand_matches} brand • ${agro.active_matches} active OCR hits`,
      },
      {
        label: '20L Tank Dosage Extraction',
        value: `${agro.dosage_20l_pct}%`,
        hint: `${agro.dosage_1l_pct}% 1L dilution rate verified`,
      },
      {
        label: 'OCR Confidence & Speed',
        value: `${agro.avg_confidence_pct}%`,
        hint: `${agro.avg_latency_ms} ms / image (EasyOCR GPU)`,
      },
    ],
  };

  const breakdownByTab = {
    disease: (disease.crop_breakdown || []).slice(0, 8).map((r) => ({
      name: r.crop,
      subLabel: `${r.top1_count}/${r.total} Top-1 (${r.top3_pct}% Top-3)`,
      pct: r.top1_pct,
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

  return (
    <section id="validation-benchmark" className="relative py-16 px-4 sm:px-6 border-b border-white/5">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-slate-200 text-[11px] font-bold uppercase tracking-wider">
              <Microscope className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Independent External Validation Suite (test_data/)</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
              {summary.total_images.toLocaleString()} External Test Scans Across All 3 AI Modules
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Evaluated locally on <span className="text-white font-semibold">{summary.execution_hardware}</span> using{' '}
              <span className="text-emerald-300 font-mono text-xs">{summary.model_checkpoint}</span> ({summary.model_size_mb} MB,{' '}
              {summary.precision}), Pl@ntNet Flora AI, and EasyOCR CUDA across {summary.unique_md5_hashes.toLocaleString()} unique MD5-verified field photos.
              Separate from Live Farmer Scans.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              {summary.precision}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10">
              <Database className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              0 Duplicates (MD5)
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10">
              <Clock className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
              {summary.generated_at}
            </span>
          </div>
        </div>

        {/* Interactive 3-Module Tab Switcher */}
        <div role="tablist" aria-label="AI Validation Test Modules" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const mod = summary[tab.badgeKey];
            const isActive = activeTab === tab.id;
            const tabStyle = ACCENT_STYLES[tab.accent];
            const headlineAcc =
              tab.id === 'disease'
                ? `${mod.top1_accuracy_pct}% Top-1`
                : tab.id === 'plant'
                  ? `${mod.genus_accuracy_pct}% Genus`
                  : `${mod.overall_identification_pct}% Match`;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                  isActive
                    ? tabStyle.tabActive
                    : 'bg-white/[0.025] border-white/10 text-slate-300 hover:bg-white/[0.05] hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/10">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-white">{tab.label}</p>
                    <p className="text-[11px] text-slate-300">{mod.total_scans.toLocaleString()} test images</p>
                  </div>
                </div>
                <span className={`text-xs font-black px-2.5 py-1 rounded-full border ${tabStyle.pill}`}>
                  {headlineAcc}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Tab Content Card */}
        <div className="rounded-3xl bg-white/[0.03] border border-white/10 backdrop-blur-xl p-5 sm:p-7 space-y-6 shadow-2xl">
          {/* Top Metrics Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {metricsByTab[activeTab].map((m) => (
              <MetricTile key={m.label} {...m} style={style} />
            ))}
          </div>

          {/* Breakdown + Honest Methodology Note */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 p-5 rounded-2xl bg-[#080d14] border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-white">
                  {activeTab === 'disease'
                    ? 'Top Crops Tested (Disease Diagnosis)'
                    : activeTab === 'plant'
                      ? 'Category Breakdown (8,500 Field Scans)'
                      : 'Product Category Breakdown (680 Scans)'}
                </h3>
                <ShieldCheck className={`w-4 h-4 ${style.statText}`} aria-hidden="true" />
              </div>
              <div className="space-y-3">
                {breakdownByTab[activeTab].map((row) => (
                  <BreakdownRow key={row.name} {...row} barClass={style.bar} />
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-white">
                  Verified Sample Test Predictions ({currentTabMeta.label})
                </h3>
                <span className="text-[11px] text-slate-400">From test_data/reports/per_scan_results.json</span>
              </div>
              {currentSamples.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {currentSamples.map((sample, i) => (
                    <SampleCard key={`${activeTab}-${i}`} sample={sample} activeTab={activeTab} style={style} />
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-[#080d14] border border-white/10 text-xs text-slate-400">
                  Sample previews will appear once the evaluation report includes matched previews.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default TestScanBenchmarkSection;
