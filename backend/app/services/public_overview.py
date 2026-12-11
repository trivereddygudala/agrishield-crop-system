import json
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from backend.app.db.mongodb import db_instance

logger = logging.getLogger(__name__)

IST_TZ = timezone(timedelta(hours=5, minutes=30))
SNAPSHOT_DOC_ID = "daily_farmer_overview_snapshot"

_overview_cache: Dict[str, Any] = {
    "date_ist": "",
    "payload": None,
}


def _load_total_classes() -> int:
    """Reads the authoritative class count from model/classes.json."""
    try:
        base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        classes_path = os.path.join(base_dir, "model", "classes.json")
        if os.path.exists(classes_path):
            with open(classes_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list):
                return len(data)
    except Exception as exc:
        logger.debug("Unable to read model/classes.json count: %s", exc)
    return 1252


def _to_ist_date_str(created_at: Any, prediction_date: Any) -> str:
    """Extracts YYYY-MM-DD in IST from a MongoDB datetime or ISO string."""
    if isinstance(created_at, datetime):
        dt = created_at.replace(tzinfo=timezone.utc) if created_at.tzinfo is None else created_at.astimezone(timezone.utc)
        return dt.astimezone(IST_TZ).strftime("%Y-%m-%d")
    if isinstance(created_at, str) and len(created_at) >= 10:
        try:
            parsed = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            return parsed.astimezone(IST_TZ).strftime("%Y-%m-%d")
        except Exception:
            return created_at[:10]
    if isinstance(prediction_date, str) and len(prediction_date) >= 10:
        return prediction_date[:10]
    return ""


def _to_iso_utc(dt_val: Any) -> str:
    if isinstance(dt_val, datetime):
        dt = dt_val.replace(tzinfo=timezone.utc) if dt_val.tzinfo is None else dt_val.astimezone(timezone.utc)
        return dt.isoformat().replace("+00:00", "Z")
    return str(dt_val) if dt_val else ""


def _normalize_confidence_pct(raw_conf: Any) -> Optional[float]:
    if raw_conf is None:
        return None
    try:
        val = float(raw_conf)
    except (TypeError, ValueError):
        return None
    if val <= 0.0:
        return None
    pct = val * 100.0 if val <= 1.0 else val
    return round(min(100.0, max(0.0, pct)), 1)


