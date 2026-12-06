"""
Dedicated Agrochemical Product Scanner & Comparison Router (agrochemical.py)
Provides OCR packaging analysis, chemical formula classification (Pesticide, Fungicide,
Insecticide, Fertilizer), multi-product comparisons, and vernacular language translation.
"""
import os
import re
import sys
import logging
import asyncio
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status

logger = logging.getLogger("agrochemical")

from backend.app.db.mongodb import get_database
from backend.app.routers.auth import get_current_user
from backend.app.models.schemas import PredictRequest, TranslateAgrochemicalRequest, AgrochemicalCompareRequest

# Translation helper
from backend.app.routers.predict import translate_agrochemical_data

router = APIRouter(tags=["Agrochemical Product Scanner & Safety"])


def _is_expiry_past(exp_text: Optional[str]) -> bool:
    """Return True only when a parsed expiry month/year or date is clearly past today."""
    if not exp_text or not isinstance(exp_text, str):
        return False
    clean = exp_text.strip()
    now = datetime.now(timezone.utc)
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%m/%Y", "%m-%Y", "%b %Y", "%B %Y"):
        try:
            dt = datetime.strptime(clean, fmt).replace(tzinfo=timezone.utc)
            if fmt in ("%m/%Y", "%m-%Y", "%b %Y", "%B %Y"):
                # Expired after the end of that month
                return (dt.year, dt.month) < (now.year, now.month)
            return dt.date() < now.date()
        except ValueError:
            continue
    return False


def _evaluate_disease_compatibility(info: dict, product_details: dict, ctx: Optional[dict]) -> Optional[dict]:
    """Compare bottle category/actives against farmer's latest scanned crop disease."""
    if not ctx or not isinstance(ctx, dict):
        return None
    disease = (ctx.get("disease_name") or "").strip()
    crop = (ctx.get("crop_name") or "").strip()
    if not disease:
        return None

    cat = (product_details.get("category_type") or info.get("category_type") or "").lower()
    active = (product_details.get("active_ingredient") or info.get("active_ingredients") or "").lower()
    targets = " ".join(info.get("target_diseases") or []).lower()
    crops_str = " ".join(info.get("target_crops") or []).lower()
    chem_advice = (ctx.get("chemical_treatment") or "").lower()
    d_low = disease.lower()

    if "healthy" in d_low:
        return {
            "compatible": False,
            "verdict": "caution",
            "title": "Healthy Crop — Chemical Spray Not Needed",
            "reason": f"Your latest scan showed {crop or 'your crop'} is healthy. Avoid unnecessary spraying.",
        }
    if "herbicide" in cat or "weedicide" in cat:
        return {
            "compatible": False,
            "verdict": "danger_mismatch",
            "title": "STOP — Herbicide Detected",
            "reason": f"This product kills weeds and can severely burn {crop or 'your crop'}. It will not cure {disease}.",
        }

    is_viral = any(w in d_low for w in ("virus", "curl", "mosaic"))
    if is_viral and "fungicide" in cat:
        return {
            "compatible": False,
            "verdict": "mismatch",
            "title": "Not Effective Against Viral Disease",
            "reason": f"{disease} is viral; fungicides cannot cure viruses (vector control is required).",
        }

    disease_words = [w for w in re.split(r"[\s,/()-]+", d_low) if len(w) >= 4 and w not in ("leaf", "crop", "disease")]
    active_tokens = [w for w in re.split(r"[\s,/()%+-]+", active) if len(w) >= 5 and w not in ("liquid", "powder")]
    direct_match = any(w in targets for w in disease_words) or any(tok in chem_advice for tok in active_tokens)

    if direct_match:
        return {
            "compatible": True,
            "verdict": "match",
            "title": f"Matches {crop} {disease} Treatment",
            "reason": f"Active ingredient ({product_details.get('active_ingredient') or active}) targets symptoms like {disease}.",
        }

    if "fungicide" in cat and any(w in d_low for w in ("blight", "rust", "mildew", "spot", "rot", "anthracnose", "blast")):
        return {
            "compatible": True,
            "verdict": "category_match",
            "title": f"Fungicide Suitable for Fungal Check ({disease})",
            "reason": f"Check approved crop list{f' ({crop})' if crop and crop.lower() in crops_str else ''} and follow label dose carefully.",
        }

    if "insecticide" in cat and any(w in d_low for w in ("mite", "thrips", "aphid", "borer", "whitefly", "hopper")):
        return {
            "compatible": True,
            "verdict": "category_match",
            "title": f"Insecticide Matches Pest Pressure ({disease})",
            "reason": "Verify dosage per litre before foliar spraying.",
        }

    if "fertilizer" in cat:
        return {
            "compatible": False,
            "verdict": "mismatch",
            "title": "Fertilizer Does Not Treat Active Infection",
            "reason": f"This fertilizer nourishes growth but will not cure {disease}. Treat the infection first.",
        }

    return {
        "compatible": False,
        "verdict": "mismatch",
        "title": f"Category Mismatch for {disease}",
        "reason": f"{product_details.get('category_type') or 'This product'} may not control {disease}. Confirm with local agronomist.",
    }


