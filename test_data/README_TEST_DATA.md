# AgriShield `test_data/` — Validation Dataset & Viva / Presentation Guide

This folder contains **`1,882` real, externally downloaded agricultural test images** collected strictly for independent validation across all 3 AI modules of AgriShield AI.

---

## 1. Folder Layout & What Each File Stores

- `test_data/images/disease_diagnosis/` — **`879`** real leaf & crop disease photos across **13 crops**.
- `test_data/images/plant_identification/` — **`437`** real botanical plant, crop, tree, medicinal & invasive weed photos.
- `test_data/images/agrochemical_scanner/` — **`566`** real commercial pesticide, fungicide, herbicide & fertilizer packaging photos.
- `test_data/manifest.json` — Ground-truth index for every image (`id`, `relative_path`, `md5`, `width`, `height`, `download_api`, `original_url`, and ground-truth label).
- `test_data/dataset_summary.json` — Exact counts and collection timestamp.
- `test_data/reports/test_results_summary.json` — Computed accuracy metrics, confidence, latency, and category breakdowns.
- `test_data/reports/per_scan_results.json` — Raw per-image prediction records for all `1,882` images.
- `test_data/reports/test_results_detailed.csv` — CSV table openable in Excel for auditing every single test image.
- `test_data/reports/TEST_DATA_AUDIT_REPORT.md` — Formatted benchmark breakdown tables.

---

## 2. How to Explain This Test Data (Quick Answers for Evaluators)

1. **Where did the `1,882` test pictures come from?**
   - All images were downloaded from public scientific and agricultural web sources via **iNaturalist API**, **GBIF StillImage API**, **Wikimedia Commons**, and **Tavily Image Search** (`{'iNaturalist': 1205, 'Tavily': 509, 'Wikimedia Commons': 77, 'GBIF': 91}`) using `scripts/prepare_test_data.py`.
   - Unlike lab-cropped datasets, these are unlabelled, real-world field photos with varying lighting, angles, and backgrounds.

2. **How do you prevent duplicate images or training leakage?**
   - Every downloaded image is converted to standard RGB JPEG (max 800 px), checked for minimum resolution (`>= 150×150` px), passed through `is_plant_image` visual filtering (for Disease and Plant sets), and hashed with **MD5** (`1,882` unique hashes, zero duplicates).

3. **What models & pipelines were tested?**
   - **Disease Diagnosis (`879` images across 13 supported crops):** `model/saved_models/best_model_fp16.pth` (`42.07 MB`, 1,252-class EfficientNetV2-S running FP16 on `NVIDIA GeForce RTX 3050 6GB Laptop GPU`) + Dual-AI Gemini Flash Vision cross-verification (`predict.py`) + CIBRC/ICAR chemical & organic prescription lookup.
   - **Plant & Weed Identification (`437` balanced images):** `best_model_fp16.pth` (`NVIDIA GeForce RTX 3050 6GB Laptop GPU`) + official **Pl@ntNet Global Flora API** (`PlantNetOnlineProvider`) + `backend/app/services/plant_identifier` invasive weed safety protocol engine.
   - **Agrochemical Scanner (`566` curated images):** `backend/app/services/agrochemical_detector.py` (768px CLAHE + 2x color EasyOCR CUDA GPU + Gemini Vision fallback + CIBRC catalog matching + 1L/20L knapsack tank dosage verification).

4. **What were the exact test accuracies?**
   - **Disease Diagnosis (`879` 13-crop scans):** **48.0%** Top-1 (`422/879`), **80.7%** Top-3 (`709/879`), **77.6%** CIBRC prescription concordance, **100.0%** Organic bio-control advice (`54.9 ms` avg latency). *Dual-AI Verified Subset (`105` scans run with Gemini Vision before 500/day free-tier limit): **87.6%** Top-1 (`92/105`), **94.3%** Top-3 (`99/105`), **93.0%** avg confidence.*
   - **Plant & Weed Identification (`437` scans):** **88.8%** Genus accuracy (`388/437`: Weed `94.4%`, Crop `90.9%`, Medicinal `86.4%`, Tree `83.6%`), **86.3%** Species accuracy (`377/437`), **94.4%** Weed Safety Protocol pass rate (`101/107`).
   - **Agrochemical Scanner (`566` scans):** **89.9%** Product/Active Ingredient match (`509/566`: Insecticide `97.9%`, Fertilizer `97.0%`, Biostimulant `94.4%`, Fungicide `91.1%`), **87.5%** Brand OCR match, **90.5%** 1L / **75.3%** 20L tank dosage extraction (`87.5%` avg confidence, `435.9 ms` avg latency).

5. **How is `test_data/` different from the Live Farmer Scans shown on the Landing Page?**
   - **Live Farmer Scans** (updated daily at **12:00 AM IST**) come strictly from real registered farmer accounts stored in MongoDB `db.predictions`.
   - **Test Scans (`test_data/`)** are the offline validation suite used to benchmark AI accuracy across all 3 modules before deployment.