def _next_midnight_ist_iso(now_ist: datetime) -> str:
    next_day = (now_ist + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return next_day.isoformat()


async def get_public_farmer_overview(force_refresh: bool = False) -> Dict[str, Any]:
    """
    Returns anonymized daily snapshot strictly scoped to scans performed by
    registered farmer accounts (`role == 'farmer'`).

    Updates once per day at 12:00 AM IST (midnight) and serves cached snapshot
    from memory / `db.platform_settings` during the day for instant landing page loads.
    """
    now_ist = datetime.now(IST_TZ)
    today_ist = now_ist.strftime("%Y-%m-%d")

    # 1. Instant in-memory hit for the current IST day (until 12:00 AM IST)
    if (
        not force_refresh
        and _overview_cache["payload"] is not None
        and _overview_cache["date_ist"] == today_ist
    ):
        return _overview_cache["payload"]

    total_classes = _load_total_classes()
    db = db_instance.db

    if db is None:
        return {
            "status": "degraded",
            "data_source": "unavailable",
            "date_ist": today_ist,
            "updated_at": now_ist.isoformat(),
            "refresh_schedule": "Daily at 12:00 AM IST",
            "next_refresh_ist": _next_midnight_ist_iso(now_ist),
            "model_info": {"total_classes": total_classes},
            "farmer_scans": {
                "total": 0,
                "today": 0,
                "healthy": 0,
                "diseased": 0,
                "agrochemical": 0,
                "unsupported": 0,
                "healthy_ratio_pct": 0.0,
                "avg_confidence_pct": 0.0,
                "registered_farmers": 0,
                "latest_scan": None,
            },
            "telemetry": {
                "devices_registered": 0,
                "devices_online": 0,
                "sensor_online": False,
                "temperature": None,
                "humidity": None,
                "soil_moisture": None,
                "light_lux": None,
            },
        }

    # 2. Fast single-document snapshot hit in MongoDB if already computed today (since 12:00 AM IST)
    if not force_refresh:
        try:
            snap_doc = await db.platform_settings.find_one({"_id": SNAPSHOT_DOC_ID})
            if snap_doc and snap_doc.get("date_ist") == today_ist and isinstance(snap_doc.get("payload"), dict):
                payload = snap_doc["payload"]
                _overview_cache["date_ist"] = today_ist
                _overview_cache["payload"] = payload
                return payload
        except Exception as snap_err:
            logger.debug("Snapshot read fallback: %s", snap_err)

    # 3. Midnight rollover / forced daily recomputation strictly for farmer accounts
    farmer_docs = await db.users.find(
        {"role": {"$regex": r"^\s*farmer\s*$", "$options": "i"}},
        {"_id": 1}
    ).to_list(length=None)

    farmer_id_values: List[Any] = []
    for doc in farmer_docs:
        oid = doc.get("_id")
        if oid is not None:
            farmer_id_values.append(oid)
            farmer_id_values.append(str(oid))

    registered_farmers = len(farmer_docs)

    farmer_scans: List[Dict[str, Any]] = []
    if farmer_id_values:
        projection = {
            "_id": 0,
            "crop_name": 1,
            "disease_name": 1,
            "prediction_status": 1,
            "confidence": 1,
            "chemical_treatment": 1,
            "created_at": 1,
            "prediction_date": 1,
        }
        farmer_scans = await (
            db.predictions.find({"user_id": {"$in": farmer_id_values}}, projection)
            .sort("created_at", -1)
            .to_list(length=None)
        )

    today_count = 0
    healthy_count = 0
    diseased_count = 0
    agrochemical_count = 0
    unsupported_count = 0
    conf_values: List[float] = []
    latest_scan: Optional[Dict[str, Any]] = None

    for scan in farmer_scans:
        scan_date_ist = _to_ist_date_str(scan.get("created_at"), scan.get("prediction_date"))
        if scan_date_ist == today_ist:
            today_count += 1

        raw_status = str(scan.get("prediction_status") or "").strip().lower()
        disease_name = str(scan.get("disease_name") or "").strip()
        crop_name = str(scan.get("crop_name") or "").strip()

        if raw_status == "agrochemical":
            agrochemical_count += 1
        elif raw_status == "unsupported":
            unsupported_count += 1
        elif raw_status == "healthy" or "healthy" in disease_name.lower():
            healthy_count += 1
        else:
            diseased_count += 1

        conf_pct = _normalize_confidence_pct(scan.get("confidence"))
        if conf_pct is not None:
            conf_values.append(conf_pct)

        if latest_scan is None and raw_status != "unsupported" and crop_name:
            chem = str(scan.get("chemical_treatment") or "").strip()
            if chem.lower() in ("none", "n/a", "recommended dosage: undefined"):
                chem = ""
            latest_scan = {
                "crop_name": crop_name,
                "disease_name": disease_name or ("Healthy" if raw_status == "healthy" else "Detected"),
                "prediction_status": "healthy" if (raw_status == "healthy" or "healthy" in disease_name.lower()) else raw_status or "diseased",
                "confidence_pct": conf_pct,
                "chemical_treatment": chem or None,
                "created_at": _to_iso_utc(scan.get("created_at")) or scan_date_ist,
                "date_ist": scan_date_ist,
            }

    crop_diag_total = healthy_count + diseased_count
    healthy_ratio_pct = round((healthy_count / crop_diag_total) * 100.0, 1) if crop_diag_total > 0 else 0.0
    avg_confidence_pct = round(sum(conf_values) / len(conf_values), 1) if conf_values else 0.0

    devices_docs = await db.devices.find(
        {},
        {"status": 1, "latest_telemetry": 1}
    ).to_list(length=50)
    devices_registered = len(devices_docs)
    online_devices = [d for d in devices_docs if str(d.get("status") or "").lower() == "online"]
    devices_online = len(online_devices)

    telemetry_payload: Dict[str, Any] = {
        "devices_registered": devices_registered,
        "devices_online": devices_online,
        "sensor_online": False,
        "temperature": None,
        "humidity": None,
        "soil_moisture": None,
        "light_lux": None,
    }
    for dev in online_devices:
        telem = dev.get("latest_telemetry") or {}
        if isinstance(telem, dict) and any(
            telem.get(k) is not None for k in ("temperature", "humidity", "soil_moisture", "soil_percentage", "light_intensity")
        ):
            telemetry_payload.update({
                "sensor_online": True,
                "temperature": telem.get("temperature"),
                "humidity": telem.get("humidity"),
                "soil_moisture": telem.get("soil_moisture") if telem.get("soil_moisture") is not None else telem.get("soil_percentage"),
                "light_lux": telem.get("light_intensity"),
            })
            break

    payload = {
        "status": "ok",
        "data_source": "mongodb_farmer_scans",
        "date_ist": today_ist,
        "updated_at": now_ist.isoformat(),
        "refresh_schedule": "Daily at 12:00 AM IST",
        "next_refresh_ist": _next_midnight_ist_iso(now_ist),
        "model_info": {
            "total_classes": total_classes,
        },
        "farmer_scans": {
            "total": len(farmer_scans),
            "today": today_count,
            "healthy": healthy_count,
            "diseased": diseased_count,
            "agrochemical": agrochemical_count,
            "unsupported": unsupported_count,
            "healthy_ratio_pct": healthy_ratio_pct,
            "avg_confidence_pct": avg_confidence_pct,
            "registered_farmers": registered_farmers,
            "latest_scan": latest_scan,
        },
        "telemetry": telemetry_payload,
    }

    _overview_cache["date_ist"] = today_ist
    _overview_cache["payload"] = payload

    try:
        await db.platform_settings.update_one(
            {"_id": SNAPSHOT_DOC_ID},
            {"$set": {"date_ist": today_ist, "updated_at": now_ist.isoformat(), "payload": payload}},
            upsert=True,
        )
    except Exception as save_err:
        logger.debug("Snapshot persist warning: %s", save_err)

    return payload
