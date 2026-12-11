# AgriShield Validation Test Dataset Audit Report (1,882 Images)

**Generated:** 2026-12-11 19:36:49 UTC  
**Test Folder:** `test_data/`  
**Unique MD5 Images:** `1,882` (`0` duplicates)

## 1. Executive Summary Across All 3 AI Modules

| Module | Test Images | Primary Accuracy | Secondary Accuracy | Prescription / Protocol | Avg Latency |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **1. Crop Disease Diagnosis** | **879** | **48.0%** Top-1 (422/879) | **80.7%** Top-3 (709/879) | **77.6%** CIBRC Rx | 54.9 ms |
| **2. Plant & Weed ID** | **437** | **88.8%** Genus/Match (388/437) | **86.3%** Species (377/437) | **94.4%** Weed Safety | 3151.1 ms |
| **3. Agrochemical Scanner** | **566** | **89.9%** Product/Active (509/566) | **87.5%** Brand OCR (495/566) | **75.3%** 20L Tank Math | 435.9 ms |

## 2. Crop Breakdown — Disease Diagnosis (879 Scans)

| Crop | Scans | Top-1 Accuracy | Top-3 Accuracy |
| :--- | :---: | :---: | :---: |
| **Cotton** | 80 | 5.0% (4/80) | 43.8% |
| **Grape** | 80 | 52.5% (42/80) | 97.5% |
| **Groundnut** | 80 | 60.0% (48/80) | 98.8% |
| **Mango** | 80 | 88.8% (71/80) | 100.0% |
| **Potato** | 80 | 23.8% (19/80) | 86.2% |
| **Rice** | 80 | 35.0% (28/80) | 66.2% |
| **Sugarcane** | 80 | 35.0% (28/80) | 86.2% |
| **Tomato** | 80 | 36.2% (29/80) | 50.0% |
| **Citrus** | 62 | 100.0% (62/62) | 100.0% |
| **Corn** | 59 | 50.8% (30/59) | 94.9% |
| **Apple** | 52 | 65.4% (34/52) | 78.8% |
| **Banana** | 34 | 58.8% (20/34) | 97.1% |
| **Chilli** | 32 | 21.9% (7/32) | 43.8% |

## 3. Category Breakdown — Plant & Weed Identification (437 Scans)

| Category | Scans | Genus / Match % | Species % |
| :--- | :---: | :---: | :---: |
| **Crop** | 110 | 90.9% | 85.5% |
| **Medicinal** | 110 | 86.4% | 83.6% |
| **Tree** | 110 | 83.6% | 82.7% |
| **Weed** | 107 | 94.4% | 93.5% |

## 4. Product Type Breakdown — Agrochemical Scanner (566 Scans)

| Product Type | Scans | Matched | Accuracy % |
| :--- | :---: | :---: | :---: |
| **Fungicide** | 203 | 185 | 91.1% |
| **Pesticide** | 145 | 125 | 86.2% |
| **Fertilizer** | 99 | 96 | 97.0% |
| **Herbicide** | 53 | 39 | 73.6% |
| **Insecticide** | 48 | 47 | 97.9% |
| **Biostimulant** | 18 | 17 | 94.4% |
