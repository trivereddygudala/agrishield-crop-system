"""
Dedicated Botanical Plant & Weed Identification Router (plant_id.py)
Provides species identification, Flora knowledge engine triage, regional weed eradication,
and multilingual botanical translations across Indian languages (Telugu, Tamil, Hindi, Kannada, etc.).
"""
import os
import sys
import logging
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status

logger = logging.getLogger("plant_id")

from backend.app.routers.auth import get_current_user
from backend.app.models.schemas import PredictRequest, TranslatePlantRequest

# In-memory translation helper
from backend.app.routers.predict import translate_plant_data

router = APIRouter(tags=["Botanical Plant & Weed Identification"])


@router.post("/identify-plant")
@router.post("/identify")
async def identify_plant_endpoint(
    req: PredictRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Dedicated Plant & Weed Identification endpoint.
    Performs image validation, local & online plant species identification across
    crops, fruits, vegetables, flowers, trees, weeds, and medicinal plants.
    """
    import asyncio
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
        from backend.app.services.plant_identifier import plant_identifier_service
        result = await plant_identifier_service.identify_plant(
            image_path=full_image_path,
            plant_type=req.plant_type or "crop",
            tree_filter=req.tree_filter,
            crop_filter=req.crop_filter,
            organ=getattr(req, "organ", "leaf") or "leaf"
        )

        # If a secondary organ angle (flower/bark/fruit) was supplied, evaluate it and pick stronger confidence
        secondary_path_raw = getattr(req, "secondary_image_path", None)
        if secondary_path_raw:
            full_sec_path = await asyncio.to_thread(resolve_image_path, secondary_path_raw)
            if full_sec_path:
                sec_res = await plant_identifier_service.identify_plant(
                    image_path=full_sec_path,
                    plant_type=req.plant_type or "crop",
                    tree_filter=req.tree_filter,
                    crop_filter=req.crop_filter,
                    organ="flower" if (getattr(req, "organ", "leaf") or "leaf") == "leaf" else "leaf",
                )
                if sec_res.get("success") and float(sec_res.get("confidence", 0) or 0) > float(result.get("confidence", 0) or 0):
                    sec_res["multi_angle_fused"] = True
                    result = sec_res

        if not result.get("success", False):
            # Honest low-confidence guidance instead of silently fabricating a false 'rice' fallback
            return {
                "success": True,
                "identified": False,
                "needs_second_angle": True,
                "source": "insufficient_evidence",
                "model": "AgriShield Flora Vision",
                "confidence": 0.0,
                "plant_type": req.plant_type or "crop",
                "organ": getattr(req, "organ", "leaf") or "leaf",
                "plant": None,
                "top_candidates": result.get("top_candidates", []),
                "message": result.get(
                    "error",
                    "Species could not be verified confidently from this angle. Please add a close-up of a flower, fruit, or stem/bark.",
                ),
            }

        conf_val = float(result.get("confidence", 0) or 0)
        plant_info = result.get("plant") or {}
        if isinstance(plant_info, dict):
            desc_blob = f"{plant_info.get('commonName', '')} {plant_info.get('scientificName', '')} {plant_info.get('description', '')} {plant_info.get('weedEradicationAdvice', '')}".lower()
            is_toxic_livestock = any(k in desc_blob for k in ("parthenium", "lantana", "datura", "toxic", "poison", "allergy", "dermatitis"))
            result["identified"] = True
            result["needs_second_angle"] = conf_val < 70.0
            result["toxicity_alert"] = is_toxic_livestock

        # Automatic Multilingual Translation for Plant Identification
        target_lang = (req.language or "en").lower().split("-")[0].strip()
        if target_lang != "en" and result.get("plant"):
            try:
                result["plant"] = await translate_plant_data(result["plant"], target_lang)
            except Exception as trans_err:
                logger.warning(f"Plant translation warning: {trans_err}")

        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Plant identification error: {str(e)}"
        )


@router.post("/translate-plant")
async def translate_plant_endpoint(
    req: TranslatePlantRequest
):
    """
    On-demand translation endpoint for active plant identification results.
    Enables instantaneous UI language switching for farmers on active scan results.
    """
    try:
        target_lang = (req.language or "en").lower().split("-")[0].strip()
        if target_lang == "en":
            if "translations" in req.plant and "en" in req.plant["translations"]:
                return {"success": True, "plant": req.plant["translations"]["en"]}
            return {"success": True, "plant": req.plant}

        try:
            translated = await translate_plant_data(req.plant, target_lang)
            return {"success": True, "plant": translated}
        except Exception as trans_e:
            logger.warning(f"On-demand translation warning: {trans_e}")
            return {"success": True, "plant": req.plant}
    except Exception as e:
        logger.warning(f"Plant translation fallback: {e}")
        return {"success": True, "plant": req.plant}
