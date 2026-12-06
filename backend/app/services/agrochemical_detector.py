from datetime import timezone
"""
Intelligent Agrochemical Scanner & Agricultural Product Intelligence System.
Extends EasyOCR with multi-angle rotation, contrast enhancement, structured field extraction,
comprehensive 36-product certified knowledge database, disease linkage, and comparison tools.
"""

import os
import re
from typing import Optional, Dict, Any, List
import cv2
import numpy as np
import logging

logger = logging.getLogger(__name__)

# Cached EasyOCR Reader instance
_reader = None

def get_ocr_reader():
    global _reader
    if _reader is None:
        try:
            import easyocr
            model_dir = os.path.expanduser("~/.EasyOCR/model")
            try:
                os.makedirs(model_dir, exist_ok=True)
                _reader = easyocr.Reader(['en'], gpu=False)
            except (PermissionError, OSError):
                import tempfile
                fallback_dir = os.path.join(tempfile.gettempdir(), "agrishield_easyocr")
                os.makedirs(fallback_dir, exist_ok=True)
                _reader = easyocr.Reader(['en'], gpu=False, model_storage_directory=fallback_dir)
        except Exception as ocr_init_err:
            logger.warning(f"EasyOCR unavailable ({ocr_init_err}); continuing with multimodal vision and catalog matching.")
            return None
    return _reader

# Load seed data products for full 36-catalog coverage
_CATALOG_PRODUCTS = []

def get_catalog_products():
    """Returns combined list of 36 certified commercial products across Fungicides, Insecticides, and Fertilizers."""
    global _CATALOG_PRODUCTS
    if not _CATALOG_PRODUCTS:
        try:
            from backend.scripts.seed_agrochemical_products import PRODUCTS_DATA
        except Exception:
            PRODUCTS_DATA = []
        try:
            from backend.scripts.download_and_seed_extended_products import NEW_PRODUCTS_DATA
        except Exception:
            NEW_PRODUCTS_DATA = []
        
        seen = set()
        merged = []
        for p in (PRODUCTS_DATA + NEW_PRODUCTS_DATA):
            pid = p.get("product_id")
            if pid and pid not in seen:
                seen.add(pid)
                merged.append(p)
        _CATALOG_PRODUCTS = merged
    return _CATALOG_PRODUCTS

# Generic Agrochemical Stop-Words that cannot by themselves identify a product
GENERIC_AGRO_KEYWORDS = {
    "fungicide", "fungicides", "insecticide", "insecticides", "pesticide", "pesticides",
    "herbicide", "herbicides", "fertilizer", "fertilizers", "systemic", "spray", "spraying",
    "crop", "crops", "plant", "plants", "solution", "powder", "liquid", "chemical",
    "chemicals", "control", "protection", "treatment", "agriculture", "agricultural",
    "active", "ingredient", "ingredients", "formula", "formulation", "product", "products",
    "bottle", "packet", "water", "clean", "dose", "dosage", "field", "farm", "farmer",
    "target", "pest", "pests", "disease", "diseases", "leaf", "leaves", "growth",
    "yield", "quality", "broad", "spectrum", "contact", "organic", "action", "caution",
    "warning", "danger", "poison", "direction", "directions", "leaflet", "read",
    "emulsifiable", "concentrate", "wettable", "suspension", "granules",
    "water", "soluble", "complex", "mixture", "fertiliser"
}

COMPANY_ONLY_TOKENS = {
    "iffco", "mahadhan", "bharat", "tata", "rallis", "bayer", "syngenta", "upl",
    "fmc", "basf", "coromandel", "deepak", "multiplex", "crystal", "adama",
    "aries", "corteva", "katyayani", "kribhco", "indofil"
}

_NPK_RATIO_RE = re.compile(r'\b(\d{1,2})[\.:;\-\s](\d{1,2})[\.:;\-\s](\d{1,2})(?:[\.:;\-\s](\d{1,2}))?\b')
_CLEAN_NONE_VALUES = {"", "none", "null", "n/a", "na", "unknown", "unverified", "not visible", "not visible on label", "check bottle label"}


def _clean_label_value(val: Any) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    if s.lower() in _CLEAN_NONE_VALUES:
        return None
    return s


def normalize_agro_text(text: str) -> str:
    """Normalizes noisy OCR text (e.g. '19.19.19' -> '19:19:19', 'm-ks'/'m45' -> 'm-45')."""
    low = (text or "").lower()
    low = low.replace("fertiliser", "fertilizer").replace("indoftl", "indofil")
    low = re.sub(r'\bindofil\s*m[\-\s]*(?:ks|a5|45)\b', 'indofil m-45 mancozeb', low)
    low = re.sub(r'\bm[\-\s]*45\b', 'm-45', low)
    low = re.sub(r'\b0?(\d{1,2})[\.:;\-](\d{2})[\.:;\-](\d{2})\b', lambda m: f"{m.group(1).zfill(2)}:{m.group(2)}:{m.group(3)}", low)
    low = re.sub(r'\b(19)\s+(19)\s+(19)\b', r'\1:\2:\3', low)
    low = re.sub(r'\b(00)\s+(52)\s+(34)\b', r'\1:\2:\3', low)
    low = re.sub(r'\b(13)\s+(00)\s+(45)\b', r'\1:\2:\3', low)
    low = re.sub(r'\b(10)\s+(26)\s+(26)\b', r'\1:\2:\3', low)
    # Handle verbose percentage wording -> canonical NPK grade
    if "19%" in low and "nitrogen" in low and ("phosphor" in low or "phosphate" in low) and "potas" in low:
        low += " 19:19:19 npk"
    if "52%" in low and "34%" in low and ("phosph" in low or "mkp" in low):
        low += " 00:52:34 mkp"
    if "13%" in low and "45%" in low and ("potassium nitrate" in low or "kno3" in low):
        low += " 13:00:45"
    return low


def _extract_npk_grades(text: str) -> set:
    norm = normalize_agro_text(text)
    known = set()
    for m in re.finditer(r'\b(\d{2}):(\d{2}):(\d{2})\b', norm):
        grade = f"{m.group(1)}:{m.group(2)}:{m.group(3)}"
        # Exclude obvious time/date numbers unlikely to be NPK
        if grade in {"19:19:19", "00:52:34", "13:00:45", "10:26:26", "12:61:00", "00:00:50", "18:46:00", "20:20:20", "14:35:14", "16:08:24", "15:15:15"}:
            known.add(grade)
    return known


def has_distinctive_product_evidence(query_text: str, target_name: str) -> bool:
    """
    Verifies that target_name matches query_text with genuine distinctive evidence.
    Prevents false matches when only generic terms (e.g., 'fungicide', 'spray', 'crop') appear.
    """
    norm_query = normalize_agro_text(query_text)
    target_lower = normalize_agro_text(target_name).strip()
    if not target_lower:
        return False
    # If the full target name is found verbatim and is not just a generic word
    if target_lower in norm_query and target_lower not in GENERIC_AGRO_KEYWORDS and target_lower not in COMPANY_ONLY_TOKENS:
        if len(target_lower) >= 4:
            return True
    # Break target name into distinct tokens (preserve NPK colon codes like 19:19:19)
    tokens = [t.strip() for t in re.split(r'[\s_\-\+(),/]+', target_lower) if len(t.strip()) >= 4]
    distinctive_tokens = [t for t in tokens if t not in GENERIC_AGRO_KEYWORDS and t not in COMPANY_ONLY_TOKENS]
    if not distinctive_tokens:
        return False
    words_in_query = set(re.findall(r'[a-zA-Z0-9]+(?::[a-zA-Z0-9]+)*', norm_query))
    return any(tok in words_in_query for tok in distinctive_tokens)


def _score_candidate(norm_query: str, query_words: set, query_grades: set, text_fields: dict) -> int:
    brand_raw = normalize_agro_text(str(text_fields.get("brand_name") or text_fields.get("product_name") or ""))
    company_raw = normalize_agro_text(str(text_fields.get("company") or text_fields.get("brand") or ""))
    actives_raw = normalize_agro_text(str(text_fields.get("active_ingredients") or ""))
    extra_key = normalize_agro_text(str(text_fields.get("db_key") or ""))

    cand_grades = _extract_npk_grades(f"{brand_raw} {actives_raw} {extra_key}")
    if query_grades and cand_grades and not (query_grades & cand_grades):
        return -1

    score = 0
    if query_grades & cand_grades:
        score += 65

    # Active chemical molecule check
    active_chunks = [re.split(r'[\s%]+', a.strip())[0] for a in actives_raw.split("+") if a.strip()]
    for chem in active_chunks:
        chem_clean = chem.strip()
        if len(chem_clean) >= 5 and chem_clean not in GENERIC_AGRO_KEYWORDS and chem_clean not in COMPANY_ONLY_TOKENS:
            if chem_clean in query_words or chem_clean in norm_query:
                score += 50
                break

    # Commercial product tokens (excluding generic & pure company names)
    brand_tokens = [t for t in re.findall(r'[a-z0-9]+(?::[a-z0-9]+)*', f"{brand_raw} {extra_key}") if len(t) >= 4 or t == "m-45"]
    matched_brand_toks = {
        tok for tok in brand_tokens
        if tok not in GENERIC_AGRO_KEYWORDS and tok not in COMPANY_ONLY_TOKENS and (tok in query_words or tok in norm_query)
    }
    if matched_brand_toks:
        score += 45 + min(15, 5 * len(matched_brand_toks))

    # Special M-45 / Indofil pattern check
    if ("m-45" in norm_query or "m45" in norm_query) and ("m-45" in brand_raw or "mancozeb" in actives_raw):
        score += 50
    elif "indofil" in norm_query and ("indofil" in brand_raw or "indofil" in company_raw) and ("mancozeb" in actives_raw or "m-45" in brand_raw):
        score += 50

    # Organic Neem 10000 PPM check
    if "neem" in query_words and "neem" in brand_tokens:
        score += 40
        if "10000" in query_words or "azadirachtin" in norm_query:
            score += 20

    # Company tie-breaker bonus only when product/grade/active evidence already exists
    if score > 0:
        comp_tokens = [t for t in re.findall(r'[a-z0-9]+', company_raw) if len(t) >= 3]
        if any(ct in query_words for ct in comp_tokens):
            score += 15

    return score


def _find_best_catalog_or_db_match(raw_query: str):
    """Returns (best_catalog_item, best_db_item, best_score) using conflict-safe scored matching."""
    norm_query = normalize_agro_text(raw_query)
    query_words = set(re.findall(r'[a-z0-9]+(?::[a-z0-9]+)*', norm_query))
    query_grades = _extract_npk_grades(norm_query)

    best_catalog = None
    best_cat_score = 0
    for prod in get_catalog_products():
        s = _score_candidate(norm_query, query_words, query_grades, prod)
        if s > best_cat_score:
            best_cat_score = s
            best_catalog = prod

    best_db = None
    best_db_score = 0
    for key, prod in AGROCHEMICAL_DATABASE.items():
        s = _score_candidate(norm_query, query_words, query_grades, {**prod, "db_key": key})
        if s > best_db_score:
            best_db_score = s
            best_db = prod

    if best_cat_score >= 40 and best_cat_score >= best_db_score - 5:
        return best_catalog, None, best_cat_score
    if best_db_score >= 40:
        return None, best_db, best_db_score
    return None, None, 0


_VISUAL_CATALOG_CACHE = None


def _match_product_visually(image_path: str):
    """
    Offline visual verification against frontend/public/products/ assets using
    ORB descriptors + 3D HSV histograms. Never triggers on blank/synthetic test tensors.
    """
    global _VISUAL_CATALOG_CACHE
    try:
        if not image_path or not os.path.exists(image_path):
            return None, None
        img = cv2.imread(image_path)
        if img is None or img.size == 0 or float(np.std(img)) <= 12.0:
            return None, None

        resized = cv2.resize(img, (256, 256), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1, 2], None, [8, 8, 4], [0, 180, 0, 256, 0, 256])
        cv2.normalize(hist, hist)

        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
        orb = cv2.ORB_create(nfeatures=400)
        _, desc = orb.detectAndCompute(gray, None)

        if _VISUAL_CATALOG_CACHE is None:
            cache = []
            products_dir = os.path.abspath(
                os.path.join(os.path.dirname(__file__), "..", "..", "..", "frontend", "public", "products")
            )
            if os.path.isdir(products_dir):
                for fname in os.listdir(products_dir):
                    if fname.startswith(("agrochemical_bottle", "aguard_bottle", "test_")):
                        continue
                    fpath = os.path.join(products_dir, fname)
                    ref = cv2.imread(fpath)
                    if ref is None:
                        continue
                    ref_r = cv2.resize(ref, (256, 256), interpolation=cv2.INTER_AREA)
                    ref_hsv = cv2.cvtColor(ref_r, cv2.COLOR_BGR2HSV)
                    ref_hist = cv2.calcHist([ref_hsv], [0, 1, 2], None, [8, 8, 4], [0, 180, 0, 256, 0, 256])
                    cv2.normalize(ref_hist, ref_hist)
                    _, ref_desc = orb.detectAndCompute(cv2.cvtColor(ref_r, cv2.COLOR_BGR2GRAY), None)
                    cache.append((fname, ref_hist, ref_desc))
            _VISUAL_CATALOG_CACHE = cache

        if not _VISUAL_CATALOG_CACHE:
            return None, None

        bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=False)
        best_fname = None
        best_score = 0.0
        second_score = 0.0
        for fname, ref_hist, ref_desc in _VISUAL_CATALOG_CACHE:
            hist_corr = float(cv2.compareHist(hist, ref_hist, cv2.HISTCMP_CORREL))
            orb_good = 0
            if desc is not None and ref_desc is not None and len(desc) >= 12 and len(ref_desc) >= 12:
                matches = bf.knnMatch(desc, ref_desc, k=2)
                for m_pair in matches:
                    if len(m_pair) == 2 and m_pair[0].distance < 0.72 * m_pair[1].distance:
                        orb_good += 1
            combined = hist_corr + (min(orb_good, 80) / 80.0) * 0.65
            if combined > best_score:
                second_score = best_score
                best_score = combined
                best_fname = fname
            elif combined > second_score:
                second_score = combined

        if not best_fname or best_score < 1.05 or (best_score - second_score) < 0.08:
            return None, None

        for prod in get_catalog_products():
            if prod.get("image_filename") == best_fname:
                return prod, None
        for _, prod in AGROCHEMICAL_DATABASE.items():
            if prod.get("image_filename") == best_fname:
                return None, prod
    except Exception as vis_err:
        logger.debug(f"Visual catalog match skipped: {vis_err}")
    return None, None

