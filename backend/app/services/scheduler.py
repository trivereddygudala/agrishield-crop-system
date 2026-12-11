import logging
import asyncio
import os
import calendar
from datetime import datetime, timedelta, timezone
import httpx
from backend.app.models.notification import NotificationCreate
from backend.app.services.notification_service import NotificationService

logger = logging.getLogger(__name__)

scheduler_task = None
keepalive_task = None

async def scheduler_loop(db):
    """Async scheduler running background telemetry and alert tasks every minute."""
    logger.info("Notification scheduler background loop checking active schedules...")
    last_cache_cleanup = 0.0
    last_weather_check = 0.0
    last_overview_date_ist = ""
    while True:
        try:
            now = datetime.now(timezone.utc)
            now_ts = now.timestamp()

            # Daily 12:00 AM IST Farmer Overview Snapshot Refresh
            current_date_ist = now.astimezone(timezone(timedelta(hours=5, minutes=30))).strftime("%Y-%m-%d")
            if current_date_ist != last_overview_date_ist:
                try:
                    from backend.app.services.public_overview import get_public_farmer_overview
                    await get_public_farmer_overview(force_refresh=True)
                    last_overview_date_ist = current_date_ist
                except Exception as ov_err:
                    logger.warning(f"[SCHEDULER] Daily farmer overview refresh notice: {ov_err}")

            # B11-F04: Periodic local inference cache cleanup (runs every 6 hours on Main Gateway)
            if now_ts - last_cache_cleanup > 21600:
                last_cache_cleanup = now_ts
                try:
                    from backend.app.services.storage_service import cleanup_local_inference_cache
                    await asyncio.to_thread(cleanup_local_inference_cache, 86400)
                except Exception as cleanup_err:
                    logger.warning(f"[SCHEDULER] Inference cache cleanup notice: {cleanup_err}")

            # Automated Regional Weather & Rainfall Advisory Dispatch (Evaluates every 2 hours)
            if now_ts - last_weather_check > 7200:
                last_weather_check = now_ts
                try:
                    from backend.app.services.weather import WeatherIntelligenceService
                    w_svc = WeatherIntelligenceService()
                    farms_cursor = db.farm_profiles.find({"is_active": {"$ne": False}}).limit(30)
                    active_farms = await farms_cursor.to_list(length=30)
                    for farm in active_farms:
                        f_user_id = str(farm.get("user_id") or "")
                        f_id = str(farm.get("_id") or "")
                        f_lat = farm.get("latitude")
                        f_lon = farm.get("longitude")
                        if f_user_id and f_lat and f_lon:
                            w_data = await w_svc.get_weather_for_farm(farm_id=f_id, lat=float(f_lat), lon=float(f_lon))
                            if w_data:
                                await NotificationService.trigger_weather_advisory(
                                    db=db,
                                    user_id=f_user_id,
                                    weather_data=w_data,
                                    farm_id=f_id
                                )
                except Exception as w_err:
                    logger.warning(f"[SCHEDULER] Periodic weather advisory notice: {w_err}")
            
            # Query all enabled schedules whose next_run matches or is before the current time
            cursor = db.scheduled_notifications.find({
                "enabled": True,
                "next_run": {"$lte": now}
            })
            schedules = await cursor.to_list(length=100)

            for schedule in schedules:
                schedule_id = schedule["_id"]
                user_id = str(schedule["user_id"])
                title = schedule["title"]
                message = schedule["message"]
                schedule_type = schedule["schedule_type"]
                category = schedule.get("category", "general")
                priority = schedule.get("priority", "Medium")

                logger.info(f"[SCHEDULER EXECUTE] Dispatching warning: '{title}' for user: {user_id}")

                # --- DYNAMIC DAILY SUMMARY INJECTION ---
                if category == "daily_summary":
                    try:
                        start_time = now - timedelta(days=1)
                        # Get user's devices
                        user_devices = await db.devices.find({"user_id": user_id}).to_list(length=10)
                        device_ids = [d["device_id"] for d in user_devices]
                        
                        if device_ids:
                            pipeline = [
                                {"$match": {"device_id": {"$in": device_ids}, "received_at": {"$gte": start_time}}},
                                {"$group": {
                                    "_id": None,
                                    "max_temp": {"$max": "$temperature"},
                                    "min_hum": {"$min": "$humidity"},
                                    "max_lux": {"$max": "$light_intensity"}
                                }}
                            ]
                            cursor = db.iot_telemetry.aggregate(pipeline)
                            results = await cursor.to_list(length=1)
                            
                            if results and results[0] and results[0].get("max_temp") is not None:
                                data = results[0]
                                max_t = data.get("max_temp", 0)
                                min_h = data.get("min_hum", 0)
                                max_l = data.get("max_lux", 0)
                                message = f"Here is your Daily Farm Summary! Max Temp hit {max_t:.1f}°C, Min Humidity dipped to {min_h:.1f}%. Peak Sunlight: {max_l} Lux."
                            else:
                                message = "Daily Farm Summary: No telemetry data was recorded by your devices today."
                        else:
                            message = "Daily Farm Summary: No IoT devices are currently registered to your farm."
                    except Exception as e:
                        logger.error(f"[SCHEDULER] Failed to compute daily summary: {e}")
                # ----------------------------------------

                # 1. Dispatch via NotificationService
                try:
                    await NotificationService.create_notification(
                        db,
                        NotificationCreate(
                            user_id=user_id,
                            title=title,
                            message=message,
                            category=category,
                            priority=priority
                        )
                    )
                except Exception as dispatch_err:
                    logger.error(f"[SCHEDULER ERROR] Failed to dispatch scheduled alert {schedule_id}: {dispatch_err}")

                # 2. Compute next execution time target
                last_run = now
                if schedule_type == "once":
                    # Mute/disable this task
                    await db.scheduled_notifications.update_one(
                        {"_id": schedule_id},
                        {"$set": {
                            "enabled": False,
                            "last_run": last_run
                        }}
                    )
                    logger.info(f"[SCHEDULER COMPLETED] Disable one-shot task: {schedule_id}")
                else:
                    # Increment next_run target
                    next_run = schedule["next_run"]
                    if schedule_type == "daily":
                        next_run = next_run + timedelta(days=1)
                    elif schedule_type == "weekly":
                        next_run = next_run + timedelta(weeks=1)
                    elif schedule_type == "monthly":
                        try:
                            next_month = next_run.month + 1
                            next_year = next_run.year
                            if next_month > 12:
                                next_month = 1
                                next_year += 1
                            # Clamp days (e.g., if day is 31st and next month only has 30, clamp to 30)
                            _, max_day = calendar.monthrange(next_year, next_month)
                            new_day = min(next_run.day, max_day)
                            next_run = next_run.replace(year=next_year, month=next_month, day=new_day)
                        except Exception:
                            next_run = next_run + timedelta(days=30)

                    # Safeguard: if next_run is somehow still in the past, advance relative to current datetime
                    if next_run <= now:
                        if schedule_type == "daily":
                            next_run = now + timedelta(days=1)
                        elif schedule_type == "weekly":
                            next_run = now + timedelta(weeks=1)
                        elif schedule_type == "monthly":
                            next_run = now + timedelta(days=30)

                    await db.scheduled_notifications.update_one(
                        {"_id": schedule_id},
                        {"$set": {
                            "next_run": next_run,
                            "last_run": last_run
                        }}
                    )
                    logger.info(f"[SCHEDULER UPDATE] Recurring task: {schedule_id} moved to: {next_run}")

        except Exception as loop_err:
            logger.error(f"[SCHEDULER CRITICAL] Error in background scheduler loop cycle: {loop_err}")

        # Sleep for exactly 60 seconds
        await asyncio.sleep(60)