@router.post("/agrochemical-scan")
@router.post("/scan-agrochemical")
@router.post("/scan")
async def agrochemical_scan_endpoint(
    req: PredictRequest,
    current_user: dict = Depends(get_current_user),
    db = Depends(get_database)
):
    """
    Intelligent Agrochemical Product Scanner Endpoint.
    Extracts OCR text, matches botanical/chemical database, saves scan history to MongoDB,
    and returns structured product intelligence.
    """
    from backend.app.services.image_resolver import resolve_image_path
    full_image_path = await asyncio.to_thread(resolve_image_path, req.image_path)
    if not full_image_path and getattr(req, "image_data_url", None):
        full_image_path = await asyncio.to_thread(resolve_image_path, req.image_data_url)

    if not full_image_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Specified image file does not exist on server."
        )

    if full_image_path.startswith("http://") or full_image_path.startswith("https://"):
        from backend.app.services.storage_service import StorageService
        cached_img = await asyncio.to_thread(StorageService.ensure_local_cache_for_inference, full_image_path)
        if cached_img:
            full_image_path = cached_img

    try:
        from backend.app.services.agrochemical_detector import detect_agrochemical
        agro_res = await asyncio.to_thread(detect_agrochemical, full_image_path, True)
        back_label_merged = False

        # Optional Shot 2: Back-label composition/dosage/batch/expiry image merge
        back_img_raw = getattr(req, "back_image_path", None)
        if back_img_raw:
            full_back_path = await asyncio.to_thread(resolve_image_path, back_img_raw)
            if full_back_path:
                back_res = await asyncio.to_thread(detect_agrochemical, full_back_path, True)
                back_label_merged = True
                if not agro_res.get("product_identified") and back_res.get("product_identified"):
                    agro_res = back_res
                else:
                    front_pd = agro_res.setdefault("product_details", {})
                    back_pd = back_res.get("product_details", {}) or {}
                    for k in ("batch_number", "mfg_date", "exp_date", "registration_number", "mrp_price", "net_quantity", "formulation"):
                        if not front_pd.get(k) and back_pd.get(k):
                            front_pd[k] = back_pd[k]
                    front_info = agro_res.setdefault("info", {})
                    back_info = back_res.get("info", {}) or {}
                    for k in ("batch_number", "mfg_date", "exp_date", "registration_number", "net_qty", "recommended_dosage"):
                        if not front_info.get(k) and back_info.get(k):
                            front_info[k] = back_info[k]
                    if back_res.get("extracted_text"):
                        agro_res["extracted_text"] = f"{agro_res.get('extracted_text', '')}\n[BACK LABEL]\n{back_res.get('extracted_text', '')}".strip()

        info = agro_res.get("info", {})
        extracted_text = agro_res.get("extracted_text", "")

        now = datetime.now(timezone.utc)

        is_identified = bool(
            agro_res.get("product_identified", False)
            and agro_res.get("is_agrochemical", False)
            and agro_res.get("success", False)
        )

        # Handle unverified / non-chemical / unreadable scan safely (B33-1)
        if not is_identified:
            scan_record = {
                "user_id": str(current_user["id"]),
                "image_path": req.image_path,
                "crop_name": "Agrochemical Product",
                "disease_name": "Unidentified Product",
                "confidence": 0.0,
                "prediction_date": now.strftime("%Y-%m-%d"),
                "prediction_time": now.strftime("%H:%M:%S"),
                "prediction_status": "unsupported",
                "created_at": now,
                "brand": "Unverified",
                "product_type": "Uncertain",
                "active_ingredients": "None",
                "language": req.language or "en",
                "extracted_text": extracted_text,
                "symptoms": "Product label could not be reliably verified.",
                "organic_treatment": "None",
                "chemical_treatment": "None"
            }
            try:
                if db is not None:
                    await db.predictions.insert_one(scan_record)
            except Exception as db_err:
                logger.warning(f"Failed to record agrochemical scan history: {db_err}")

            return {
                "success": False,
                "product_identified": False,
                "is_agrochemical": False,
                "confidence": 0.0,
                "product_name": None,
                "brand": None,
                "category": "Uncertain",
                "product_type": None,
                "active_ingredients": None,
                "formulation": None,
                "target_crops": [],
                "target_diseases": [],
                "target_pests": [],
                "recommended_dosage": None,
                "mixing_ratio": None,
                "spray_interval": None,
                "toxicity_class": "N/A",
                "hazard_level": "Unknown",
                "antidote": None,
                "protective_equipment": [],
                "storage": "Store in a secure, ventilated area away from children.",
                "disposal": "Dispose according to local regulations.",
                "compatibleProducts": [],
                "incompatibleProducts": [],
                "extracted_text": extracted_text,
                "gemini_vision_used": agro_res.get("gemini_vision_used", False),
                "source": agro_res.get("source", "insufficient_evidence"),
                "product_details": agro_res.get("product_details", {}),
                "user_instructions": agro_res.get("user_instructions", {}),
                "chemical_explanation": agro_res.get("chemical_explanation", {}),
                "message": "Product label could not be verified. Do not apply chemical treatments without verified product identification."
            }

        # Save scan to MongoDB predictions history for verified products
        scan_record = {
            "user_id": str(current_user["id"]),
            "image_path": req.image_path,
            "crop_name": "Agrochemical Product",
            "disease_name": info.get("product_name", "Scanned Agrochemical"),
            "confidence": float(agro_res.get("confidence", 95.0) / 100.0 if agro_res.get("confidence", 95.0) > 1.0 else agro_res.get("confidence", 0.95)),
            "prediction_date": now.strftime("%Y-%m-%d"),
            "prediction_time": now.strftime("%H:%M:%S"),
            "prediction_status": "agrochemical",
            "created_at": now,
            "brand": info.get("brand", "AgriShield Certified"),
            "product_type": info.get("product_type", "Agrochemical"),
            "active_ingredients": info.get("active_ingredients", "N/A"),
            "language": req.language or "en",
            "extracted_text": extracted_text,
            "symptoms": f"Category: {info.get('product_type', 'Agrochemical')}\nBrand: {info.get('brand', 'Standard')}",
            "organic_treatment": f"Usage Protocol:\n{info.get('recommended_dosage', 'Apply as directed.')}",
            "chemical_treatment": f"Active Formulation: {info.get('active_ingredients', 'N/A')}"
        }
        try:
            if db is not None:
                await db.predictions.insert_one(scan_record)
        except Exception as db_err:
            logger.warning(f"Failed to record agrochemical scan history: {db_err}")

        # Assemble full analytical response
        target_crops = info.get("target_crops", [])
        if isinstance(target_crops, str):
            target_crops = [c.strip() for c in target_crops.split(",") if c.strip()]

        target_diseases = info.get("target_diseases", [])
        if isinstance(target_diseases, str):
            target_diseases = [d.strip() for d in target_diseases.split(",") if d.strip()]

        target_pests = info.get("target_pests", [])
        if isinstance(target_pests, str):
            target_pests = [p.strip() for p in target_pests.split(",") if p.strip()]

        scan_result = {
            "success": True,
            "product_identified": True,
            "is_agrochemical": True,
            "product_name": info.get("product_name", "Identified Agricultural Formulation"),
            "brand": info.get("brand", "AgriShield Verified"),
            "category": info.get("category", "Pesticide"),
            "product_type": info.get("product_type", "Broad Spectrum Formulation"),
            "active_ingredients": info.get("active_ingredients", "Formulation Matrix"),
            "formulation": info.get("formulation", "EC/SC/WP Liquid Concentrate"),
            "target_crops": target_crops,
            "target_diseases": target_diseases,
            "target_pests": target_pests,
            "recommended_dosage": info.get("recommended_dosage"),
            "mixing_ratio": info.get("mixing_ratio"),
            "spray_interval": info.get("spray_interval"),
            "toxicity_class": info.get("toxicity_class", "Green Label (Slightly Toxic)"),
            "hazard_level": info.get("hazard_level", "Caution"),
            "antidote": info.get("antidote", "Treat symptomatically. Contact medical professional immediately."),
            "protective_equipment": info.get("protective_equipment", [
                "Wear nitrile gloves during preparation.",
                "Wear N95 respiratory mask while spraying.",
                "Wash exposed skin thoroughly with soap."
            ]),
            "storage": info.get("storage_instructions", "Store below 25°C in a dry place."),
            "disposal": info.get("disposal_instructions", "Dispose according to local regulations."),
            "compatibleProducts": info.get("compatible_products", []),
            "incompatibleProducts": info.get("incompatible_products", []),
            "back_label_merged": back_label_merged,
            "is_expired": _is_expiry_past(agro_res.get("product_details", {}).get("exp_date") or info.get("exp_date")),
            "cibrc_verified": bool(re.match(r"^(CIR|CIB|FCO)", str(agro_res.get("product_details", {}).get("registration_number") or info.get("registration_number") or "").strip(), re.I)),
            "disease_compatibility": _evaluate_disease_compatibility(
                info,
                agro_res.get("product_details", {}),
                getattr(req, "active_disease_context", None),
            ),
            "extracted_text": extracted_text,
            "gemini_vision_used": agro_res.get("gemini_vision_used", False),
            "source": agro_res.get("source", "gemini_vision_ocr"),
            # 3 Structured Agrochemical Intelligence Sections
            "product_details": agro_res.get("product_details", info.get("product_details", {})),
            "user_instructions": agro_res.get("user_instructions", info.get("user_instructions", {})),
            "chemical_explanation": agro_res.get("chemical_explanation", info.get("chemical_explanation", {})),
            # Structured AI Assistant Breakdown
            "product_overview": f"{info.get('product_name')} by {info.get('brand')}. {info.get('product_type')}.",
            "suitable_crops": target_crops,
            "suitable_diseases": target_diseases,
            "suitable_pests": target_pests,
            "recommended_dosage": info.get("recommended_dosage"),
            "mixing_instructions": f"Dissolve {info.get('mixing_ratio')} in clean water. Stir thoroughly before spraying.",
            "application_timing": info.get("spray_interval"),
            "safety_instructions": info.get("protective_equipment"),
            "farmer_tips": [
                "Always spray during early morning or late evening hours to protect beneficial pollinators.",
                "Ensure uniform foliar coverage on both upper and lower leaf surfaces.",
                "Do not mix with incompatible chemicals to prevent precipitation or crop injury."
            ]
        }

        # Automatic Multilingual Translation for Agrochemical Scan
        target_lang = (req.language or "en").lower().split("-")[0].strip()
        if target_lang != "en":
            scan_result = await translate_agrochemical_data(scan_result, target_lang)

        return scan_result
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Agrochemical scan error: {str(e)}"
        )