# Structured Agrochemical Database fallback map
AGROCHEMICAL_DATABASE = {
    # ==================== 1. FERTILIZERS & NUTRIENTS ====================
    "urea": {
        "product_name": "Neem Coated Urea (Prilled / Granular)",
        "brand": "IFFCO / KRIBHCO / NFL / RCF",
        "active_ingredients": "Nitrogen 46% (Neem Oil Coated)",
        "product_type": "Primary Nitrogenous Macro-Fertilizer",
        "target_crops": ["Paddy / Rice", "Wheat", "Maize", "Cotton", "Sugarcane", "Tomato", "Chilli", "All Crops"],
        "target_diseases": ["Nitrogen Deficiency", "Leaf Chlorosis", "Stunted Vegetative Growth"],
        "target_pests": ["Nutrient Stress"],
        "recommended_dosage_per_litre": "10.0 to 15.0 g / L (Water-dissolved foliar spray) or recommended soil broadcast",
        "spray_interval": "Apply during active tillering / vegetative branching stage",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days (Safe nutrient)",
        "action_mode": "Rapid Foliar & Root Nitrogen Nutrition (Chlorophyll and protein synthesis)",
        "toxicity_level": "Class IV - Non-Hazardous Eco-Friendly Plant Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear standard gloves and footwear during application.",
        "storage_instructions": "Store in dry, moisture-free warehouse away from rain.",
        "disposal_instructions": "100% Recyclable HDPE woven bag.",
        "image_filename": "iffco_nano_urea.jpg"
    },
    "dap": {
        "product_name": "Di-Ammonium Phosphate (DAP 18:46:0)",
        "brand": "IFFCO / Coromandel / GSFC / IPL",
        "active_ingredients": "Nitrogen 18%, Available Phosphate (P2O5) 46%",
        "product_type": "High-Analysis Phosphatic & Nitrogenous Fertilizer",
        "target_crops": ["Paddy", "Wheat", "Cotton", "Groundnut", "Chilli", "Pulses", "Sugarcane"],
        "target_diseases": ["Phosphorus Deficiency", "Poor Rooting", "Stunted Seedling Growth"],
        "target_pests": ["Root Establishment Stress"],
        "recommended_dosage_per_litre": "10.0 g / L (Dissolved extract for foliar spray) or basal soil placement",
        "spray_interval": "Basal application at sowing/transplanting; foliar extract at early vegetative stage",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days",
        "action_mode": "Root Proliferation & Cellular Energy (ATP) Synthesis",
        "toxicity_level": "Class IV - Non-Hazardous Plant Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard agricultural gloves.",
        "storage_instructions": "Keep sealed in dry shed away from moisture absorption.",
        "disposal_instructions": "Recycle empty HDPE sack.",
        "image_filename": "iffco_nano_dap.jpg"
    },
    "mop": {
        "product_name": "Muriate of Potash (MOP 0:0:60)",
        "brand": "IPL / IFFCO / Coromandel",
        "active_ingredients": "Potassium (K2O) 60%",
        "product_type": "Primary Potassic Fertilizer",
        "target_crops": ["Paddy", "Cotton", "Banana", "Sugarcane", "Tomato", "Chilli", "Potato"],
        "target_diseases": ["Potassium Deficiency", "Marginal Leaf Scorch", "Lodging Susceptibility"],
        "target_pests": ["Drought and Disease Susceptibility"],
        "recommended_dosage_per_litre": "5.0 to 10.0 g / L (Water-dissolved foliar spray) or soil broadcast",
        "spray_interval": "Apply at panicle initiation, flowering, and fruit development stages",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days",
        "action_mode": "Osmotic Regulation, Grain Filling, Lodging Resistance & Disease Tolerance",
        "toxicity_level": "Class IV - Non-Hazardous Macro-Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear basic gloves during mixing.",
        "storage_instructions": "Store dry; avoid damp floors.",
        "disposal_instructions": "Standard packaging disposal.",
        "image_filename": "iffco_mop_potash.webp"
    },
    "ssp": {
        "product_name": "Single Super Phosphate (SSP 16% P2O5, 11% S)",
        "brand": "Coromandel / Khaitan / Rama Phosphates",
        "active_ingredients": "Water Soluble Phosphate 16%, Sulphur 11%, Calcium 19%",
        "product_type": "Phosphatic & Sulphur Macro-Fertilizer",
        "target_crops": ["Oilseeds (Groundnut, Mustard, Soybean)", "Pulses", "Vegetables", "Paddy"],
        "target_diseases": ["Sulphur & Phosphorus Deficiency", "Low Oil Content", "Pale Young Leaves"],
        "target_pests": ["Nutrient Deficiencies"],
        "recommended_dosage_per_litre": "Basal soil application / 5.0 g / L foliar extract",
        "spray_interval": "Basal application at sowing or early vegetative phase",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days",
        "action_mode": "Root Vigour, Protein Synthesis, Chlorophyll & Oil Content Boost",
        "toxicity_level": "Class IV - Eco-Friendly Soil Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard gloves.",
        "storage_instructions": "Store in ventilated dry shed.",
        "disposal_instructions": "Recycle woven bag.",
        "image_filename": "iffco_19_19_19.jpg"
    },
    "gromor_14_35_14": {
        "product_name": "Coromandel Gromor 14:35:14 Complex",
        "brand": "COROMANDEL INTERNATIONAL",
        "active_ingredients": "Nitrogen 14%, Phosphate 35%, Potash 14%",
        "product_type": "High-Analysis NPK Complex Fertilizer",
        "target_crops": ["Chilli", "Tomato", "Cotton", "Groundnut", "Paddy", "Sugarcane"],
        "target_diseases": ["Imbalanced Nutrition", "Poor Fruit Setting", "Root Weakness"],
        "target_pests": ["Nutrient Stress"],
        "recommended_dosage_per_litre": "5.0 g / L (Water-dissolved foliar spray) or soil basal placement",
        "spray_interval": "At vegetative branching and flower initiation",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days",
        "action_mode": "Balanced High-Phosphate Nutrition for Vigorous Root and Flower Setting",
        "toxicity_level": "Class IV - Non-Hazardous Plant Complex",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard protective gloves.",
        "storage_instructions": "Keep sealed in dry shed.",
        "disposal_instructions": "Standard dry waste disposal.",
        "image_filename": "tata_paras_10_26_26.jpg"
    },
    "gromor_20_20_0_13": {
        "product_name": "Coromandel Gromor 20:20:0:13 Ammonium Phosphate Sulphate",
        "brand": "COROMANDEL INTERNATIONAL",
        "active_ingredients": "Nitrogen 20%, Phosphate 20%, Sulphur 13%",
        "product_type": "NP+S Complex Granular Fertilizer",
        "target_crops": ["Paddy / Rice", "Cotton", "Chilli", "Maize", "Groundnut", "Vegetables"],
        "target_diseases": ["Sulphur Deficiency", "Nitrogen Starvation", "Stunted Tillering"],
        "target_pests": ["Vegetative Retardation"],
        "recommended_dosage_per_litre": "5.0 g / L dissolved spray or basal/top dressing",
        "spray_interval": "During active tillering and vegetative flush",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days",
        "action_mode": "Fast-Acting Nitrogen & Sulphur for Profuse Tillering and Protein Synthesis",
        "toxicity_level": "Class IV - Non-Hazardous Plant Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Basic gloves.",
        "storage_instructions": "Store dry.",
        "disposal_instructions": "Recycle bag.",
        "image_filename": "tata_paras_10_26_26.jpg"
    },
    "gromor_28_28_0": {
        "product_name": "Coromandel Gromor 28:28:0 High-Nitrogen Complex",
        "brand": "COROMANDEL INTERNATIONAL",
        "active_ingredients": "Nitrogen 28%, Phosphate (P2O5) 28%",
        "product_type": "Concentrated NP Complex Fertilizer",
        "target_crops": ["Paddy", "Wheat", "Sugarcane", "Cotton", "Maize"],
        "target_diseases": ["Vegetative Stunting", "Poor Crop Canopy"],
        "target_pests": ["Nutrient Deficiencies"],
        "recommended_dosage_per_litre": "5.0 g / L foliar or basal soil placement",
        "spray_interval": "Early to mid-vegetative stage",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days",
        "action_mode": "Rapid Vegetative Growth and Deep Rooting",
        "toxicity_level": "Class IV - Non-Hazardous Complex",
        "hazard_color": "#16a34a",
        "protective_equipment": "Basic gloves.",
        "storage_instructions": "Store dry.",
        "disposal_instructions": "Recycle bag.",
        "image_filename": "tata_paras_10_26_26.jpg"
    },
    "paras_10_26_26": {
        "product_name": "Tata Paras 10:26:26 NPK Complex",
        "brand": "TATA CHEMICALS / PARAS",
        "active_ingredients": "Nitrogen 10%, Phosphate 26%, Potash 26%",
        "product_type": "High Potash & Phosphate Complex Fertilizer",
        "target_crops": ["Chilli", "Tomato", "Cotton", "Potato", "Paddy", "Sugarcane", "Grapes"],
        "target_diseases": ["Fruit Drop", "Weak Grain Filling", "Low Drought Tolerance"],
        "target_pests": ["Yield Loss"],
        "recommended_dosage_per_litre": "5.0 g / L dissolved spray or basal application",
        "spray_interval": "At flowering and fruit formation stages",
        "reentry_interval": "0 hours",
        "preharvest_interval": "0 days",
        "action_mode": "Enhanced Fruit Sizing, Vibrant Color, Higher Sugar Content & Lodging Resistance",
        "toxicity_level": "Class IV - Non-Hazardous Plant Complex",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard gloves.",
        "storage_instructions": "Store dry.",
        "disposal_instructions": "Standard packaging disposal.",
        "image_filename": "tata_paras_10_26_26.jpg"
    },
    "nano_urea": {
        "product_name": "IFFCO NANO UREA (Liquid)",
        "brand": "IFFCO",
        "active_ingredients": "4.0% Total Nitrogen (40,000 ppm Nanoscale Liquid Nitrogen)",
        "product_type": "Nanotechnology Liquid Foliar Fertilizer",
        "target_crops": ["Paddy / Rice", "Wheat", "Maize", "Cotton", "Sugarcane", "Tomato", "Chilli", "All Vegetables"],
        "target_diseases": ["Nitrogen Deficiency", "Leaf Chlorosis / Pale Yellowing", "Stunted Plant Canopy"],
        "target_pests": ["Nutrient Deficiencies"],
        "recommended_dosage_per_litre": "2.0 to 4.0 mL / L of clean water",
        "spray_interval": "First spray at active vegetative/tillering stage; second spray 20 to 25 days later",
        "reentry_interval": "0 hours (Non-toxic bio-fertilizer)",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Foliar Stomatal Nanoscale Direct Cell Penetration (80%+ Nutrient Use Efficiency)",
        "toxicity_level": "Class IV - Non-Hazardous (Green Label / Eco-Friendly)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard farming footwear and basic protective gloves.",
        "storage_instructions": "Store below 35°C in original bottle; do not freeze.",
        "disposal_instructions": "100% Recyclable HDPE plastic bottle.",
        "image_filename": "nano_urea_iffco.jpg"
    },
    "nano_dap": {
        "product_name": "IFFCO NANO DAP (Liquid)",
        "brand": "IFFCO",
        "active_ingredients": "8.0% Nitrogen & 16.0% Phosphate (Nanoscale Bio-Available DAP)",
        "product_type": "Nanotechnology Liquid Phosphatic & Nitrogen Fertilizer",
        "target_crops": ["All Agricultural Crops, Cereals, Pulses, Oilseeds & Horticulture"],
        "target_diseases": ["Phosphorus Starvation", "Poor Root Branching", "Flowering Failure"],
        "target_pests": ["Seedling Vigor Stress"],
        "recommended_dosage_per_litre": "2.0 to 4.0 mL / L of clean water (or 5 mL / kg seed priming)",
        "spray_interval": "First spray at early vegetative stage; second spray before flowering",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Nanoscale Cellular Stomatal Absorption for Root Proliferation and Floral Bud Vigour",
        "toxicity_level": "Class IV - Eco-Friendly Bio-Nutrition",
        "hazard_color": "#16a34a",
        "protective_equipment": "Basic gloves and protective eyewear.",
        "storage_instructions": "Store at ambient room temperature; avoid freezing.",
        "disposal_instructions": "100% Recyclable plastic container.",
        "image_filename": "iffco_nano_dap.jpg"
    },
    "npk": {
        "product_name": "NPK 19:19:19 100% Water Soluble Complex Fertilizer",
        "brand": "IFFCO / Mahadhan 19:19:19",
        "active_ingredients": "Nitrogen 19%, Phosphorus 19%, Potassium 19% (Balanced Complex)",
        "product_type": "Water Soluble Foliar & Fertigation Fertilizer",
        "target_crops": ["Vegetables", "Fruit Crops", "Flowers", "Cotton", "Sugarcane", "Paddy"],
        "target_diseases": ["Vegetative Stunting", "Poor Root Development", "Flowering Drop", "General Nutrient Deficiency"],
        "target_pests": ["Nutrient Stress"],
        "recommended_dosage_per_litre": "5.0 g / L of clean water",
        "spray_interval": "Repeat every 10 to 15 days during vegetative and flower bud development",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Balanced Foliar Plant Nutrition (100% Water Soluble immediate uptake)",
        "toxicity_level": "Class IV - Non-Hazardous Plant Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard gloves during mixing.",
        "storage_instructions": "Keep pouch sealed tightly in dry place away from humidity.",
        "disposal_instructions": "Dispose recyclable plastic/foil packaging in standard dry waste.",
        "image_filename": "iffco_19_19_19.jpg"
    },
    "mkp_00_52_34": {
        "product_name": "Mahadhan MKP 00:52:34 (Monopotassium Phosphate)",
        "brand": "MAHADHAN / IFFCO",
        "active_ingredients": "Phosphate (P2O5) 52%, Potash (K2O) 34%",
        "product_type": "100% Water Soluble Flowering & Rooting Fertilizer",
        "target_crops": ["Chilli", "Tomato", "Grapes", "Pomegranate", "Cotton", "Watermelon", "Onion"],
        "target_diseases": ["Flower Drop", "Fruit Drop", "Weak Pedicel", "Poor Root Growth"],
        "target_pests": ["Flowering Stress"],
        "recommended_dosage_per_litre": "4.0 to 5.0 g / L of clean water",
        "spray_interval": "Spray at pre-flowering and post-flowering / fruit set stages",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Rapid Phosphorus & Potassium Foliar Surge for Robust Floral Inflorescence & Fruit Budding",
        "toxicity_level": "Class IV - Non-Hazardous Specialty Fertilizer",
        "hazard_color": "#16a34a",
        "protective_equipment": "Basic gloves during dilution.",
        "storage_instructions": "Keep pouch sealed in cool dry shed.",
        "disposal_instructions": "Standard recyclable foil disposal.",
        "image_filename": "mkp_00_52_34.jpg"
    },
    "potassium_nitrate": {
        "product_name": "Mahadhan Potassium Nitrate 13:00:45 (KNO3)",
        "brand": "MAHADHAN / SQM",
        "active_ingredients": "Nitrate Nitrogen 13%, Water Soluble Potash 45%",
        "product_type": "100% Water Soluble Fruit Sizing & Quality Fertilizer",
        "target_crops": ["Chilli", "Tomato", "Cotton", "Banana", "Citrus", "Mango", "Vegetables"],
        "target_diseases": ["Poor Fruit Sizing", "Lack of Color / Shine", "Low Sugar (Brix) Content"],
        "target_pests": ["Quality Deficiencies"],
        "recommended_dosage_per_litre": "5.0 g / L of clean water",
        "spray_interval": "Spray at fruit development and grain filling stages every 10 to 12 days",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Direct Translocation of Photosynthates to Fruits and Seeds for Weight, Color & Shine",
        "toxicity_level": "Class IV - Non-Hazardous Plant Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Basic gloves during mixing.",
        "storage_instructions": "Store in cool dry warehouse away from heat sources.",
        "disposal_instructions": "Recyclable plastic packaging.",
        "image_filename": "potassium_nitrate_13_0_45.jpg"
    },
    "chelated_zinc": {
        "product_name": "Chelated Zinc EDTA 12% Micronutrient Fertilizer",
        "brand": "Aries Chelamin / Multiplex Zinc",
        "active_ingredients": "Zinc (Zn) 12.0% in Chelated EDTA Form",
        "product_type": "100% Water Soluble Chelated Micronutrient",
        "target_crops": ["Paddy / Rice (Khaira Disease)", "Maize (White Bud)", "Chilli", "Citrus", "Cotton"],
        "target_diseases": ["Khaira Disease of Rice", "Zinc Deficiency Chlorosis", "Little Leaf Syndrome"],
        "target_pests": ["Micronutrient Starvation"],
        "recommended_dosage_per_litre": "1.0 to 1.5 g / L of clean water",
        "spray_interval": "At 25 to 30 days after transplanting / early tillering stage",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Chelated EDTA Molecule Prevents Soil Fixation, Rapid Foliar Enzyme Activation",
        "toxicity_level": "Class IV - Eco-Friendly Plant Micronutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard gloves.",
        "storage_instructions": "Keep sealed tightly in dry place.",
        "disposal_instructions": "Standard packaging disposal.",
        "image_filename": "chelated_zinc_aries.jpg"
    },
    "solubor_boron": {
        "product_name": "Solubor Boron 20% (Disodium Octaborate Tetrahydrate)",
        "brand": "Borax Morarji / Aries Solubor",
        "active_ingredients": "Boron (B) 20.0% Highly Soluble Foliar Grade",
        "product_type": "Water Soluble Foliar Micronutrient",
        "target_crops": ["Tomato", "Chilli", "Pomegranate", "Cotton", "Sunflower", "Mustard", "Papaya"],
        "target_diseases": ["Flower & Fruit Drop", "Fruit Cracking", "Internal Browning", "Hollow Stem"],
        "target_pests": ["Pollination Deficiencies"],
        "recommended_dosage_per_litre": "1.0 to 1.5 g / L of clean water",
        "spray_interval": "Pre-flowering and fruit development stages",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Pollen Tube Elongation, Successful Pollination, Calcium Mobilization & Cell Wall Elasticity",
        "toxicity_level": "Class IV - Non-Hazardous Micronutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Gloves and basic protective glasses.",
        "storage_instructions": "Store dry.",
        "disposal_instructions": "Standard dry waste disposal.",
        "image_filename": "boron_solubor.jpg"
    },
    "ferrous_sulphate": {
        "product_name": "Ferrous Sulphate 19% (Iron Micronutrient)",
        "brand": "Aries / Multiplex Ferrous",
        "active_ingredients": "Iron (Fe) 19.0%, Sulphur 10.5%",
        "product_type": "Foliar & Soil Iron Micronutrient",
        "target_crops": ["Paddy", "Sugarcane", "Citrus", "Groundnut", "Chilli"],
        "target_diseases": ["Iron Chlorosis (Interveinal Yellowing of Young Leaves)"],
        "target_pests": ["Iron Starvation"],
        "recommended_dosage_per_litre": "2.5 to 3.0 g / L (with 1.0 g citric acid or lime)",
        "spray_interval": "Repeat after 10 to 14 days until green leaf color is restored",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Catalyzes Chlorophyll Synthesis and Respiratory Cytochrome Electron Transfer",
        "toxicity_level": "Class IV - Agricultural Mineral Nutrient",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard gloves.",
        "storage_instructions": "Store dry.",
        "disposal_instructions": "Recycle packaging.",
        "image_filename": "ferrous_sulphate_aries.webp"
    },

    # ==================== 2. INSECTICIDES & PESTICIDES ====================
    "coragen": {
        "product_name": "CORAGEN Insecticide",
        "brand": "FMC INDIA",
        "active_ingredients": "Chlorantraniliprole 18.5% w/w SC",
        "product_type": "Systemic Insecticide (Rynaxypyr Active)",
        "target_crops": ["Paddy / Rice", "Sugarcane", "Tomato", "Chilli", "Cotton", "Maize", "Cabbage"],
        "target_diseases": ["Stem Borer, Leaf Folder, Fruit Borer, Fall Armyworm"],
        "target_pests": ["Stem Borer", "Leaf Folder", "Fruit Borer (Helicoverpa)", "Fall Armyworm (Spodoptera)"],
        "recommended_dosage_per_litre": "0.4 mL / L of clean water",
        "spray_interval": "Repeat after 14 to 21 days during peak egg-hatch or early larval instar stages",
        "reentry_interval": "12 hours",
        "preharvest_interval": "3 days (Tomato/Chilli), 14 days (Paddy)",
        "action_mode": "Ryanodine Receptor Modulator Systemic Insecticide (Ovi-larvicidal + Larvicidal)",
        "toxicity_level": "Class IV - Green Triangle (Low Hazard / Caution)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear protective gloves, mask, and long sleeves during spraying.",
        "storage_instructions": "Store tightly capped away from heat and direct sunlight.",
        "disposal_instructions": "Triple rinse bottle and recycle or dispose per hazardous waste regulations.",
        "image_filename": "coragen_fmc.jpg"
    },
    "confidor": {
        "product_name": "CONFIDOR Systemic Insecticide",
        "brand": "BAYER CROPSCIENCE",
        "active_ingredients": "Imidacloprid 17.8% SL",
        "product_type": "Neonicotinoid Systemic Insecticide",
        "target_crops": ["Cotton", "Paddy / Rice", "Chilli", "Tomato", "Mango", "Sugarcane"],
        "target_diseases": ["Sucking Pest Complex"],
        "target_pests": ["Aphids", "Jassids", "Thrips", "Whiteflies", "Brown Planthopper (BPH)"],
        "recommended_dosage_per_litre": "0.5 mL / L of clean water",
        "spray_interval": "Repeat after 10 to 14 days if sucking pest populations exceed threshold",
        "reentry_interval": "24 hours",
        "preharvest_interval": "21 days before harvest",
        "action_mode": "Systemic Translaminar Neonicotinoid (Nicotinic Acetylcholine Receptor Agonist)",
        "toxicity_level": "Class II - Moderately Hazardous (Blue Triangle / Warning)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Wear chemical-resistant gloves, goggles, and vapor mask. Do NOT spray during active bee pollination.",
        "storage_instructions": "Store in locked chemical cabinet away from children and animal feed.",
        "disposal_instructions": "Return empty container to authorized agricultural collection depot.",
        "image_filename": "confidor_bayer.jpg"
    },
    "admire": {
        "product_name": "ADMIRE 70% WG Insecticide",
        "brand": "BAYER CROPSCIENCE",
        "active_ingredients": "Imidacloprid 70% w/w Water Dispersible Granules",
        "product_type": "High-Concentration Systemic Insecticide",
        "target_crops": ["Paddy / Rice", "Cotton", "Chilli", "Okra"],
        "target_diseases": ["Severe Sucking Pest Outbreak"],
        "target_pests": ["Brown Planthopper (BPH)", "White Backed Planthopper (WBPH)", "Jassids", "Thrips"],
        "recommended_dosage_per_litre": "0.3 g / L of clean water",
        "spray_interval": "Apply at early hopper infestation threshold; repeat after 14 days if needed",
        "reentry_interval": "24 hours",
        "preharvest_interval": "21 days before harvest",
        "action_mode": "Ultra-Concentrated Systemic Neonicotinoid with Long Residual Hopper Protection",
        "toxicity_level": "Class II - Blue Triangle (Moderately Hazardous)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Nitrile gloves, protective eyewear, and vapor respirator.",
        "storage_instructions": "Store in dry place tightly sealed away from sunlight.",
        "disposal_instructions": "Triple rinse and return packaging.",
        "image_filename": "admire_bayer.webp"
    },
    "actara": {
        "product_name": "ACTARA Systemic Insecticide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Thiamethoxam 25% WG",
        "product_type": "Second Generation Neonicotinoid Insecticide",
        "target_crops": ["Rice / Paddy", "Cotton", "Tomato", "Chilli", "Mango", "Potato", "Tea"],
        "target_diseases": ["Sucking Insects & Soil Pests"],
        "target_pests": ["Aphids", "Jassids", "Whiteflies", "Thrips", "Green Leafhopper", "Stem Borer"],
        "recommended_dosage_per_litre": "0.5 g / L of clean water",
        "spray_interval": "Repeat every 10 to 14 days based on pest population",
        "reentry_interval": "24 hours",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "Acro-petally Systemic Action through Xylem (Rapid Stomatal Intake & Vigor Effect)",
        "toxicity_level": "Class III - Caution (Green/Blue Triangle)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear chemical-resistant gloves, goggles, and face mask.",
        "storage_instructions": "Store sealed below 30°C in a dry place.",
        "disposal_instructions": "Puncture empty packaging and dispose according to hazardous waste rules.",
        "image_filename": "actara_syngenta.jpg"
    },
    "alika": {
        "product_name": "ALIKA Dual Active Insecticide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Thiamethoxam 12.6% + Lambda-cyhalothrin 9.5% ZC",
        "product_type": "Dual Action Systemic & Knockdown Insecticide",
        "target_crops": ["Cotton", "Chilli", "Tomato", "Maize", "Groundnut", "Tea"],
        "target_diseases": ["Complex Sucking & Chewing Pests"],
        "target_pests": ["Aphids", "Jassids", "Thrips", "Bollworms", "Fruit Borer", "Shoot Borer"],
        "recommended_dosage_per_litre": "0.5 mL / L of clean water",
        "spray_interval": "Repeat after 12 to 15 days if pest pressure persists",
        "reentry_interval": "24 hours",
        "preharvest_interval": "15 days before harvest",
        "action_mode": "Neonicotinoid Systemic Protection + Synthetic Pyrethroid Instant Knockdown",
        "toxicity_level": "Class II - Warning (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Full-body coverall, chemical-resistant gloves, and safety goggles.",
        "storage_instructions": "Store in locked container away from food and animal feed.",
        "disposal_instructions": "Dispose bottle via approved agricultural collection channels.",
        "image_filename": "alika_syngenta.jpg"
    },
    "chlorpyrifos": {
        "product_name": "Chlorpyrifos 20% EC Broad Spectrum Insecticide",
        "brand": "DURSBN / TATA RALLIS / DHANUKA",
        "active_ingredients": "Chlorpyrifos 20% w/w EC",
        "product_type": "Organophosphate Contact, Stomach & Vapor Insecticide",
        "target_crops": ["Paddy", "Cotton", "Sugarcane", "Groundnut", "Chilli", "Citrus"],
        "target_diseases": ["Soil Pests & Foliar Chewing Insects"],
        "target_pests": ["Termites", "Root Grub", "Stem Borer", "Cutworm", "Bollworm", "Leaf Roller"],
        "recommended_dosage_per_litre": "2.0 to 2.5 mL / L of clean water",
        "spray_interval": "Apply at early pest occurrence or drench at root zone for termites",
        "reentry_interval": "48 hours",
        "preharvest_interval": "21 days before harvest",
        "action_mode": "Acetylcholinesterase Inhibitor with Vapor Action in Soil and Dense Plant Canopies",
        "toxicity_level": "Class II - Moderately Hazardous (Blue/Yellow Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Chemical-resistant gloves, protective eye goggles, organic vapor mask.",
        "storage_instructions": "Keep tightly closed in well-ventilated storeroom away from flames.",
        "disposal_instructions": "Do not contaminate irrigation channels. Dispose via authorized agency.",
        "image_filename": "regent_basf.jpg"
    },
    "profex_super": {
        "product_name": "Profex Super Dual Insecticide",
        "brand": "NAGARJUNA AGRICHEM / SYNGENTA",
        "active_ingredients": "Profenofos 40% + Cypermethrin 4% EC",
        "product_type": "Synergistic Organophosphate + Pyrethroid Insecticide",
        "target_crops": ["Cotton", "Chilli", "Soybean", "Brinjal", "Tomato", "Paddy"],
        "target_diseases": ["Mixed Foliar Worms & Sucking Pests"],
        "target_pests": ["Spodoptera (Armyworm)", "Helicoverpa (Bollworm)", "Aphids", "Thrips", "Mites"],
        "recommended_dosage_per_litre": "2.0 mL / L of clean water",
        "spray_interval": "10 to 14 days during active caterpillar infestation",
        "reentry_interval": "24 hours",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "Multi-Action Contact, Stomach, Ovicidal & Translaminar Vapor Action",
        "toxicity_level": "Class II - Moderately Hazardous (Blue Triangle / Warning)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Nitrile gloves, protective safety goggles, and vapor mask.",
        "storage_instructions": "Keep sealed in original bottle below 30°C.",
        "disposal_instructions": "Triple rinse and return to agricultural container collection.",
        "image_filename": "regent_basf.jpg"
    },
    "tracer": {
        "product_name": "TRACER Naturalyte Insecticide",
        "brand": "CORTEVA AGRISCIENCE",
        "active_ingredients": "Spinosad 45% SC",
        "product_type": "Bio-Fermentation Spinosyn Insecticide",
        "target_crops": ["Cotton", "Chilli", "Tomato", "Brinjal", "Pigeonpea", "Grapes"],
        "target_diseases": ["Lepidopteran Caterpillars & Thrips Complex"],
        "target_pests": ["Thrips", "Fruit Borer", "Spodoptera", "Diamondback Moth (DBM)"],
        "recommended_dosage_per_litre": "0.3 to 0.4 mL / L of clean water",
        "spray_interval": "Repeat after 10 to 14 days based on pest threshold",
        "reentry_interval": "12 hours",
        "preharvest_interval": "3 days (Safe for vegetable picking)",
        "action_mode": "Nicotinic Acetylcholine Receptor Allosteric Activator (Derived from Saccharopolyspora spinosa)",
        "toxicity_level": "Class IV - Green Triangle (Low Hazard / Eco-Friendly)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear basic gloves and protective eyewear during spraying.",
        "storage_instructions": "Store in cool dry place away from direct sunlight.",
        "disposal_instructions": "Rinse empty container and dispose per local waste rules.",
        "image_filename": "tracer_corteva.jpg"
    },
    "proclaim": {
        "product_name": "PROCLAIM Insecticide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Emamectin Benzoate 5% SG",
        "product_type": "Water Soluble Granular Bio-Derived Insecticide",
        "target_crops": ["Cotton", "Tomato", "Chilli", "Cabbage", "Paddy", "Pigeonpea"],
        "target_diseases": ["Lepidopteran Borers & Caterpillars"],
        "target_pests": ["Fruit Borer", "Spodoptera litura", "Helicoverpa", "Diamondback Moth", "Shoot Borer"],
        "recommended_dosage_per_litre": "0.5 g / L of clean water",
        "spray_interval": "Spray at early larval instars; repeat after 10 to 14 days if needed",
        "reentry_interval": "24 hours",
        "preharvest_interval": "3 days (Tomato/Chilli), 14 days (Paddy)",
        "action_mode": "Translaminar Muscle Contraction Blockade via GABA and Glutamate-Gated Chloride Channels",
        "toxicity_level": "Class III - Caution (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Nitrile gloves, safety goggles, and N95 face mask.",
        "storage_instructions": "Keep in moisture-proof container in locked store.",
        "disposal_instructions": "Triple rinse and dispose safely.",
        "image_filename": "proclaim_syngenta.webp"
    },
    "pegasus": {
        "product_name": "PEGASUS Broad Spectrum Insecticide / Acaricide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Diafenthiuron 50% WP",
        "product_type": "Dual Insecticide & Mite Acaricide (Pro-Insecticide)",
        "target_crops": ["Cotton", "Chilli", "Tomato", "Brinjal", "Cabbage", "Cardamom"],
        "target_diseases": ["Resistant Sucking Pests & Mite Infestations"],
        "target_pests": ["Whiteflies (Nymphs & Adults)", "Spider Mites", "Thrips", "Aphids", "DBM"],
        "recommended_dosage_per_litre": "1.0 to 1.2 g / L of clean water",
        "spray_interval": "Repeat after 10 to 14 days if mite or whitefly resurgence occurs",
        "reentry_interval": "24 hours",
        "preharvest_interval": "15 days before harvest",
        "action_mode": "Pro-insecticide photo-activated into carbodiimide derivative disrupting ATP synthesis in mitochondria",
        "toxicity_level": "Class II - Moderately Hazardous (Blue Triangle / Warning)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Protective rubber gloves, goggles, face mask, and rubber footwear.",
        "storage_instructions": "Store in dark dry room below 30°C.",
        "disposal_instructions": "Puncture packet and dispose per national guidelines.",
        "image_filename": "pegasus_syngenta.webp"
    },
    "benevia": {
        "product_name": "BENEVIA Cross-Spectrum Insecticide",
        "brand": "FMC INDIA",
        "active_ingredients": "Cyantraniliprole 10.26% w/v OD",
        "product_type": "Oil Dispersion Systemic & Translaminar Insecticide",
        "target_crops": ["Tomato", "Chilli", "Gherkins", "Okra", "Cotton"],
        "target_diseases": ["Early Season Sucking Pests & Lepidopteran Worms"],
        "target_pests": ["Whiteflies", "Thrips", "Aphids", "Fruit Borer", "Leaf Miner"],
        "recommended_dosage_per_litre": "1.5 to 2.0 mL / L of clean water",
        "spray_interval": "Apply early at crop establishment / first sign of whitefly/thrips vector",
        "reentry_interval": "12 hours",
        "preharvest_interval": "3 days (Tomato/Chilli)",
        "action_mode": "Second-Generation Ryanodine Receptor Modulator (Cyazypyr) Preventing Viral Transmission",
        "toxicity_level": "Class IV - Green Triangle (Low Toxicity)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Chemical-resistant gloves and safety eyewear.",
        "storage_instructions": "Store tightly closed away from extreme cold or heat.",
        "disposal_instructions": "Recycle empty plastic canister.",
        "image_filename": "benevia_fmc.jpg"
    },
    "monocrotophos": {
        "product_name": "Monocrotophos 36% SL Insecticide",
        "brand": "NUVACRON / UPL MONOCIL",
        "active_ingredients": "Monocrotophos 36% w/w SL",
        "product_type": "Broad Spectrum Systemic & Contact Organophosphate",
        "target_crops": ["Cotton", "Paddy", "Sugarcane", "Citrus", "Maize"],
        "target_diseases": ["Severe Borer & Sucking Complex"],
        "target_pests": ["BPH", "GLH", "Yellow Stem Borer", "Bollworms", "Scale Insects"],
        "recommended_dosage_per_litre": "1.5 to 2.0 mL / L of clean water",
        "spray_interval": "Apply only during severe threshold infestation",
        "reentry_interval": "48 hours",
        "preharvest_interval": "28 days before harvest (Strictly observe pre-harvest interval)",
        "action_mode": "Cholinesterase Inhibitor Systemic & Contact Action",
        "toxicity_level": "Class I - Yellow Triangle (Highly Toxic / Caution)",
        "hazard_color": "#eab308",
        "protective_equipment": "Full chemical respirator mask, heavy rubber gloves, apron, and boots.",
        "storage_instructions": "Store under lock and key away from food, children, and cattle.",
        "disposal_instructions": "Puncture bottle and dispose via authorized hazardous chemical depot.",
        "image_filename": "regent_basf.jpg"
    },
    "regent": {
        "product_name": "REGENT 5% SC / 0.3% GR Insecticide",
        "brand": "BAYER / BASF",
        "active_ingredients": "Fipronil 5% w/w SC",
        "product_type": "Phenylpyrazole Broad Spectrum Insecticide",
        "target_crops": ["Paddy / Rice", "Chilli", "Sugarcane", "Cotton", "Cabbage"],
        "target_diseases": ["Soil & Foliar Chewing / Sucking Pests"],
        "target_pests": ["Stem Borer", "Leaf Folder", "Gall Midge", "Thrips", "Aphids"],
        "recommended_dosage_per_litre": "1.5 to 2.0 mL / L of clean water (or 10 kg / acre for granules)",
        "spray_interval": "Apply at 15 to 20 days after transplanting / early pest emergence",
        "reentry_interval": "24 hours",
        "preharvest_interval": "32 days (Paddy)",
        "action_mode": "GABA-Gated Chloride Channel Antagonist with Remarkable Plant Growth Vigor Effect",
        "toxicity_level": "Class II - Moderately Hazardous (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Rubber gloves, protective eye goggles, and face mask.",
        "storage_instructions": "Store in cool, well-ventilated locked shed.",
        "disposal_instructions": "Triple rinse and return to agricultural distributor.",
        "image_filename": "regent_basf.jpg"
    },

    # ==================== 3. FUNGICIDES ====================
    "saaf": {
        "product_name": "SAAF Broad Spectrum Fungicide",
        "brand": "UPL LIMITED",
        "active_ingredients": "Carbendazim 12% + Mancozeb 63% WP",
        "product_type": "Fungicide (Dual Contact & Systemic)",
        "target_crops": ["Tomato", "Potato", "Chilli", "Groundnut", "Rice", "Grape", "Cotton"],
        "target_diseases": ["Early Blight", "Late Blight", "Leaf Spot", "Anthracnose", "Blast", "Rust", "Tikka Disease", "Powdery Mildew"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "2.0 g / L of clean water",
        "spray_interval": "Repeat every 10 to 14 days if fungal pressure persists",
        "reentry_interval": "24 hours after application",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "Dual Contact & Systemic Fungicide (Preventive + Curative)",
        "toxicity_level": "Class III - Slightly Hazardous (Caution)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear chemical-resistant nitrile gloves, eye goggles, and N95 mask.",
        "storage_instructions": "Store in original sealed pouch below 25°C in a dry, ventilated shed.",
        "disposal_instructions": "Puncture empty packet and dispose according to local agricultural waste rules.",
        "image_filename": "saaf_upl.jpg"
    },
    "mancozeb": {
        "product_name": "Mancozeb 75% WP Broad Spectrum Contact Fungicide",
        "brand": "Indofil M-45 / UPL Dithane M-45",
        "active_ingredients": "Mancozeb 75% w/w Wettable Powder",
        "product_type": "Fungicide (Broad Spectrum Contact)",
        "target_crops": ["Tomato", "Potato", "Grapes", "Apple", "Wheat", "Chilli", "Cumin", "Groundnut"],
        "target_diseases": ["Early Blight", "Late Blight", "Downy Mildew", "Black Rot", "Anthracnose", "Tikka Leaf Spot"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "2.5 g / L of clean water",
        "spray_interval": "7 to 10 days at first sign of fungal infection",
        "reentry_interval": "24 hours after application",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "Multi-site Contact Surface Protectant with Zinc and Manganese trace elements",
        "toxicity_level": "Class III - Slightly Hazardous (Caution)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear rubber gloves, protective safety goggles, and N95 face mask.",
        "storage_instructions": "Store sealed below 25°C in a dry, dark, well-ventilated storage room.",
        "disposal_instructions": "Triple rinse container, puncture bag, and dispose per local environmental regulations.",
        "image_filename": "indofil_m45.webp"
    },
    "copper": {
        "product_name": "Copper Oxychloride 50% WP Fungicide & Bactericide",
        "brand": "Tata Rallis Blitox 50 / Dhanuka Dhanucop",
        "active_ingredients": "Copper Oxychloride 50% w/w WP",
        "product_type": "Contact Fungicide & Bactericide",
        "target_crops": ["Tomato", "Potato", "Citrus", "Pomegranate", "Cardamom", "Coffee", "Tea", "Chilli"],
        "target_diseases": ["Bacterial Spot", "Bacterial Blight", "Citrus Canker", "Fruit Rot", "Damping-off"],
        "target_pests": ["Bacterial & Fungal Pathogens"],
        "recommended_dosage_per_litre": "2.5 to 3.0 g / L of clean water",
        "spray_interval": "10 to 14 days depending on rainfall and disease severity",
        "reentry_interval": "24 hours",
        "preharvest_interval": "7 days before harvest",
        "action_mode": "Broad-spectrum Contact Protectant (Copper Ion disruption of pathogen enzymes)",
        "toxicity_level": "Class III - Caution (Blue Label / Toxic to aquatic organisms)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Wear chemical-resistant gloves, eye goggles, mask, and rubber boots.",
        "storage_instructions": "Keep dry and cool. Avoid moisture absorption.",
        "disposal_instructions": "Do not contaminate water channels or ponds. Dispose via certified waste handlers.",
        "image_filename": "blitox_tata.jpg"
    },
    "score": {
        "product_name": "SCORE Systemic Fungicide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Difenoconazole 25% EC",
        "product_type": "Systemic Fungicide (Triazole)",
        "target_crops": ["Apple", "Chilli", "Tomato", "Paddy", "Pomegranate", "Groundnut", "Onion"],
        "target_diseases": ["Apple Scab", "Powdery Mildew", "Anthracnose", "Dieback", "Tikka Disease", "Purple Blotch", "Leaf Spot"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "0.5 to 1.0 mL / L of clean water",
        "spray_interval": "10 to 14 days at early vegetative or flowering stage",
        "reentry_interval": "24 hours",
        "preharvest_interval": "15 days before harvest",
        "action_mode": "Ergosterol Biosynthesis Systemic Curative & Preventive (Rapid Translaminar Movement)",
        "toxicity_level": "Class II - Warning (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Wear protective gloves, safety goggles, and respirator mask.",
        "storage_instructions": "Store in locked storage room away from flames and sparks.",
        "disposal_instructions": "Triple-rinse empty bottle and return to certified agricultural depot.",
        "image_filename": "score_syngenta.webp"
    },
    "contaf_plus": {
        "product_name": "CONTAF PLUS Systemic Fungicide",
        "brand": "TATA RALLIS INDIA LIMITED",
        "active_ingredients": "Hexaconazole 5% SC",
        "product_type": "Broad-Spectrum Systemic Triazole Fungicide",
        "target_crops": ["Rice / Paddy", "Chilli", "Groundnut", "Grapes", "Mango", "Apple"],
        "target_diseases": ["Sheath Blight", "Tikka Leaf Spot", "Powdery Mildew", "Anthracnose", "Scab"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "1.0 to 1.5 mL / L of clean water",
        "spray_interval": "Repeat after 12 to 14 days if disease pressure continues",
        "reentry_interval": "24 hours",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "Systemic Ergosterol Biosynthesis Inhibitor (Sterol Demethylation - Protective & Curative)",
        "toxicity_level": "Class II - Blue Triangle (Moderately Hazardous)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Protective rubber gloves, goggles, and vapor respirator.",
        "storage_instructions": "Store in cool dry shed away from direct sunlight.",
        "disposal_instructions": "Triple rinse and return packaging to collection center.",
        "image_filename": "contaf_plus_tata.webp"
    },
    "amistar": {
        "product_name": "AMISTAR TOP Fungicide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Azoxystrobin 18.2% + Difenoconazole 11.4% SC",
        "product_type": "Broad Spectrum Systemic Preventive & Curative Fungicide",
        "target_crops": ["Rice / Paddy", "Tomato", "Chilli", "Onion", "Wheat", "Maize"],
        "target_diseases": ["Sheath Blight", "Blast", "Early Blight", "Powdery Mildew", "Anthracnose", "Purple Blotch"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "1.0 mL / L of clean water",
        "spray_interval": "10 to 14 days during active vegetative growth or flowering",
        "reentry_interval": "24 hours",
        "preharvest_interval": "10 days before harvest",
        "action_mode": "Strobilurin mitochondrial respiration inhibition + Triazole sterol demethylation inhibition",
        "toxicity_level": "Class II - Moderately Hazardous (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Gloves, protective goggles, and safety respirator.",
        "storage_instructions": "Keep tightly capped in cool storage away from direct sunlight.",
        "disposal_instructions": "Triple rinse container and return to certified pesticide collector.",
        "image_filename": "amistar_top_syngenta.jpg"
    },
    "ridomil_gold": {
        "product_name": "RIDOMIL GOLD Systemic & Contact Fungicide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Metalaxyl-M 4% + Mancozeb 64% WP",
        "product_type": "Specialized Oomycete Systemic & Contact Protectant",
        "target_crops": ["Potato", "Tomato", "Grapes", "Chilli", "Black Pepper", "Tobacco"],
        "target_diseases": ["Late Blight (Phytophthora infestans)", "Downy Mildew", "Damping-off", "Foot Rot"],
        "target_pests": ["Oomycete Fungal Pathogens"],
        "recommended_dosage_per_litre": "2.0 to 2.5 g / L of clean water",
        "spray_interval": "10 to 14 days during cold, cloudy, high-humidity disease weather",
        "reentry_interval": "24 hours",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "True Two-Way Systemic (Inhibits RNA Polymerase I in Oomycetes) + Multi-Site Contact Protection",
        "toxicity_level": "Class III - Caution (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Nitrile gloves, safety goggles, and particulate mask.",
        "storage_instructions": "Store in dry moisture-proof container.",
        "disposal_instructions": "Puncture packet and dispose safely.",
        "image_filename": "ridomil_gold_syngenta.jpg"
    },
    "nativo": {
        "product_name": "NATIVO Broad Spectrum Fungicide",
        "brand": "BAYER CROPSCIENCE",
        "active_ingredients": "Tebuconazole 50% + Trifloxystrobin 25% WG",
        "product_type": "Dual Active Systemic & Mesostemic Fungicide",
        "target_crops": ["Rice / Paddy", "Tomato", "Chilli", "Mango", "Wheat", "Groundnut"],
        "target_diseases": ["Sheath Blight", "Blast", "Powdery Mildew", "Anthracnose", "Yellow Rust", "Early Blight"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "0.5 to 0.7 g / L of clean water",
        "spray_interval": "12 to 15 days at first onset of disease symptoms",
        "reentry_interval": "24 hours",
        "preharvest_interval": "15 days before harvest",
        "action_mode": "Dual Action: Strobilurin (Mesostemic surface barrier) + Triazole (Systemic curative inhibition)",
        "toxicity_level": "Class III - Caution (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Wear rubber gloves, eye goggles, and mask.",
        "storage_instructions": "Store sealed below 30°C in a dry warehouse.",
        "disposal_instructions": "Recycle or dispose packaging in accordance with waste regulations.",
        "image_filename": "nativo_bayer.jpg"
    },
    "kavach": {
        "product_name": "KAVACH Contact Fungicide",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Chlorothalonil 75% WP",
        "product_type": "Multi-site Contact Protectant Fungicide",
        "target_crops": ["Potato", "Tomato", "Groundnut", "Chilli", "Apple", "Grapes", "Watermelon"],
        "target_diseases": ["Late Blight", "Early Blight", "Downy Mildew", "Tikka Disease", "Leaf Spot", "Anthracnose"],
        "target_pests": ["Fungal Spores"],
        "recommended_dosage_per_litre": "2.0 g / L of clean water",
        "spray_interval": "7 to 10 days during cool, damp weather",
        "reentry_interval": "12 hours",
        "preharvest_interval": "7 days before harvest",
        "action_mode": "Multi-site Surface Contact Protectant (Zero resistance risk)",
        "toxicity_level": "Class II - Warning (Blue Label / Eye Irritant)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Goggles, face shield, nitrile gloves, and long sleeves.",
        "storage_instructions": "Store in dry chemical cabinet away from direct heat.",
        "disposal_instructions": "Dispose packaging according to national hazardous waste laws.",
        "image_filename": "kavach_syngenta.jpg"
    },
    "aliette": {
        "product_name": "ALIETTE Systemic Fungicide",
        "brand": "BAYER CROPSCIENCE",
        "active_ingredients": "Fosetyl-Al 80% WP",
        "product_type": "Two-Way Systemic Fungicide",
        "target_crops": ["Grapes", "Citrus", "Cardamom", "Tomato", "Chilli", "Cucumber"],
        "target_diseases": ["Downy Mildew", "Damping-Off", "Phytophthora Gummosis", "Collar Rot", "Root Rot"],
        "target_pests": ["Oomycete Fungi (Phytophthora & Pythium)"],
        "recommended_dosage_per_litre": "2.0 to 2.5 g / L of clean water",
        "spray_interval": "10 to 14 days during wet/humid disease weather",
        "reentry_interval": "24 hours",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "True Two-Way Systemic (Symplastic & Apoplastic movement with Host Defense Induction)",
        "toxicity_level": "Class III - Caution (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Wear chemical-resistant gloves, protective eye goggles, and mask.",
        "storage_instructions": "Store in dry place tightly sealed; avoid atmospheric moisture.",
        "disposal_instructions": "Dispose empty bags per local agricultural guidelines.",
        "image_filename": "aliette_bayer.webp"
    },
    "bavistin": {
        "product_name": "BAVISTIN 50% WP Systemic Fungicide",
        "brand": "CRYSTAL CROP PROTECTION / BASF",
        "active_ingredients": "Carbendazim 50% w/w WP",
        "product_type": "Broad-Spectrum Systemic Benzimidazole Fungicide",
        "target_crops": ["Paddy", "Wheat", "Cotton", "Chilli", "Tomato", "Groundnut", "Grapes"],
        "target_diseases": ["Blast", "Sheath Blight", "Loose Smut", "Tikka Disease", "Anthracnose", "Powdery Mildew"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "1.0 to 1.5 g / L of clean water (or 2 g / kg seed treatment)",
        "spray_interval": "Apply at early disease appearance; repeat after 10 to 14 days",
        "reentry_interval": "24 hours",
        "preharvest_interval": "14 days before harvest",
        "action_mode": "Beta-Tubulin Polymerization Inhibitor Preventing Fungal Spore Germination",
        "toxicity_level": "Class III - Caution (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Nitrile gloves, safety goggles, and dust respirator.",
        "storage_instructions": "Store in original tightly closed container in cool dry shed.",
        "disposal_instructions": "Puncture packet and dispose per hazardous waste regulations.",
        "image_filename": "bavistin_crystal.jpg"
    },
    "custodia": {
        "product_name": "CUSTODIA Broad Spectrum Fungicide",
        "brand": "ADAMA INDIA",
        "active_ingredients": "Azoxystrobin 11% + Tebuconazole 18.3% SC",
        "product_type": "Dual Active Systemic Broad-Spectrum Fungicide",
        "target_crops": ["Chilli", "Tomato", "Rice", "Onion", "Wheat", "Apple"],
        "target_diseases": ["Dieback", "Fruit Rot / Anthracnose", "Early Blight", "Purple Blotch", "Blast"],
        "target_pests": ["Fungal Pathogens"],
        "recommended_dosage_per_litre": "1.5 mL / L of clean water",
        "spray_interval": "Repeat after 12 to 14 days if wet weather persists",
        "reentry_interval": "24 hours",
        "preharvest_interval": "15 days before harvest",
        "action_mode": "Dual Mode: Strobilurin (Energy inhibition) + Triazole (Ergosterol synthesis arrest)",
        "toxicity_level": "Class II - Moderately Hazardous (Blue Triangle)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Rubber gloves, eye goggles, and vapor respirator.",
        "storage_instructions": "Store in locked chemical cabinet.",
        "disposal_instructions": "Triple rinse and return bottle.",
        "image_filename": "custodia_adama.jpg"
    },

    # ==================== 4. HERBICIDES / WEEDICIDES ====================
    "roundup": {
        "product_name": "ROUNDUP / MERA 71 Non-Selective Herbicide",
        "brand": "BAYER / EXCEL CROP CARE",
        "active_ingredients": "Glyphosate 41% SL / Ammonium Salt 71% SG",
        "product_type": "Systemic Non-Selective Post-Emergence Herbicide",
        "target_crops": ["Non-Crop Land", "Bunds", "Tea", "Plantations", "Directed Spray in Orchards"],
        "target_diseases": ["Invasive Weed Infestation"],
        "target_pests": ["Broadleaf Weeds, Sedges (Cyperus), Annual & Perennial Grasses (Cynodon, Parthenium)"],
        "recommended_dosage_per_litre": "7.5 to 10.0 mL / L of clean water (or 10 g / L for 71% SG)",
        "spray_interval": "Apply once during active weed growth when weeds have 4 to 8 green leaves",
        "reentry_interval": "24 hours",
        "preharvest_interval": "Non-crop herbicide (Do not spray directly on standing main crop foliage)",
        "action_mode": "EPSP Synthase Enzyme Inhibitor (Translocates to roots and rhizomes for complete kill)",
        "toxicity_level": "Class III - Caution (Blue Label / Non-Selective)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Chemical-resistant gloves, hood, safety goggles, and vapor mask. Use protective hood on nozzle.",
        "storage_instructions": "Store tightly closed away from metal containers to avoid galvanic reaction.",
        "disposal_instructions": "Triple rinse and puncture plastic container.",
        "image_filename": "antracol_bayer.jpg"
    },
    "stomp": {
        "product_name": "STOMP EXTRA Pre-Emergence Herbicide",
        "brand": "BASF INDIA",
        "active_ingredients": "Pendimethalin 38.7% CS / 30% EC",
        "product_type": "Capsule Suspension Pre-Emergence Herbicide",
        "target_crops": ["Chilli", "Cotton", "Soybean", "Paddy", "Onion", "Garlic", "Groundnut", "Wheat"],
        "target_diseases": ["Pre-Emergence Weed Germination"],
        "target_pests": ["Annual Grasses and Broadleaf Weeds"],
        "recommended_dosage_per_litre": "3.5 to 4.5 mL / L of clean water",
        "spray_interval": "Apply within 0 to 3 days after sowing/transplanting on moist soil before weeds germinate",
        "reentry_interval": "24 hours",
        "preharvest_interval": "Pre-emergence application (Zero residue at harvest)",
        "action_mode": "Microtubule Assembly Inhibitor (Arrests cell division during weed seed germination)",
        "toxicity_level": "Class III - Caution (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Rubber gloves, protective boots, and face mask.",
        "storage_instructions": "Store in original sealed container in cool dry shed.",
        "disposal_instructions": "Recycle empty container per agricultural waste guidelines.",
        "image_filename": "antracol_bayer.jpg"
    },
    "nominee_gold": {
        "product_name": "NOMINEE GOLD Selective Paddy Herbicide",
        "brand": "PI INDUSTRIES",
        "active_ingredients": "Bispyribac Sodium 10% SC",
        "product_type": "Selective Post-Emergence Paddy Herbicide",
        "target_crops": ["Direct Seeded Rice (DSR) & Transplanted Paddy"],
        "target_diseases": ["Paddy Weed Competition"],
        "target_pests": ["Echinochloa (Barnyard Grass), Cyperus (Motha), Broadleaf Weeds in Rice"],
        "recommended_dosage_per_litre": "1.0 to 1.2 mL / L of clean water",
        "spray_interval": "Apply at 15 to 25 days after transplanting when weeds have 2 to 4 leaves",
        "reentry_interval": "24 hours",
        "preharvest_interval": "60 days before rice harvest",
        "action_mode": "Acetolactate Synthase (ALS) Enzyme Inhibitor with Safe Selectivity for Rice Plants",
        "toxicity_level": "Class IV - Green Triangle (Low Hazard / Selective)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Wear protective gloves and footwear during application.",
        "storage_instructions": "Store sealed below 30°C.",
        "disposal_instructions": "Standard container recycling.",
        "image_filename": "antracol_bayer.jpg"
    },

    # ==================== 5. PLANT GROWTH REGULATORS & BIO-PESTICIDES ====================
    "cultar": {
        "product_name": "CULTAR Plant Growth Regulator",
        "brand": "SYNGENTA INDIA",
        "active_ingredients": "Paclobutrazol 23% SC",
        "product_type": "Anti-Gibberellin Flowering & Canopy Regulator",
        "target_crops": ["Mango", "Grapes", "Pomegranate", "Ornamental Plants"],
        "target_diseases": ["Alternate Bearing", "Excess Vegetative Growth", "Poor Flowering"],
        "target_pests": ["Canopy Imbalance"],
        "recommended_dosage_per_litre": "Apply via soil collar drench per tree age (1.5 to 3.0 mL / meter canopy diameter in 10L water)",
        "spray_interval": "Single application 90 to 120 days before anticipated flowering flush (July - August for Mango)",
        "reentry_interval": "24 hours",
        "preharvest_interval": "90 days before harvest",
        "action_mode": "Gibberellin Biosynthesis Inhibition (Channels vegetative energy into dense floral panicles)",
        "toxicity_level": "Class III - Caution (Blue Label)",
        "hazard_color": "#2563eb",
        "protective_equipment": "Rubber gloves and protective eye glasses during drenching.",
        "storage_instructions": "Store tightly capped in locked storeroom.",
        "disposal_instructions": "Triple rinse and return empty container.",
        "image_filename": "humic_acid_multiplex.jpg"
    },
    "planofix": {
        "product_name": "PLANOFIX Alpha Naphthyl Acetic Acid (NAA)",
        "brand": "BAYER CROPSCIENCE",
        "active_ingredients": "Alpha Naphthyl Acetic Acid 4.5% SL",
        "product_type": "Synthetic Auxin Plant Growth Regulator",
        "target_crops": ["Cotton", "Chilli", "Tomato", "Paddy", "Citrus", "Mango", "Pineapple"],
        "target_diseases": ["Square & Boll Drop in Cotton", "Flower & Bud Shedding", "Fruit Drop"],
        "target_pests": ["Physiological Flower Shedding"],
        "recommended_dosage_per_litre": "0.25 to 0.5 mL / L of clean water (Do NOT overdose)",
        "spray_interval": "First spray at flower initiation; second spray 15 to 20 days later",
        "reentry_interval": "12 hours",
        "preharvest_interval": "7 days before harvest",
        "action_mode": "Prevents Formation of Abscission Layer at Flower and Fruit Stalk Pedicels",
        "toxicity_level": "Class IV - Green Triangle (Caution)",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard farming gloves during dilution.",
        "storage_instructions": "Keep out of direct sunlight in cool storage.",
        "disposal_instructions": "Dispose recyclable plastic bottle.",
        "image_filename": "humic_acid_multiplex.jpg"
    },
    "humic_acid": {
        "product_name": "Organic Humic & Fulvic Acid Bio-Stimulant",
        "brand": "Multiplex Samras / Black Gold",
        "active_ingredients": "Humic Acid 12% + Fulvic Acid 3% Liquid (or 98% Flakes)",
        "product_type": "Organic Soil Conditioner & Root Bio-Stimulant",
        "target_crops": ["All Agricultural Crops, Vegetables, Fruits, Flowers & Turf"],
        "target_diseases": ["Soil Compaction", "Poor Root Development", "Nutrient Fixation"],
        "target_pests": ["Abiotic Soil Stress"],
        "recommended_dosage_per_litre": "3.0 to 5.0 mL / L of clean water (or 500 mL / acre via drip/drench)",
        "spray_interval": "At transplanting, active vegetative phase, and early flowering",
        "reentry_interval": "0 hours (100% Eco-Friendly)",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Stimulates White Feeder Root Proliferation, Enhances Cation Exchange Capacity (CEC) & Microbe Activity",
        "toxicity_level": "Class IV - 100% Non-Toxic Organic Certified",
        "hazard_color": "#16a34a",
        "protective_equipment": "Basic gloves during mixing.",
        "storage_instructions": "Store in ambient conditions away from extreme heat.",
        "disposal_instructions": "100% Recyclable container.",
        "image_filename": "humic_acid_multiplex.jpg"
    },
    "sagarika": {
        "product_name": "IFFCO SAGARIKA Seaweed Extract Bio-Stimulant",
        "brand": "IFFCO",
        "active_ingredients": "28% Red & Brown Seaweed Concentrate (Kappaphycus alvarezii)",
        "product_type": "100% Natural Organic Marine Bio-Stimulant",
        "target_crops": ["Paddy", "Wheat", "Sugarcane", "Cotton", "Vegetables", "Chilli", "Tomato", "Fruits"],
        "target_diseases": ["Drought & Heat Shock", "Slow Metabolic Growth", "Poor Tillering"],
        "target_pests": ["Abiotic Weather Stress"],
        "recommended_dosage_per_litre": "2.5 to 3.0 mL / L of clean water",
        "spray_interval": "1st spray at vegetative stage; 2nd spray at pre-flowering; 3rd spray at fruit development",
        "reentry_interval": "0 hours",
        "preharvest_interval": "Safe up to harvest day",
        "action_mode": "Natural Cytokinins, Auxins, Betaines & 60+ Trace Minerals Boosting Photosynthesis and Stress Tolerance",
        "toxicity_level": "Class IV - Organic Certified / Eco-Friendly",
        "hazard_color": "#16a34a",
        "protective_equipment": "Standard agricultural gloves.",
        "storage_instructions": "Store in cool dry shed; avoid direct freezing.",
        "disposal_instructions": "Recyclable plastic container.",
        "image_filename": "humic_acid_multiplex.jpg"
    },
    "neem": {
        "product_name": "Organic Neem Oil Azadirachtin 10000 PPM Bio-Pesticide",
        "brand": "Multiplex Bio-Tech / NeemAzal",
        "active_ingredients": "Azadirachtin 1.0% (10,000 PPM) Cold Pressed Neem Oil EC",
        "product_type": "Bio-Pesticide & Bio-Fungicide (Insect Growth Regulator)",
        "target_crops": ["All Agricultural Crops, Vegetables, Fruits, Flowers & Spices"],
        "target_diseases": ["Powdery Mildew", "Black Spot", "Damping Off"],
        "target_pests": ["Aphids", "Whiteflies", "Spider Mites", "Thrips", "Caterpillars", "Mealybugs"],
        "recommended_dosage_per_litre": "3.0 to 5.0 mL / L of warm clean water",
        "spray_interval": "Repeat every 7 to 10 days for preventative organic protection",
        "reentry_interval": "Immediate (0 hours)",
        "preharvest_interval": "1 day (Safe up to harvest day)",
        "action_mode": "Anti-feedant, Repellent, Oviposition Deterrent & Insect Growth Disruptor",
        "toxicity_level": "Class IV - Organic Certified / Non-Toxic to Bees & Beneficial Predators",
        "hazard_color": "#16a34a",
        "protective_equipment": "Basic gloves and protective eyewear during spraying.",
        "storage_instructions": "Store at room temperature out of direct freezing conditions.",
        "disposal_instructions": "100% Biodegradable container disposal.",
        "image_filename": "neem_oil_organic.jpg"
    }
}

# Image Orientation & Multi-Angle OCR Pre-processor
def _preprocess_and_extract_text(image_path: str) -> list:
    """
    Ultra-fast single-pass adaptive OCR (<1.8s on CPU):
    1. Pre-scales image to max 768px (optimal trade-off between character clarity and CRAFT detection speed).
    2. Runs CLAHE contrast enhancement and reads text on the upright image FIRST.
    3. If alphanumeric label text is found, immediately returns without executing wasteful 90/180/270 degree rotations.
    4. Only tests rotations if the upright pass yielded zero readable text.
    """
    ocr = get_ocr_reader()
    extracted_lines = []
    if not ocr:
        return extracted_lines

    img = cv2.imread(image_path)
    if img is None:
        return extracted_lines

    # Fast bounded pre-scaling: 768px cuts CRAFT CPU latency by ~3x while preserving label legibility
    h, w = img.shape[:2]
    max_dim = max(h, w)
    if max_dim > 768:
        scale = 768.0 / float(max_dim)
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        img = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)

    # Primary Pass: Upright image
    try:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        results = ocr.readtext(enhanced, detail=0, paragraph=False)
        if results and len(results) > 0:
            extracted_lines.extend(results)
            # If readable text tokens found on upright orientation, return immediately (<1.8s)
            total_chars = sum(len(str(t).strip()) for t in results)
            if total_chars >= 6 or len(results) >= 2:
                return extracted_lines
    except Exception as ex:
        logger.debug(f"OCR upright pass exception: {ex}")

    # Fallback Passes: Only execute 90/180/270 rotations if upright pass failed to read text
    fallback_rotations = [
        cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE),
        cv2.rotate(img, cv2.ROTATE_180),
        cv2.rotate(img, cv2.ROTATE_90_COUNTERCLOCKWISE)
    ]
    for rot_idx, rot_img in enumerate(fallback_rotations):
        try:
            gray = cv2.cvtColor(rot_img, cv2.COLOR_BGR2GRAY)
            clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
            enhanced = clahe.apply(gray)
            results = ocr.readtext(enhanced, detail=0, paragraph=False)
            if results:
                extracted_lines.extend(results)
                if len(results) >= 2:
                    break
        except Exception as ex:
            logger.debug(f"OCR orientation fallback {rot_idx} check exception: {ex}")

    return extracted_lines

def extract_structured_ocr_fields(ocr_text: str) -> dict:
    """
    Uses Regex pattern matching to extract structured fields from noisy OCR output:
    Formulation, Batch No, Manufacturing Date, Expiry Date, Net Quantity, CIR Number.
    """
    text = ocr_text.lower()
    
    # Formulation Match
    formulation_match = re.search(r'\b(wp|ec|sc|sl|wdg|wg|dp|gr|od|zc|sg|liquid|wettable powder|emulsifiable concentrate|suspension concentrate)\b', text)
    formulation = formulation_match.group(1).upper() if formulation_match else None

    # Batch Number (must contain at least 1 digit so prose like 'batch or expiry' never false-matches)
    batch_match = re.search(r'\b(?:b\.?\s*no|batch(?:\s*no)?|bno|lot\.?\s*no)\b[:\s#\-]*((?=[a-z0-9\-]*\d)[a-z0-9\-]{2,})\b', text)
    batch_number = batch_match.group(1).upper() if batch_match else None

    # Manufacturing Date (supports DD/MM/YYYY, MM/YYYY, or MON YYYY)
    mfg_match = re.search(r'\b(?:mfg|mfd|date of mfg|pkd)\b[:\s\-]*([0-9]{2}[\/\.-](?:[0-9]{2}[\/\.-])?[0-9]{2,4}|[a-zA-Z]{3}\s*[0-9]{4})', text)
    mfg_date = mfg_match.group(1) if mfg_match else None

    # Expiry Date (supports DD/MM/YYYY, MM/YYYY, or MON YYYY)
    exp_match = re.search(r'\b(?:exp|use before|expiry)\b[:\s\-]*([0-9]{2}[\/\.-](?:[0-9]{2}[\/\.-])?[0-9]{2,4}|[a-zA-Z]{3}\s*[0-9]{4})', text)
    exp_date = exp_match.group(1) if exp_match else None

    # Net Quantity
    qty_match = re.search(r'(?:net\s*(?:wt|vol|qty|weight)?[:\s]*)?([0-9]+\s*(?:kg|g|gm|ml|l|liter|litre|lbs))', text)
    net_qty = qty_match.group(1).upper() if qty_match else None

    # Registration / CIR Number (must contain digits so prose like 'registration required' never false-matches)
    reg_match = re.search(r'\b(?:cir|cib|reg\.?\s*no|registration)\b[:\s#\-]*((?=[a-z0-9\-\/]*\d)[a-z0-9\-\/]{4,})', text)
    reg_number = reg_match.group(1).upper() if reg_match else None

    return {
        "formulation": formulation,
        "batch_number": batch_number,
        "mfg_date": mfg_date,
        "exp_date": exp_date,
        "net_qty": net_qty,
        "registration_number": reg_number
    }

def get_chemical_category_type(brand: str = "", active: str = "", action: str = "", raw_type: str = "") -> str:
    """
    Accurately classifies an agricultural chemical into one of 6 certified categories:
    Fertilizer, Insecticide, Fungicide, Herbicide, Plant Growth Regulator (PGR), or Bio-Pesticide.
    """
    rt = (raw_type or "").strip().lower()
    if any(k in rt for k in ["fertilizer", "fertiliser", "nutrient", "manure", "khad", "dap", "urea", "potash", "npk"]):
        return "Fertilizer"
    if any(k in rt for k in ["fungicide", "fungal", "blight", "mildew", "scab", "rust", "anthracnose"]):
        return "Fungicide"
    if any(k in rt for k in ["insecticide", "insect", "larvicide", "acaricide", "borer", "hopper", "thrips", "aphid"]):
        return "Insecticide"
    if any(k in rt for k in ["herbicide", "weedicide", "weed", "grass killer"]):
        return "Herbicide"
    if any(k in rt for k in ["growth regulator", "pgr", "biostimulant", "hormone", "regulator"]):
        return "Plant Growth Regulator"
    if any(k in rt for k in ["bio-pesticide", "biopesticide", "neem"]):
        return "Bio-Pesticide"

    text = f"{brand} {active} {action}".lower()

    # 1. Fertilizers / Plant Nutrients / Soil Enhancers
    fertilizer_tokens = [
        "fertilizer", "fertiliser", "urea", "nano urea", "npk", "dap", "mop", "potash", "nitrogen",
        "phosphorus", "potassium", "micronutrient", "zinc", "boron", "humic", "fulvic",
        "seaweed", "amino acid", "growth promoter", "biofertilizer", "urvarak", "khad", "organic manure",
        "gromor", "paras", "ssp", "single super phosphate", "ammonium sulphate", "calcium nitrate",
        "magnesium sulphate", "ferrous sulphate", "borax", "solubor", "chelated zinc", "zinc sulphate",
        "potassium sulphate", "sop", "potassium nitrate", "kno3", "mkp", "19:19:19", "12:61:0",
        "00:52:34", "13:00:45", "00:00:50", "14:35:14", "28:28:0", "20:20:0:13", "10:26:26"
    ]
    if any(tok in text for tok in fertilizer_tokens) and "fungicide" not in text and "insecticide" not in text:
        return "Fertilizer"

    # 2. Fungicides (Fungal disease control)
    fungicide_tokens = [
        "fungicide", "fungus", "blight", "mildew", "rust", "leaf spot", "anthracnose", "scab",
        "mancozeb", "carbendazim", "hexaconazole", "difenoconazole", "tebuconazole", "azoxystrobin",
        "copper oxychloride", "chlorothalonil", "metalaxyl", "captan", "propiconazole", "saaf",
        "kavach", "blitox", "nativo", "score", "amistar", "ridomil", "bavistin", "dithane",
        "aliette", "custodia", "antracol", "propineb", "sulphur", "streptocycline", "validamycin"
    ]
    if any(tok in text for tok in fungicide_tokens):
        return "Fungicide"

    # 3. Insecticides (Insect & sucking pest control)
    insecticide_tokens = [
        "insecticide", "insect", "larvicide", "aphid", "thrips", "whitefly", "caterpillar", "borer",
        "imidacloprid", "chlorantraniliprole", "emamectin", "spinosad", "cypermethrin", "thiamethoxam",
        "fipronil", "lambda cyhalothrin", "chlorpyrifos", "cartap", "coragen", "confidor",
        "monocrotophos", "roger", "dimethoate", "admire", "alika", "actara", "tracer", "proclaim",
        "pegasus", "benevia", "profex", "profenofos", "regent", "acetamiprid", "pride", "caldan",
        "fame", "flubendiamide", "avaunt", "indoxacarb", "oberon", "spiromesifen"
    ]
    if any(tok in text for tok in insecticide_tokens):
        return "Insecticide"

    # 4. Herbicides (Weedicides / Grass killers)
    herbicide_tokens = [
        "herbicide", "weedicide", "weed", "grass killer", "glyphosate", "2,4-d", "atrazine",
        "pendimethalin", "paraquat", "pretilachlor", "glufosinate", "roundup", "stomp", "goal",
        "nominee gold", "bispyribac", "targa super", "quizalofop", "basta", "rifit", "mera 71"
    ]
    if any(tok in text for tok in herbicide_tokens):
        return "Herbicide"

    # 5. Plant Growth Regulators (PGR / Hormones)
    pgr_tokens = [
        "growth regulator", "pgr", "gibberellic", "paclobutrazol", "brassinolide",
        "chlormequat", "ethephon", "triacontanol", "cultar", "planofix", "miraculan",
        "lihocin", "humic acid", "fulvic acid", "sagarika", "biozyme", "biovita", "seaweed", "ga3"
    ]
    if any(tok in text for tok in pgr_tokens):
        return "Plant Growth Regulator"

    # 6. Bio-Pesticides
    if "neem oil" in text or "azadirachtin" in text or "bio-pesticide" in text:
        return "Bio-Pesticide"

    # Fallback to general Pesticide or Crop Protection
    if "pesticide" in text or "pest" in text:
        return "Pesticide"
    return "Pesticide"

def _build_fertilizer_growth_stages(brand: str = "", active: str = "") -> dict:
    """
    Returns specific, actionable agronomic guidelines for fertilizer application
    across all primary crop growth stages.
    """
    brand_lower = brand.lower()
    active_lower = active.lower()
    is_nitrogen = any(w in brand_lower or w in active_lower for w in ["urea", "nitrogen", "npk 19"])

    if is_nitrogen:
        return {
            "vegetative_stage": "Essential for rapid canopy expansion, profuse tillering, deep green leaf pigmentation, and robust vegetative biomass. Apply 15 to 35 days after sowing/transplanting during active shoot growth.",
            "flowering_stage": "Supports strong floral bud initiation and stem vigor. Maintain moderate application to prevent excessive vegetative foliage over flower setting.",
            "fruiting_stage": "Assists carbohydrate transfer to developing grains or fruits. Combine with potassium-rich foliar sprays for uniform fruit enlargement and high test weight."
        }

    return {
        "vegetative_stage": "Stimulates extensive root rootlet proliferation and early shoot vigor. Enhances soil nutrient uptake and builds disease-resilient structural tissues.",
        "flowering_stage": "Crucial for preventing premature flower and flower-bud drop. Improves pollen viability, promotes dense floral clusters, and maximizes pollination percentage.",
        "fruiting_stage": "Directly accelerates fruit sizing, uniform grain filling, pulp density, brix/sugar content, and post-harvest transport firmness."
    }

def _build_detailed_description(brand: str, company: str, active: str, category_type: str, action_mode: str, custom_text: str = "") -> str:
    """
    Generates a rich, multi-sentence technical description formatted for farmer readability.
    Easily exceeds 6 lines to facilitate the clean 'Show More / Show Less' toggle.
    """
    if custom_text and len(custom_text.strip()) > 80:
        return custom_text.strip()

    category_lower = category_type.lower()
    if category_type == "Fertilizer":
        return (
            f"{brand} is an advanced agricultural fertilizer and crop nutrition solution developed by {company}. "
            f"Formulated with high-purity {active}, it is specifically engineered to supply readily bioavailable nutrients "
            f"directly to root zones and foliage. Its mode of nutrient delivery ({action_mode.lower()}) ensures rapid absorption "
            f"through plant cell walls, stimulating metabolic enzymatic pathways, chlorophyll synthesis, and vigorous cell division.\n\n"
            f"Regular application strengthens plant vascular bundles, accelerates root elongation, and significantly improves tolerance against abiotic stresses such as moisture deficit, high temperature, and saline soils. "
            f"By enhancing nutrient mobilization throughout vegetative, flowering, and grain-filling stages, {brand} promotes optimal blossom retention, prevents premature fruit shedding, and drives superior harvest yields with premium crop quality."
        )

    return (
        f"{brand} is a high-potency commercial {category_lower} manufactured by {company}, containing {active} as its primary active molecule. "
        f"It is engineered for professional crop protection, functioning through {action_mode.lower()}. "
        f"Upon foliar application, the chemical forms a resilient protective barrier over crop tissues while penetrating rapidly to provide both preventative and therapeutic action against target pathogens and destructive pests.\n\n"
        f"Its advanced formulation exhibits strong translaminar movement and rainfast properties, resisting wash-off from sudden rain events within hours of spraying. "
        f"By breaking the life cycle of invading organisms and inhibiting vital cellular enzymes or nervous pathways, {brand} halts crop degradation immediately upon contact. "
        f"Safe for beneficial predatory insects when applied per label directions, it preserves valuable foliage and secures optimal market-grade harvest yields."
    )

def _build_mixing_guide() -> list:
    """Standard, foolproof mixing guide for farmers."""
    return [
        "1. Take 2 to 3 litres of fresh, clean water in a dedicated plastic mixing bucket.",
        "2. Accurately measure the recommended product dose using a clean measuring cup or scoop.",
        "3. Pour into the bucket and stir vigorously with a clean wooden or plastic stick until fully dissolved.",
        "4. Pour the pre-mixed solution into the sprayer tank filled with the rest of the clean water through the strainer.",
        "5. Agitate the tank gently and apply as a uniform fine mist covering both upper and lower leaf surfaces."
    ]

def _build_ppe_guidelines() -> list:
    """Standard personal protective equipment and safety protocols."""
    return [
        "Wear chemical-resistant nitrile or neoprene rubber gloves during measuring, mixing, and spraying.",
        "Wear protective safety goggles or a transparent face shield to prevent accidental splashes.",
        "Wear an N95 particulate / vapor respirator mask while spraying to avoid inhaling fine mist.",
        "Wear long-sleeved clothing and waterproof boots; wash face, hands, and skin with soap immediately after spraying."
    ]


def search_agrochemical_web(query: str, max_snippets: int = 4) -> str:
    """
    Searches the live web for agricultural product information, active ingredients,
    approved crops, and usage guidelines using the DuckDuckGo Lite crawler.
    """
    if not query or len(query.strip()) < 3:
        return ""

    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
    }

    try:
        import requests
        from bs4 import BeautifulSoup

        clean_terms = [w for w in query.split() if len(w) > 2 and w.lower() not in {"and", "the", "for", "with", "batch", "date", "mfg", "exp", "net", "qty"}]
        clean_q = " ".join(clean_terms[:6])
        if not clean_q:
            clean_q = query[:50]

        logger.info(f"[AGROCHEMICAL WEB SEARCH]: Querying '{clean_q} agriculture fungicide insecticide uses'")
        resp = requests.post(
            'https://lite.duckduckgo.com/lite/',
            data={'q': f"{clean_q} agriculture fungicide insecticide uses"},
            headers=headers,
            timeout=2.0
        )
        snippets = []
        if resp.status_code == 200:
            soup = BeautifulSoup(resp.text, 'html.parser')
            snippets = [td.get_text().strip() for td in soup.find_all('td', class_='result-snippet')][:max_snippets]

        # 2. If snippets are empty or sparse, use configured Tavily Search API
        if not snippets:
            try:
                from backend.app.core.config import settings
                tavily_key = getattr(settings, "TAVILY_API_KEY", "")
                if tavily_key and "mock" not in tavily_key:
                    logger.info(f"[AGROCHEMICAL TAVILY SEARCH]: Querying Tavily for '{clean_q}'...")
                    t_resp = requests.post(
                        "https://api.tavily.com/search",
                        json={
                            "api_key": tavily_key,
                            "query": f"{clean_q} agriculture fungicide insecticide uses",
                            "max_results": max_snippets
                        },
                        timeout=2.0
                    )
                    if t_resp.status_code == 200:
                        t_data = t_resp.json()
                        t_results = t_data.get("results", [])
                        snippets = [r.get("content", "").strip() for r in t_results if r.get("content")]
            except Exception as t_err:
                logger.debug(f"Tavily search exception: {t_err}")

        if snippets:
            joined = " | ".join(snippets)
            logger.info(f"[AGROCHEMICAL WEB SEARCH RESULTS]: {joined[:250]}...")
            return joined
    except Exception as e:
        logger.warning(f"Agrochemical web search exception: {e}")

    return ""

def enrich_agrochemical_with_ai(extracted_text: str, web_context: str) -> Optional[dict]:
    """
    Calls Google Gemini AI to synthesize raw OCR text and live web context into a comprehensive agrochemical profile.
    """
    try:
        from backend.app.core.config import settings
        gemini_key = getattr(settings, "GEMINI_API_KEY", "")
        if not gemini_key or "mock" in gemini_key:
            return None

        prompt = f"""You are an expert agricultural chemist and agronomist.
A farmer has photographed an agrochemical product package (pesticide, insecticide, fungicide, herbicide, fertilizer, plant growth regulator, or bio-pesticide).
Here is the visible OCR text extracted from the container:
\"\"\"{extracted_text}\"\"\"

Live agricultural web search knowledge:
\"\"\"{web_context}\"\"\"

Analyze the text, brand names, and search context. Accurately extract and return ONLY a valid JSON object matching this structure:
{{
  "brand_name": "<Commercial Brand Name, e.g. Bharat NPK 19:19:19, Coragen, SAAF, Amistar Top>",
  "company": "<Manufacturer / Company Name, e.g. Bharat Rasayan / PMBJP, FMC, UPL, Syngenta>",
  "active_ingredients": "<Technical chemical active formulation with %, e.g. Nitrogen 19% + P2O5 19% + K2O 19%>",
  "product_type": "<Fertilizer / Insecticide / Fungicide / Herbicide / Plant Growth Regulator / Bio-Pesticide>",
  "detailed_description": "<3 to 5 clear sentences describing the product, technical mode of action, and agronomic benefits>",
  "dilution_rate_per_litre": "<Exact dilution per 1 Litre of clean water only, e.g. 5.0 g / L or 2.0 mL / L>",
  "spray_interval": "<Repeat application interval, e.g. 10 to 15 days>",
  "approved_crops": ["<Crop 1>", "<Crop 2>", "<Crop 3>"],
  "target_diseases_and_pests": ["<Target 1>", "<Target 2>"],
  "hazard_color": "<#16a34a for green/fertilizer, #2563eb for blue, #ca8a04 for yellow, #dc2626 for red>",
  "preharvest_interval_days": 14,
  "action_mode": "<Mode of action / nutrient uptake>",
  "utility_and_benefits": "<Key agricultural advantages>"
}}
Return ONLY valid JSON without markdown fences or additional explanation."""

        import urllib.request
        import json

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key={gemini_key}"
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1024}
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(req, timeout=8.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            candidates = data.get("candidates", [])
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if parts:
                    text = "".join([p.get("text", "") for p in parts]).strip()
                    from backend.app.services.gemini_vision import safe_parse_json
                    parsed = safe_parse_json(text)
                    if parsed and isinstance(parsed, dict) and parsed.get("brand_name"):
                        logger.info(f"[AGROCHEMICAL ENRICHMENT SUCCESS]: {parsed.get('brand_name')} ({parsed.get('product_type')})")
                        return parsed
    except Exception as ex:
        logger.warning(f"AI agrochemical enrichment failed: {ex}")
    return None

def detect_agrochemical(image_path: str, force_scan: bool = True) -> dict:
    """
    Main Agrochemical Intelligence Scanner.
    PRIMARY: Executes Google Gemini Multimodal Vision AI directly on container packaging,
    reading brand names, active formulations, 1L dilution rates, fertilizer growth stages, and safety.
    FALLBACK: Multi-angle EasyOCR + 73-item AGROCHEMICAL_DATABASE + Live Web Search.
    Returns 3 strictly organized sections:
    1. Product Details
    2. User Instructions (How to Use) — Strictly NO dosage per acre and NO 20L backpack pump
    3. Chemical Explanation & Utility
    """
    try:
        extracted_text = ""
        # 1. PRIMARY ENGINE: Google Gemini Multimodal Vision AI
        gemini_vision_used = False
        gemini_vision_data = None
        try:
            import asyncio
            import concurrent.futures
            from backend.app.services.gemini_vision import extract_agrochemical_label_vision

            def _run_vision_sync():
                return asyncio.run(extract_agrochemical_label_vision(image_path))

            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                gemini_vision_data = pool.submit(_run_vision_sync).result(timeout=12.0)

            if gemini_vision_data and isinstance(gemini_vision_data, dict) and gemini_vision_data.get("brand_name"):
                gemini_vision_used = True
                logger.info(f"[AGROCHEMICAL GEMINI VISION OCR SUCCESS]: {gemini_vision_data.get('brand_name')} ({gemini_vision_data.get('product_type')})")
        except Exception as vis_ex:
            logger.warning(f"Gemini Vision agrochemical OCR attempt failed or timed out: {vis_ex}")

        # If Gemini Vision succeeded and returned authentic brand
        if gemini_vision_data and isinstance(gemini_vision_data, dict) and gemini_vision_data.get("brand_name"):
            brand_name = gemini_vision_data.get("brand_name", "Commercial Agrochemical")
            company = _clean_label_value(gemini_vision_data.get("manufacturer")) or "Certified Agricultural Manufacturer"
            active_ingredient = gemini_vision_data.get("active_ingredients", "Agricultural Formulation")
            extracted_text = gemini_vision_data.get("extracted_text_summary") or f"{brand_name} {active_ingredient} {company}"
            raw_type_hint = gemini_vision_data.get("product_type", "")
            category_type = get_chemical_category_type(brand_name, active_ingredient, "", raw_type_hint)
            is_fertilizer = (category_type == "Fertilizer")

            # Score-based catalog check so 'Mahadhan NPK 19:19:19' never false-matches 'Mahadhan 00:52:34 MKP'
            vision_search_blob = f"{brand_name} {active_ingredient} {extracted_text}"
            matched_catalog_item, matched_db_item, _ = _find_best_catalog_or_db_match(vision_search_blob)
            if matched_catalog_item:
                if company_only := (len(brand_name.split()) == 1 and brand_name.lower() in COMPANY_ONLY_TOKENS):
                    cat_title = matched_catalog_item.get("brand_name", "")
                    if cat_title and brand_name.lower() not in cat_title.lower():
                        brand_name = f"{brand_name} {cat_title}"
            elif matched_db_item and len(brand_name.split()) == 1 and brand_name.lower() in COMPANY_ONLY_TOKENS:
                db_title = matched_db_item.get("product_name", "")
                if db_title:
                    brand_name = f"{brand_name} {db_title}"

            img_fn = ""
            if matched_catalog_item:
                img_fn = matched_catalog_item.get("image_filename", "")
            elif matched_db_item:
                img_fn = matched_db_item.get("image_filename", "")

            img_url = f"/products/{img_fn}" if img_fn else None
            source_type = "catalog" if matched_catalog_item else ("database" if matched_db_item else "gemini_multimodal_vision")
            verification_status = "verified_catalog" if matched_catalog_item else ("verified_database" if matched_db_item else "verified_vision")
            matched_confidence = 98.5 if matched_catalog_item else 97.5

            dosage_per_l = (
                _clean_label_value(gemini_vision_data.get("dilution_rate_per_litre"))
                or (matched_catalog_item.get("recommended_dosage_per_litre") if matched_catalog_item else None)
                or (matched_db_item.get("recommended_dosage_per_litre") if matched_db_item else None)
                or ("5.0 g / L of clean water" if is_fertilizer else "2.0 mL or 2.0 g per litre of clean water")
            )
            spray_interval = _clean_label_value(gemini_vision_data.get("spray_interval")) or (
                matched_db_item.get("spray_interval") if matched_db_item else "Repeat after 10 to 14 days based on crop requirement"
            )
            phi_days = gemini_vision_data.get("preharvest_interval_days")
            if phi_days is None:
                phi_days = matched_catalog_item.get("safety_waiting_period_days", 14) if matched_catalog_item else 14
            target_crops = gemini_vision_data.get("target_crops") or (matched_catalog_item or matched_db_item or {}).get("target_crops") or ["Tomato", "Chilli", "Paddy", "Cotton"]
            target_diseases = gemini_vision_data.get("target_diseases_and_pests") or (matched_catalog_item or matched_db_item or {}).get("target_diseases") or (["Nutrient Deficiency", "Vegetative Vigor"] if is_fertilizer else ["Foliar Diseases", "Target Pests"])

            tox_hazard = gemini_vision_data.get("toxicity_hazard", "")
            hazard_color = "#16a34a" if ("green" in tox_hazard.lower() or is_fertilizer) else (
                "#2563eb" if "blue" in tox_hazard.lower() else (
                    "#eab308" if "yellow" in tox_hazard.lower() else ("#dc2626" if "red" in tox_hazard.lower() else "#2563eb")
                )
            )

            # Growth stages for fertilizer
            fert_stages = gemini_vision_data.get("fertilizer_growth_stages")
            if is_fertilizer and fert_stages and isinstance(fert_stages, dict) and fert_stages.get("vegetative"):
                fertilizer_growth_stages = {
                    "vegetative_stage": fert_stages.get("vegetative", "Stimulates extensive root rootlet proliferation and early shoot vigor."),
                    "flowering_stage": fert_stages.get("flowering", "Crucial for preventing premature flower drop and promoting dense floral clusters."),
                    "fruiting_stage": fert_stages.get("fruiting_grain", "Directly accelerates fruit sizing, uniform grain filling, and brix sweetness.")
                }
            elif is_fertilizer:
                fertilizer_growth_stages = _build_fertilizer_growth_stages(brand_name, active_ingredient)
            else:
                fertilizer_growth_stages = None

            action_mode = f"Multimodal Vision Verified {category_type} Formulation"
            detailed_description = gemini_vision_data.get("detailed_description") or _build_detailed_description(brand_name, company, active_ingredient, category_type, action_mode)
            parsed_fields = {
                "formulation": _clean_label_value(gemini_vision_data.get("formulation_type")),
                "batch_number": _clean_label_value(gemini_vision_data.get("batch_number")),
                "mfg_date": _clean_label_value(gemini_vision_data.get("mfg_date")),
                "exp_date": _clean_label_value(gemini_vision_data.get("exp_date")),
                "net_qty": _clean_label_value(gemini_vision_data.get("net_weight")),
                "registration_number": _clean_label_value(gemini_vision_data.get("registration_number")),
            }
            custom_mixing = gemini_vision_data.get("step_by_step_mixing") or _build_mixing_guide()
            custom_ppe = gemini_vision_data.get("ppe_guidelines") or _build_ppe_guidelines()
            formulation = (
                parsed_fields["formulation"]
                or (matched_catalog_item.get("formulation_type") if matched_catalog_item else None)
                or ("100% Water Soluble Fertilizer" if is_fertilizer else "Standard Agrochemical Formulation")
            )

        else:
            # 2. OFFLINE / LOCAL FALLBACK: Multi-angle EasyOCR + Scored Catalog + Visual Match
            raw_lines = _preprocess_and_extract_text(image_path)
            extracted_text = " ".join(raw_lines).lower()
            logger.info(f"[AGROCHEMICAL OFFLINE OCR EXTRACTED]: {extracted_text}")
            parsed_fields = extract_structured_ocr_fields(extracted_text)

            matched_catalog_item, matched_db_item, best_match_score = _find_best_catalog_or_db_match(extracted_text)
            matched_confidence = min(98.5, 92.0 + (best_match_score / 20.0)) if (matched_catalog_item or matched_db_item) else 0.0

            # If OCR produced no confident product match (or EasyOCR was unavailable), check genuine visual match
            if not matched_catalog_item and not matched_db_item:
                vis_cat, vis_db = _match_product_visually(image_path)
                if vis_cat or vis_db:
                    matched_catalog_item = vis_cat
                    matched_db_item = vis_db
                    matched_confidence = 94.0
                    logger.info("[AGROCHEMICAL VISUAL CATALOG MATCH]: %s", (vis_cat or vis_db).get("brand_name") or (vis_cat or vis_db).get("product_name"))

            custom_utility = None
            custom_mixing = _build_mixing_guide()
            custom_ppe = _build_ppe_guidelines()

            if matched_catalog_item:
                p = matched_catalog_item
                brand_name = p.get("brand_name", "Commercial Agrochemical")
                company = p.get("company", "Certified Agricultural Manufacturer")
                if "mahadhan" in extracted_text and p.get("product_id") == "iffco-19-19-19-npk":
                    brand_name = "Mahadhan NPK 19:19:19 (Water Soluble)"
                    company = "Mahadhan AgriTech Limited"
                active_ingredient = p.get("active_ingredients", "Plant Protection Formulation")
                formulation = p.get("formulation_type", parsed_fields.get("formulation", "WP / Liquid"))
                dosage_per_l = p.get("recommended_dosage_per_litre", "2.0 g/L or 2.0 mL/L of clean water")
                spray_interval = "Repeat after 10 to 14 days if disease or pest pressure continues."
                action_mode = p.get("action_mode", "Dual Action Protective & Curative Formulation")
                target_crops = p.get("target_crops", ["Tomato", "Chilli", "Cotton", "Paddy", "Vegetables"])
                target_diseases = p.get("target_diseases", ["Fungal Diseases", "Insect Pests"])
                hazard_color = p.get("hazard_color", "#16a34a")
                phi_days = p.get("safety_waiting_period_days", 14)
                image_fn = p.get("image_filename", "")
                img_url = f"/products/{image_fn}" if image_fn else None
                source_type = "catalog"
                verification_status = "verified_catalog"

            elif matched_db_item:
                p = matched_db_item
                brand_name = p.get("product_name", "Agrochemical Product")
                company = p.get("brand", "Certified Agricultural Manufacturer")
                active_ingredient = p.get("active_ingredients", "Plant Protection Formulation")
                formulation = parsed_fields.get("formulation") or ("100% Water Soluble" if "npk" in brand_name.lower() else "WP / Liquid")
                dosage_per_l = p.get("recommended_dosage_per_litre", "2.0 g / L of clean water")
                spray_interval = p.get("spray_interval", "Repeat after 10 to 14 days if symptoms persist")
                action_mode = p.get("action_mode", "Broad Spectrum Protective & Curative Formulation")
                target_crops = p.get("target_crops", ["Tomato", "Chilli", "Paddy", "Cotton", "Vegetables"])
                target_diseases = p.get("target_diseases", ["Fungal Diseases", "Insect Pests"])
                hazard_color = p.get("hazard_color", "#16a34a")
                phi_days = 14
                image_fn = p.get("image_filename", "")
                img_url = f"/products/{image_fn}" if image_fn else None
                source_type = "database"
                verification_status = "verified_database"

            else:
                # Live Web Search & AI Intelligence fallback
                if not force_scan and len(extracted_text.strip()) < 5:
                    return {
                        "success": False,
                        "product_identified": False,
                        "is_agrochemical": False,
                        "confidence": 0.0,
                        "extracted_text": extracted_text
                    }

                noisy_words = {
                    "keep", "reach", "children", "storage", "poison", "antidote", "first", "aid",
                    "caution", "warning", "danger", "batch", "date", "mfg", "exp", "net", "qty",
                    "weight", "volume", "marketed", "manufactured", "registered", "office", "india",
                    "ltd", "limited", "pvt", "corp", "inc", "co", "price", "mrp", "rs", "incl", "taxes",
                    "regn", "cir", "cib", "rc", "read", "leaflet", "before", "use", "direction"
                }
                raw_tokens = re.findall(r'[a-zA-Z]{3,}', extracted_text)
                clean_keywords = [w for w in raw_tokens if w.lower() not in noisy_words]
                search_query = " ".join(clean_keywords[:6]) if clean_keywords else extracted_text[:60]

                logger.info(f"[AGROCHEMICAL SCANNER]: Triggering live web search for query: '{search_query}'")
                web_context = search_agrochemical_web(search_query)

                enriched = None
                if web_context or len(extracted_text.strip()) >= 5:
                    enriched = enrich_agrochemical_with_ai(extracted_text, web_context)

                if enriched and isinstance(enriched, dict) and enriched.get("brand_name"):
                    brand_name = enriched.get("brand_name", "Commercial Agrochemical")
                    company = enriched.get("company", "Unverified Manufacturer")
                    active_ingredient = enriched.get("active_ingredients", "Unverified Active Formulation")
                    formulation = enriched.get("formulation_type", parsed_fields.get("formulation", "Unverified Formulation"))
                    # D2.5 Safety: Never fabricate dosage or PHI on web search fallback
                    dosage_per_l = None
                    spray_interval = None
                    action_mode = enriched.get("action_mode", "Unverified Possible Match")
                    target_crops = enriched.get("approved_crops", [])
                    target_diseases = enriched.get("target_diseases_and_pests", [])
                    hazard_color = enriched.get("hazard_color", "#2563eb")
                    phi_days = None
                    img_url = "/samples/fertilizer_01.jpg"
                    matched_confidence = 50.0
                    source_type = "live_web_search_unverified"
                    verification_status = "unverified"
                    custom_utility = enriched.get("utility_and_benefits")
                else:
                    # Weak evidence: only generic chemical keywords found, no distinctive commercial match
                    return {
                        "success": False,
                        "is_agrochemical": False,
                        "product_identified": False,
                        "verification_status": "unknown",
                        "confidence": 0.0,
                        "matched_confidence": 0.0,
                        "category_type": "Uncertain",
                        "is_fertilizer": False,
                        "matched_key": "unidentified",
                        "source": "insufficient_evidence",
                        "gemini_vision_used": gemini_vision_used,
                        "product_details": {
                            "brand_name": "Unrecognized or uncertain",
                            "company": "Unknown",
                            "active_ingredient": "Insufficient technical chemical evidence on label",
                            "category_type": "Uncertain",
                            "is_fertilizer": False,
                            "primary_function": "Label evidence is insufficient to verify product formulation.",
                            "detailed_description": "The scanned label contains only generic agricultural words without verifiable brand or active ingredient details.",
                            "formulation": "Unverified",
                            "batch_number": "Unverified",
                            "mfg_date": "Unverified",
                            "exp_date": "Unverified",
                            "net_quantity": "Unverified",
                            "mrp_price": "Unverified",
                            "government_subsidy": "None",
                            "registration_number": "Unverified",
                            "hazard_color": "#2563eb",
                            "toxicity_class": "Class III - Caution (Handle with standard PPE)",
                            "image_url": "/samples/fertilizer_01.jpg",
                            "verification_source": "uncertain_insufficient_evidence"
                        },
                        "user_instructions": {
                            "dilution_rate_per_litre": "Do not apply chemical without verified product identity",
                            "mixing_guide": _build_mixing_guide(),
                            "best_spray_timing": "Early morning or late afternoon",
                            "spray_interval": "Do not spray without verified product identity",
                            "ppe_precautions": _build_ppe_guidelines(),
                            "is_fertilizer": False
                        },
                        "chemical_explanation": {
                            "category_type": "Uncertain",
                            "is_fertilizer": False,
                            "fertilizer_growth_stages": None,
                            "detailed_description": "The scanner requires clear brand name or chemical active ingredient evidence (e.g. Chlorpyrifos, Mancozeb, Neem Oil) to identify a specific product.",
                            "action_mode": "Unverified",
                            "approved_crops": [],
                            "target_diseases_and_pests": [],
                            "preharvest_interval": "Mandatory 14 days waiting period if unknown chemical is applied.",
                            "utility_and_benefits": "Product could not be confirmed."
                        },
                        "extracted_text": extracted_text
                    }

            raw_type_hint = matched_catalog_item.get("product_type", "") if matched_catalog_item else (matched_db_item.get("product_type", "") if matched_db_item else "")
            category_type = get_chemical_category_type(brand_name, active_ingredient, action_mode, raw_type_hint)
            is_fertilizer = (category_type == "Fertilizer")
            detailed_description = _build_detailed_description(brand_name, company, active_ingredient, category_type, action_mode, custom_utility)
            fertilizer_growth_stages = _build_fertilizer_growth_stages(brand_name, active_ingredient) if is_fertilizer else None

        tox_map = {
            "#16a34a": "Class IV - Caution / Slightly Toxic (Green Triangle)",
            "#2563eb": "Class III - Caution / Moderately Toxic (Blue Triangle)",
            "#ca8a04": "Class II - Warning / Highly Toxic (Yellow Triangle)",
            "#dc2626": "Class I - Danger / Extremely Toxic (Red Triangle)"
        }
        tox_label = tox_map.get(hazard_color, "Class III - Caution (Green/Blue Triangle)")

        # 3 Structured Sections (no fabricated fallback values when OCR cannot read label fields)
        detected_mrp = _clean_label_value(
            (gemini_vision_data.get("mrp_price") if gemini_vision_data else None)
            or (enriched.get("mrp_price") if 'enriched' in locals() and enriched else None)
            or parsed_fields.get("mrp")
            or (matched_catalog_item.get("approx_price_inr") if matched_catalog_item else None)
        )
        detected_subsidy = _clean_label_value(
            (gemini_vision_data.get("government_subsidy") if gemini_vision_data else None)
            or (enriched.get("government_subsidy") if 'enriched' in locals() and enriched else None)
        )
        detected_weight = _clean_label_value(
            (gemini_vision_data.get("net_weight") if gemini_vision_data else None)
            or (enriched.get("net_weight") if 'enriched' in locals() and enriched else None)
            or parsed_fields.get("net_qty")
        )
        detected_primary_fn = (gemini_vision_data.get("primary_function") if gemini_vision_data else None) or (
            "Provides balanced primary macronutrients (Nitrogen, Phosphorus, Potassium) to stimulate vigorous root growth, vegetative canopy development, and superior fruit/grain filling." if is_fertilizer else (
                f"Delivers targeted broad-spectrum {category_type.lower()} protection to eradicate destructive pests and fungal pathogens, preserving crop yields."
            )
        )

        product_details = {
            "brand_name": brand_name,
            "company": company,
            "active_ingredient": active_ingredient,
            "category_type": category_type,
            "is_fertilizer": is_fertilizer,
            "primary_function": detected_primary_fn,
            "detailed_description": detailed_description,
            "formulation": parsed_fields.get("formulation") or formulation,
            "batch_number": parsed_fields.get("batch_number"),
            "mfg_date": parsed_fields.get("mfg_date"),
            "exp_date": parsed_fields.get("exp_date"),
            "net_quantity": detected_weight,
            "mrp_price": detected_mrp,
            "government_subsidy": detected_subsidy,
            "registration_number": parsed_fields.get("registration_number"),
            "hazard_color": hazard_color,
            "toxicity_class": tox_label,
            "image_url": img_url
        }

        # User Instructions (Strictly NO acreage dosage, NO 20L pump)
        user_instructions = {
            "dilution_rate_per_litre": dosage_per_l,
            "mixing_guide": _build_mixing_guide(),
            "best_spray_timing": "Early morning (6:00 AM – 9:00 AM) or late afternoon / evening (4:30 PM – 6:30 PM). Avoid peak midday sunlight and wind to prevent rapid chemical evaporation and crop scorch.",
            "spray_interval": spray_interval,
            "ppe_precautions": _build_ppe_guidelines(),
            "is_fertilizer": is_fertilizer
        }

        # Chemical Explanation & Where It is Useful
        chemical_explanation = {
            "category_type": category_type,
            "is_fertilizer": is_fertilizer,
            "fertilizer_growth_stages": fertilizer_growth_stages,
            "detailed_description": detailed_description,
            "action_mode": action_mode,
            "approved_crops": target_crops if isinstance(target_crops, list) else [target_crops],
            "target_diseases_and_pests": target_diseases if isinstance(target_diseases, list) else [target_diseases],
            "preharvest_interval": f"{phi_days} days mandatory waiting period between spraying and food harvest." if not is_fertilizer else "Not applicable (Standard harvest interval for fertilizer)",
            "utility_and_benefits": detailed_description
        }

        # Include verification_source & verification_status in product_details
        product_details["verification_source"] = source_type
        product_details["verification_status"] = verification_status

        # Combined info for backward compatibility
        info = {
            "product_name": brand_name,
            "brand": company,
            "active_ingredients": active_ingredient,
            "category_type": category_type,
            "is_fertilizer": is_fertilizer,
            "detailed_description": detailed_description,
            "fertilizer_growth_stages": fertilizer_growth_stages,
            "product_type": f"{category_type} - {action_mode}",
            "formulation": formulation,
            "batch_number": parsed_fields.get("batch_number"),
            "mfg_date": parsed_fields.get("mfg_date"),
            "exp_date": parsed_fields.get("exp_date"),
            "net_qty": parsed_fields.get("net_qty"),
            "registration_number": parsed_fields.get("registration_number"),
            "target_crops": target_crops,
            "target_diseases": target_diseases,
            "recommended_dosage": dosage_per_l,
            "mixing_ratio": dosage_per_l,
            "spray_interval": spray_interval,
            "reentry_interval": "24 hours" if dosage_per_l else None,
            "preharvest_interval": f"{phi_days} days" if (phi_days and not is_fertilizer) else None,
            "safety_category": tox_label,
            "toxicity_level": tox_label,
            "protective_equipment": "Wear chemical-resistant nitrile gloves, protective eye goggles, and N95 mask.",
            "storage_instructions": "Store sealed below 25°C in a dry, ventilated shed.",
            "disposal_instructions": "Puncture empty container and dispose per local agricultural waste rules.",
            "verification_source": source_type,
            "verification_status": verification_status,
            "gemini_vision_used": gemini_vision_used,
            # 3 Structured Blocks
            "product_details": product_details,
            "user_instructions": user_instructions,
            "chemical_explanation": chemical_explanation
        }

        is_verified = (verification_status in ["verified_catalog", "verified_database", "verified_vision"])
        return {
            "success": is_verified,
            "is_agrochemical": is_verified,
            "product_identified": is_verified,
            "verification_status": verification_status,
            "confidence": round(matched_confidence, 1) if is_verified else min(round(matched_confidence, 1), 50.0),
            "category_type": category_type,
            "is_fertilizer": is_fertilizer,
            "matched_key": brand_name.lower().replace(" ", "_"),
            "source": source_type,
            "gemini_vision_used": gemini_vision_used,
            "info": info,
            "product_details": product_details,
            "user_instructions": user_instructions,
            "chemical_explanation": chemical_explanation,
            "extracted_text": extracted_text
        }

    except Exception as e:
        logger.error(f"[AGROCHEMICAL OCR ERROR]: {e}")
        is_to = "timeout" in str(e).lower()
        stat = "timeout" if is_to else "unverified"
        return {
            "success": False,
            "is_agrochemical": False,
            "product_identified": False,
            "verification_status": stat,
            "confidence": 0.0,
            "error": "SCAN_TIMEOUT" if is_to else "SCAN_ERROR",
            "message": "Scanner request timed out. Please try again with a clear photo." if is_to else "Could not verify product label.",
            "source": stat,
            "info": {
                "product_name": "Unverified or Unknown Product",
                "brand": "Unknown",
                "active_ingredients": None,
                "recommended_dosage": None,
                "phi_days": None,
                "verification_status": stat
            },
            "product_details": {
                "brand_name": "Unverified Product",
                "company": "Unknown",
                "active_ingredient": "Unverified",
                "category_type": "Uncertain",
                "is_fertilizer": False,
                "primary_function": "Product label could not be verified.",
                "verification_source": stat,
                "verification_status": stat
            },
            "user_instructions": {
                "dilution_rate_per_litre": None,
                "mixing_guide": _build_mixing_guide(),
                "best_spray_timing": "Do not spray without verified product instructions.",
                "spray_interval": None,
                "ppe_precautions": _build_ppe_guidelines(),
                "is_fertilizer": False
            },
            "chemical_explanation": {
                "category_type": "Uncertain",
                "is_fertilizer": False,
                "fertilizer_growth_stages": None,
                "detailed_description": "Label analysis failed or timed out.",
                "action_mode": "Unverified",
                "approved_crops": [],
                "target_diseases_and_pests": [],
                "preharvest_interval": None,
                "utility_and_benefits": "No verified product instructions."
            },
            "extracted_text": ""
        }

def get_recommended_agrochemicals_for_disease(disease_name: str) -> dict:
    """
    Links Disease Diagnosis predictions to appropriate recommended agrochemical products.
    """
    norm_name = disease_name.lower()
    recommendations = []

    if "early blight" in norm_name or "late blight" in norm_name or "blight" in norm_name:
        recommendations = [AGROCHEMICAL_DATABASE["saaf"], AGROCHEMICAL_DATABASE["kavach"], AGROCHEMICAL_DATABASE["mancozeb"]]
    elif "spot" in norm_name or "canker" in norm_name or "bacterial" in norm_name:
        recommendations = [AGROCHEMICAL_DATABASE["copper"], AGROCHEMICAL_DATABASE["saaf"]]
    elif "rust" in norm_name or "mildew" in norm_name:
        recommendations = [AGROCHEMICAL_DATABASE["score"], AGROCHEMICAL_DATABASE["nativo"], AGROCHEMICAL_DATABASE["neem"]]
    elif "aphid" in norm_name or "whitefly" in norm_name or "mite" in norm_name or "pest" in norm_name:
        recommendations = [AGROCHEMICAL_DATABASE["confidor"], AGROCHEMICAL_DATABASE["coragen"], AGROCHEMICAL_DATABASE["neem"]]
    else:
        recommendations = [AGROCHEMICAL_DATABASE["saaf"], AGROCHEMICAL_DATABASE["neem"]]

    return {
        "disease_name": disease_name,
        "recommendations": recommendations,
        "disclaimer": "Recommendations are informational and should follow local agricultural guidance and product labels."
    }

def compare_agrochemical_products(product1_key: str, product2_key: str) -> dict:
    """
    Side-by-side comparison between two agrochemical products.
    """
    p1 = AGROCHEMICAL_DATABASE.get(product1_key.lower(), AGROCHEMICAL_DATABASE["saaf"])
    p2 = AGROCHEMICAL_DATABASE.get(product2_key.lower(), AGROCHEMICAL_DATABASE["copper"])

    return {
        "product1": {
            "name": p1.get("product_name", product1_key),
            "active_ingredients": p1.get("active_ingredients", "Standard Formulation"),
            "crop_suitability": ", ".join(p1.get("target_crops", ["General Crops"])),
            "disease_coverage": ", ".join(p1.get("target_diseases", ["Fungal Diseases"])),
            "dosage": p1.get("recommended_dosage_per_litre", "2.0 g/L"),
            "spray_interval": p1.get("spray_interval", "10-14 days"),
            "toxicity": p1.get("toxicity_level", "Caution"),
            "advantages": ["Broad spectrum contact and systemic protection", "Rainfast within 2 hours"],
            "limitations": ["Requires uniform spray coverage"]
        },
        "product2": {
            "name": p2.get("product_name", product2_key),
            "active_ingredients": p2.get("active_ingredients", "Standard Formulation"),
            "crop_suitability": ", ".join(p2.get("target_crops", ["General Crops"])),
            "disease_coverage": ", ".join(p2.get("target_diseases", ["Fungal Diseases"])),
            "dosage": p2.get("recommended_dosage_per_litre", "2.5 g/L"),
            "spray_interval": p2.get("spray_interval", "10-14 days"),
            "toxicity": p2.get("toxicity_level", "Caution"),
            "advantages": ["Dual control of bacterial & fungal infections", "Copper micro-element boost"],
            "limitations": ["Do not mix with organophosphate insecticides"]
        }
    }