async def render_keepalive_loop():
    """
    Pings all Render cluster nodes (Main Gateway, AI Worker 1, AI Worker 2, and any extras)
    every 6 minutes to generate inbound HTTP traffic and prevent any free-tier container
    from spinning down or sleeping.

    Render Free Tier spins down after ~15 minutes of inactivity.
    Pinging every 6 minutes (360s) gives a comfortable 9-minute safety margin.
    """
    await asyncio.sleep(5)  # Short initial delay — activate almost immediately on startup
    while True:
        # Discover all cluster targets to keep permanently awake
        target_urls = set()
        
        main_url = (os.getenv("RENDER_EXTERNAL_URL", "https://agrishield-crop-system.onrender.com") or "").strip().rstrip("/")
        if main_url:
            target_urls.add(main_url)
            
        w1_url = (os.getenv("AI_WORKER_1_URL", "https://agrishield-ai-worker-1.onrender.com") or "").strip().rstrip("/")
        if w1_url:
            target_urls.add(w1_url)
            
        w2_url = (os.getenv("AI_WORKER_2_URL", "https://agrishield-ai-worker-2.onrender.com") or "").strip().rstrip("/")
        if w2_url:
            target_urls.add(w2_url)
            
        w3_url = (os.getenv("AI_WORKER_3_URL", "https://agrishield-ai-worker-3.onrender.com") or "").strip().rstrip("/")
        if w3_url:
            target_urls.add(w3_url)
            
        extra_urls = os.getenv("EXTRA_KEEPALIVE_URLS", "")
        if extra_urls:
            for u in extra_urls.split(","):
                clean = u.strip().rstrip("/")
                if clean:
                    target_urls.add(clean)

        async with httpx.AsyncClient(timeout=15.0) as client:
            for base_url in target_urls:
                health_url = f"{base_url}/health"
                try:
                    resp = await client.get(health_url)
                    logger.info(f"[CLUSTER KEEPALIVE] Pinged node {health_url} -> HTTP {resp.status_code}")
                except Exception as e:
                    # Fallback to root path if /health is not defined on that node
                    try:
                        resp_root = await client.get(base_url)
                        logger.info(f"[CLUSTER KEEPALIVE] Pinged node root {base_url} -> HTTP {resp_root.status_code}")
                    except Exception as err2:
                        logger.debug(f"[CLUSTER KEEPALIVE] Node {base_url} ping notice: {err2}")

        # Render free-tier spins down after 15 minutes of inactivity.
        # Ping every 4 minutes (240s) — ensures Worker 1 and Worker 2 are actively kept hot.
        await asyncio.sleep(240)