@router.post("/translate-agrochemical")
async def translate_agrochemical_endpoint(
    req: TranslateAgrochemicalRequest
):
    """
    On-demand translation endpoint for active agrochemical scan results.
    Enables instantaneous UI language switching for farmers on scanned agricultural products.
    """
    try:
        target_lang = (req.language or "en").lower().split("-")[0].strip()
        if target_lang == "en":
            if "translations" in req.agrochemical and "en" in req.agrochemical["translations"]:
                return {"success": True, "agrochemical": req.agrochemical["translations"]["en"]}
            return {"success": True, "agrochemical": req.agrochemical}

        translated = await translate_agrochemical_data(req.agrochemical, target_lang)
        return {"success": True, "agrochemical": translated}
    except Exception as e:
        logger.warning(f"Agrochemical translation fallback notice: {e}")
        return {"success": True, "agrochemical": req.agrochemical}


@router.post("/agrochemical-compare")
async def compare_agrochemical_endpoint(
    req: AgrochemicalCompareRequest,
    current_user: dict = Depends(get_current_user)
):
    """Side-by-side comparison endpoint for two agrochemical products."""
    from backend.app.services.agrochemical_detector import compare_agrochemical_products
    return compare_agrochemical_products(req.product1, req.product2)


@router.get("/agrochemical-recommendations/{disease_name}")
async def agrochemical_recommendations_endpoint(
    disease_name: str,
    current_user: dict = Depends(get_current_user)
):
    """Returns agrochemical product recommendations linked to a diagnosed crop disease."""
    from backend.app.services.agrochemical_detector import get_recommended_agrochemicals_for_disease
    return get_recommended_agrochemicals_for_disease(disease_name)