# B9.6 IoT Device Offline Watchdog Constants
DEVICE_OFFLINE_THRESHOLD_SECONDS = 90  # 90s threshold (50% safety margin over default 60s ESP32 telemetry interval)
DEVICE_WATCHDOG_INTERVAL_SECONDS = 15  # Runs every 15s for prompt offline UX transitions
device_watchdog_task = None

async def device_watchdog_loop(db):
    """
    B9.6 (B9.6-F01): Authoritative IoT Device Offline Watchdog.
    Periodically checks registered IoT nodes marked 'online'.
    If now - last_seen > 90 seconds, atomically transitions MongoDB status to 'offline'
    and dispatches a single real-time WebSocket transition event to the device owner.
    """
    await asyncio.sleep(5)  # Initial startup grace period
    while True:
        try:
            if db is not None:
                now_utc = datetime.now(timezone.utc)
                now_naive = now_utc.replace(tzinfo=None)

                # Query devices currently marked 'online'
                cursor = db["devices"].find({"status": "online"})
                online_devices = await cursor.to_list(length=200)

                for dev in online_devices:
                    device_id = dev.get("device_id")
                    if not device_id:
                        continue

                    last_seen = dev.get("last_seen")
                    if not last_seen and "latest_telemetry" in dev and "received_at" in dev["latest_telemetry"]:
                        last_seen = dev["latest_telemetry"]["received_at"]

                    parsed_dt = None
                    if isinstance(last_seen, datetime):
                        parsed_dt = last_seen
                        if parsed_dt.tzinfo is not None:
                            parsed_dt = parsed_dt.astimezone(timezone.utc).replace(tzinfo=None)
                    elif isinstance(last_seen, str):
                        try:
                            parsed_dt = datetime.fromisoformat(last_seen.replace('Z', '+00:00')).replace(tzinfo=None)
                        except Exception:
                            pass

                    is_offline = False
                    seconds_since_seen = 999999

                    if parsed_dt:
                        seconds_since_seen = int((now_naive - parsed_dt).total_seconds())
                        if seconds_since_seen > DEVICE_OFFLINE_THRESHOLD_SECONDS:
                            is_offline = True
                    else:
                        is_offline = True

                    if is_offline:
                        # Atomically update to offline ONLY if current status is still online
                        # (modified_count == 1 guarantees exactly ONE transition event per offline episode)
                        res = await db["devices"].update_one(
                            {"device_id": device_id, "status": "online"},
                            {"$set": {"status": "offline"}}
                        )
                        if res.modified_count > 0:
                            logger.info(
                                f"[B9.6 WATCHDOG] Node '{device_id}' offline (last seen {seconds_since_seen}s ago > {DEVICE_OFFLINE_THRESHOLD_SECONDS}s). Broadcasted offline."
                            )
                            user_id = dev.get("user_id")
                            offline_payload = {
                                "type": "device_status_update",
                                "device_id": device_id,
                                "status": "offline",
                                "timestamp": now_utc.isoformat(),
                                "last_seen": last_seen.isoformat() if isinstance(last_seen, datetime) else str(last_seen or ""),
                                "seconds_since_seen": seconds_since_seen
                            }
                            try:
                                from backend.app.services.websocket_manager import ws_manager
                                if user_id:
                                    await ws_manager.broadcast_to_user(str(user_id), offline_payload)
                                else:
                                    await ws_manager.broadcast_all(offline_payload)
                            except Exception as ws_err:
                                logger.debug(f"[B9.6 WATCHDOG] WebSocket broadcast notice for {device_id}: {ws_err}")
        except asyncio.CancelledError:
            break
        except Exception as loop_err:
            logger.error(f"[B9.6 WATCHDOG ERROR] Watchdog cycle notice: {loop_err}")

        await asyncio.sleep(DEVICE_WATCHDOG_INTERVAL_SECONDS)

def start_scheduler(db):
    """Initialize and run the background scheduler task thread."""
    global scheduler_task, keepalive_task, device_watchdog_task
    if scheduler_task is None or scheduler_task.done():
        scheduler_task = asyncio.create_task(scheduler_loop(db))
        logger.info("Notification scheduler background task registered and running.")
    if keepalive_task is None or keepalive_task.done():
        keepalive_task = asyncio.create_task(render_keepalive_loop())
        logger.info("Render keep-alive background task registered and running.")
    if device_watchdog_task is None or device_watchdog_task.done():
        device_watchdog_task = asyncio.create_task(device_watchdog_loop(db))
        logger.info("Device offline watchdog background task registered and running.")

def stop_scheduler():
    """Clean up and cancel the background scheduler thread."""
    global scheduler_task, keepalive_task, device_watchdog_task
    if scheduler_task and not scheduler_task.done():
        scheduler_task.cancel()
        logger.info("Notification scheduler background task canceled.")
    if keepalive_task and not keepalive_task.done():
        keepalive_task.cancel()
        logger.info("Render keep-alive background task canceled.")
    if device_watchdog_task and not device_watchdog_task.done():
        device_watchdog_task.cancel()
        logger.info("Device offline watchdog background task canceled.")
