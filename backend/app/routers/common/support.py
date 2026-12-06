import random
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from pydantic import BaseModel
from bson import ObjectId

from backend.app.db.mongodb import get_database
from backend.app.routers.auth import get_current_user
from backend.app.core.security import require_role
from backend.app.core.security_walls import validate_bot_trap

router = APIRouter(prefix="/api/support", tags=["Farmer Support & Helpdesk"])

# ─────────────────────────────────────────────────────────────
# Pydantic Schemas
# ─────────────────────────────────────────────────────────────
class TicketCreateRequest(BaseModel):
    category: str = "general" # hardware_iot, crop_disease, weather_maps, billing_account, general
    subject: str
    description: str
    priority: str = "medium" # low, medium, high, urgent
    device_id: Optional[str] = None
    phone: Optional[str] = None
    language: Optional[str] = "en"
    attachments: Optional[List[str]] = []
    bot_trap: Optional[str] = None

class CallbackCreateRequest(BaseModel):
    phone: str
    farmer_name: Optional[str] = None
    language: Optional[str] = "te"
    issue_summary: Optional[str] = "Requesting phone callback from agricultural/technical officer"
    preferred_time: Optional[str] = "Within 15 minutes"
    bot_trap: Optional[str] = None

class TicketUpdateRequest(BaseModel):
    status: Optional[str] = None # open, in_progress, resolved, closed
    priority: Optional[str] = None
    assigned_agent: Optional[str] = None
    resolution_notes: Optional[str] = None

# ─────────────────────────────────────────────────────────────
# Helper: Format Ticket Document (Multilingual Phase 2C)
# ─────────────────────────────────────────────────────────────
def format_ticket_doc(doc: dict, is_admin: bool = False) -> dict:
    phone_val = doc.get("phone") or doc.get("contact_phone") or ""
    email_val = doc.get("farmer_email") or doc.get("contact_email") or doc.get("email") or ""
    category_val = doc.get("category", "general")
    is_callback = doc.get("is_callback_request", False) or category_val in ["callback_request", "urgent_callback"]

    user_role_val = doc.get("user_role") or ("equipment_provider" if category_val in ["machinery_listing", "booking_disputes", "payouts_settlements", "coverage_gps_dispatch", "breakdown_operational_aid", "agency_profile_verification", "general_provider"] else "farmer")
    default_name = "Equipment Provider" if user_role_val == "equipment_provider" else "Farmer"

    orig_sub = doc.get("original_subject") or doc.get("subject", "")
    orig_desc = doc.get("original_description") or doc.get("description", "")
    orig_res = doc.get("original_resolution_notes") or doc.get("resolution_notes", "")
    source_lang = doc.get("source_language") or doc.get("language", "en")
    translations = doc.get("translations", {})
    translated_res = doc.get("translated_resolution_notes", "")

    en_translation = translations.get("en", {}) if isinstance(translations, dict) else {}
    en_sub = en_translation.get("subject")
    en_desc = en_translation.get("description")

    # If viewed by admin and submitted in regional language, show English translation while preserving original
    display_sub = en_sub if (is_admin and en_sub and source_lang != "en") else orig_sub
    display_desc = en_desc if (is_admin and en_desc and source_lang != "en") else orig_desc

    # If viewed by farmer/provider and resolution notes were translated to their language
    display_res = (translated_res if (not is_admin and translated_res and source_lang != "en") else orig_res) or orig_res

    return {
        "id": str(doc["_id"]),
        "ticket_number": doc.get("ticket_number", f"TKT-{str(doc['_id'])[-4:].upper()}"),
        "user_id": doc.get("user_id"),
        "user_role": user_role_val,
        "farmer_name": doc.get("farmer_name") or default_name,
        "caller_name": doc.get("farmer_name") or default_name,
        "farmer_email": email_val,
        "contact_email": email_val,
        "phone": phone_val,
        "contact_phone": phone_val,
        "language": source_lang,
        "source_language": source_lang,
        "location": doc.get("location", ""),
        "category": category_val,
        "priority": doc.get("priority", "medium"),
        "status": doc.get("status", "open"),
        "subject": display_sub,
        "description": display_desc,
        "original_subject": orig_sub,
        "original_description": orig_desc,
        "translated_subject": en_sub,
        "translated_description": en_desc,
        "translations": translations,
        "device_id": doc.get("device_id"),
        "attachments": doc.get("attachments", []),
        "is_callback_request": is_callback,
        "is_password_reset": bool(doc.get("is_password_reset") or "password reset" in str(orig_sub).lower()),
        "has_pending_password": bool(doc.get("has_pending_password") or doc.get("pending_password_hash")),
        "approval_status": doc.get("approval_status"),
        "verification_signals": doc.get("verification_signals"),
        "ai_risk_triage": doc.get("ai_risk_triage"),
        "preferred_time": doc.get("preferred_time"),
        "assigned_agent": doc.get("assigned_agent"),
        "resolution_notes": display_res,
        "original_resolution_notes": orig_res,
        "translated_resolution_notes": translated_res,
        "resolved_at": doc.get("resolved_at", "").isoformat() if isinstance(doc.get("resolved_at"), datetime) else doc.get("resolved_at", ""),
        "created_at": doc.get("created_at", datetime.now(timezone.utc)).isoformat() if isinstance(doc.get("created_at"), datetime) else doc.get("created_at"),
        "updated_at": doc.get("updated_at", datetime.now(timezone.utc)).isoformat() if isinstance(doc.get("updated_at"), datetime) else doc.get("updated_at")
    }

# ─────────────────────────────────────────────────────────────
# Farmer Endpoints
# ─────────────────────────────────────────────────────────────
@router.post("/tickets")
async def create_support_ticket(
    payload: TicketCreateRequest,
    current_user: dict = Depends(get_current_user),
    db = Depends(get_database)
):
    """Farmer submits a technical, hardware, disease diagnosis, or account issue."""
    if not validate_bot_trap(payload.model_dump()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Automated submission blocked by security defense."
        )

    now_utc = datetime.now(timezone.utc)
    ticket_num = f"AGRI-{random.randint(1000, 9999)}"

    # Auto-acquire user location or phone if not supplied
    phone = payload.phone or current_user.get("phone") or ""
    location = current_user.get("farm_location") or current_user.get("location") or "Field Location"
    name = current_user.get("name") or current_user.get("full_name") or "Farmer"
    source_lang = payload.language or current_user.get("preferred_language", "en")
    orig_sub = payload.subject.strip()
    orig_desc = payload.description.strip()

    translations = {}
    if source_lang != "en":
        try:
            from backend.app.services.translation_service import TranslationService
            en_sub = await TranslationService.translate_text(orig_sub, "en", source_lang=source_lang, db=db)
            en_desc = await TranslationService.translate_text(orig_desc, "en", source_lang=source_lang, db=db)
            translations["en"] = {"subject": en_sub, "description": en_desc}
        except Exception as tr_err:
            print(f"Helpdesk ticket translation warning: {tr_err}")

    ticket_doc = {
        "ticket_number": ticket_num,
        "user_id": current_user["id"],
        "user_role": current_user.get("role", "farmer"),
        "farmer_name": name,
        "farmer_email": current_user.get("email", ""),
        "phone": phone,
        "language": source_lang,
        "source_language": source_lang,
        "location": location,
        "category": payload.category,
        "priority": payload.priority,
        "status": "open",
        "subject": orig_sub,
        "description": orig_desc,
        "original_subject": orig_sub,
        "original_description": orig_desc,
        "translations": translations,
        "device_id": payload.device_id,
        "attachments": payload.attachments or [],
        "is_callback_request": False,
        "assigned_agent": "Support Desk",
        "resolution_notes": "",
        "original_resolution_notes": "",
        "translated_resolution_notes": "",
        "created_at": now_utc,
        "updated_at": now_utc
    }

    result = await db.support_tickets.insert_one(ticket_doc)
    ticket_doc["_id"] = result.inserted_id

    # Notify all admin users about the new support ticket
    try:
        from backend.app.services.notification_service import NotificationService
        from backend.app.models.notification import NotificationCreate
        from backend.app.db.mongodb import db_instance
        submitter_role = current_user.get("role", "farmer")
        role_label = "Equipment Provider" if submitter_role == "equipment_provider" else "Farmer"
        # Use db_instance.db as the primary (avoids Vercel Depends stale connection race)
        active_db = db_instance.db if db_instance.db is not None else db
        # Find all admin users: try role field first, then email pattern fallback
        admin_cursor = active_db.users.find({"role": "admin"}, {"_id": 1})
        admin_users = await admin_cursor.to_list(length=None)
        if not admin_users:
            # Fallback: find by email pattern (admin@agrishield.com pattern)
            email_cursor = active_db.users.find(
                {"email": {"$regex": "admin", "$options": "i"}}, {"_id": 1}
            )
            admin_users = await email_cursor.to_list(length=None)
        if not admin_users:
            print(f"⚠️ [SupportTickets] No admin users found in DB for notification dispatch — ticket #{ticket_num}")
        for admin_u in admin_users:
            notif_result = await NotificationService.create_notification(
                active_db,
                NotificationCreate(
                    user_id=str(admin_u["_id"]),
                    title=f"🆘 New Helpdesk Ticket #{ticket_num}",
                    message=f"{role_label} {name} submitted a support request: \"{payload.subject.strip()[:80]}\". Priority: {payload.priority.title()}.",
                    category="support",
                    priority="High" if payload.priority in ["urgent", "high"] else "Medium",
                    action_url="/admin/dashboard?tab=support"
                )
            )
            print(f"✅ [SupportTickets] Admin notif dispatched to {admin_u['_id']}: {notif_result.get('notification_id', 'no-id')}")
    except Exception as notif_err:
        print(f"⚠️ [SupportTickets] Admin notification dispatch error: {notif_err}")

    return {
        "success": True,
        "message": f"Support ticket #{ticket_num} registered! Our agro-technical team will review it shortly.",
        "ticket": format_ticket_doc(ticket_doc)
    }

@router.post("/callback-request")
async def request_callback(
    payload: CallbackCreateRequest,
    current_user: dict = Depends(get_current_user),
    db = Depends(get_database)
):
    """Emergency 15-minute phone callback request for urgent field issues."""
    if not validate_bot_trap(payload.model_dump()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Automated submission blocked by security defense."
        )

    now_utc = datetime.now(timezone.utc)
    ticket_num = f"CALL-{random.randint(1000, 9999)}"

    location = current_user.get("farm_location") or current_user.get("location") or "Field Location"
    name = payload.farmer_name or current_user.get("name") or current_user.get("full_name") or "Farmer"
    source_lang = payload.language or current_user.get("preferred_language", "te")
    orig_sub = f"⚡ Urgent Phone Callback ({payload.preferred_time or '15 Mins'})"
    orig_desc = payload.issue_summary or "User requested urgent 15-minute phone callback."

    translations = {}
    if source_lang != "en" and payload.issue_summary:
        try:
            from backend.app.services.translation_service import TranslationService
            en_desc = await TranslationService.translate_text(orig_desc, "en", source_lang=source_lang, db=db)
            translations["en"] = {"subject": orig_sub, "description": en_desc}
        except Exception as tr_err:
            print(f"Helpdesk callback translation warning: {tr_err}")

    ticket_doc = {
        "ticket_number": ticket_num,
        "user_id": current_user["id"],
        "user_role": current_user.get("role", "farmer"),
        "farmer_name": name,
        "farmer_email": current_user.get("email", ""),
        "phone": payload.phone,
        "language": source_lang,
        "source_language": source_lang,
        "location": location,
        "category": "urgent_callback",
        "priority": "critical",
        "status": "open",
        "subject": orig_sub,
        "description": orig_desc,
        "original_subject": orig_sub,
        "original_description": orig_desc,
        "translations": translations,
        "device_id": None,
        "attachments": [],
        "is_callback_request": True,
        "preferred_time": payload.preferred_time or "Within 15 minutes",
        "assigned_agent": "Phone Support Queue",
        "resolution_notes": "",
        "created_at": now_utc,
        "updated_at": now_utc
    }

    result = await db.support_tickets.insert_one(ticket_doc)
    ticket_doc["_id"] = result.inserted_id

    # Notify all admin users about the urgent callback request
    try:
        from backend.app.services.notification_service import NotificationService
        from backend.app.models.notification import NotificationCreate
        from backend.app.db.mongodb import db_instance
        active_db = db_instance.db if db_instance.db is not None else db
        admin_cursor = active_db.users.find({"role": "admin"}, {"_id": 1})
        admin_users = await admin_cursor.to_list(length=None)
        for admin_u in admin_users:
            await NotificationService.create_notification(
                active_db,
                NotificationCreate(
                    user_id=str(admin_u["_id"]),
                    title=f"📞 Urgent Phone Callback #{ticket_num}",
                    message=f"Farmer {name} requested an emergency callback to {payload.phone}. Preferred: {payload.preferred_time or '15 Mins'}.",
                    category="support",
                    priority="Emergency",
                    action_url="/admin/dashboard?tab=support"
                )
            )
    except Exception as notif_err:
        print(f"⚠️ [SupportTickets] Admin callback notification error: {notif_err}")

    return {
        "success": True,
        "message": f"Callback request #{ticket_num} received! A representative will call {payload.phone} shortly.",
        "ticket": format_ticket_doc(ticket_doc)
    }

@router.get("/tickets/my")
async def get_my_tickets(
    current_user: dict = Depends(get_current_user),
    db = Depends(get_database)
):
    """Retrieve all tickets submitted by the authenticated farmer."""
    cursor = db.support_tickets.find({"user_id": current_user["id"]}).sort("created_at", -1)
    docs = await cursor.to_list(100)
    return [format_ticket_doc(d) for d in docs]

# ─────────────────────────────────────────────────────────────
# Support Admin Endpoints
# ─────────────────────────────────────────────────────────────
@router.get("/admin/tickets", dependencies=[Depends(require_role("admin"))])
async def list_admin_tickets(
    status_filter: Optional[str] = None,
    category_filter: Optional[str] = None,
    priority_filter: Optional[str] = None,
    search: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db = Depends(get_database)
):
    """Admin endpoint to query and manage farmer support tickets."""
    query = {}
    if status_filter and status_filter != "all":
        query["status"] = status_filter
    if category_filter and category_filter != "all":
        if category_filter in ["urgent_callback", "callback_request"]:
            query["$or"] = [
                {"category": "urgent_callback"},
                {"category": "callback_request"},
                {"is_callback_request": True}
            ]
        elif category_filter == "account_profile":
            query["category"] = {"$in": ["account_profile", "billing_account"]}
        elif category_filter == "password_reset":
            query["$or"] = [
                {"is_password_reset": True},
                {"subject": "Password Reset Request"},
            ]
        else:
            query["category"] = category_filter
    if priority_filter and priority_filter != "all":
        query["priority"] = priority_filter
    if search:
        search_or = [
            {"ticket_number": {"$regex": search, "$options": "i"}},
            {"farmer_name": {"$regex": search, "$options": "i"}},
            {"phone": {"$regex": search, "$options": "i"}},
            {"subject": {"$regex": search, "$options": "i"}},
            {"device_id": {"$regex": search, "$options": "i"}},
        ]
        if "$or" in query:
            query["$and"] = [{"$or": query.pop("$or")}, {"$or": search_or}]
        else:
            query["$or"] = search_or

    total = await db.support_tickets.count_documents(query)
    cursor = db.support_tickets.find(query).sort("created_at", -1).skip(skip).limit(limit)
    docs = await cursor.to_list(limit)

    return {
        "total": total,
        "tickets": [format_ticket_doc(d, is_admin=True) for d in docs]
    }

@router.get("/admin/stats", dependencies=[Depends(require_role("admin"))])
async def get_admin_support_stats(db = Depends(get_database)):
    """Summary metrics for the Helpdesk command console."""
    total_tickets = await db.support_tickets.count_documents({})
    open_tickets = await db.support_tickets.count_documents({"status": "open"})
    in_progress = await db.support_tickets.count_documents({"status": "in_progress"})
    resolved = await db.support_tickets.count_documents({"status": "resolved"})
    urgent_callbacks = await db.support_tickets.count_documents({
        "status": {"$ne": "resolved"},
        "$or": [
            {"is_callback_request": True},
            {"category": {"$in": ["urgent_callback", "callback_request"]}}
        ]
    })

    return {
        "total": total_tickets,
        "open": open_tickets,
        "in_progress": in_progress,
        "resolved": resolved,
        "urgent_callbacks": urgent_callbacks
    }

@router.patch("/admin/tickets/{ticket_id}", dependencies=[Depends(require_role("admin"))])
@router.put("/admin/tickets/{ticket_id}", dependencies=[Depends(require_role("admin"))])
async def update_ticket_status(
    ticket_id: str,
    payload: TicketUpdateRequest,
    db = Depends(get_database)
):
    """Admin endpoint to resolve tickets, add resolution notes, or update priority."""
    query_conditions = []
    try:
        query_conditions.append({"_id": ObjectId(ticket_id)})
    except Exception:
        pass
    query_conditions.append({"_id": ticket_id})
    query_conditions.append({"ticket_number": ticket_id})
    query_conditions.append({"ticket_number": ticket_id.upper()})

    update_fields = {"updated_at": datetime.now(timezone.utc)}
    if payload.status:
        update_fields["status"] = payload.status
        if payload.status == "resolved":
            update_fields["resolved_at"] = datetime.now(timezone.utc)
    if payload.priority:
        update_fields["priority"] = payload.priority
    if payload.assigned_agent:
        update_fields["assigned_agent"] = payload.assigned_agent
    if payload.resolution_notes is not None:
        update_fields["resolution_notes"] = payload.resolution_notes
        update_fields["original_resolution_notes"] = payload.resolution_notes
        try:
            existing_tkt = await db.support_tickets.find_one({"$or": query_conditions}, {"language": 1, "source_language": 1})
            tkt_lang = (existing_tkt.get("language") or existing_tkt.get("source_language") or "en") if existing_tkt else "en"
            if tkt_lang != "en":
                from backend.app.services.translation_service import TranslationService
                translated_notes = await TranslationService.translate_text(
                    payload.resolution_notes, tkt_lang, source_lang="en", db=db
                )
                update_fields["translated_resolution_notes"] = translated_notes
        except Exception as tr_err:
            print(f"Resolution notes translation notice: {tr_err}")

    res = await db.support_tickets.find_one_and_update(
        {"$or": query_conditions},
        {"$set": update_fields},
        return_document=True
    )
    if not res:
        raise HTTPException(status_code=404, detail=f"Support ticket '{ticket_id}' not found")

    # Notify the user (farmer or provider) who submitted this ticket in real-time
    try:
        from backend.app.services.notification_service import NotificationService
        from backend.app.models.notification import NotificationCreate
        target_uid = str(res.get("user_id") or "")
        tkt_num = res.get("ticket_number", ticket_id)
        new_status = res.get("status", "updated")
        notes = res.get("translated_resolution_notes") or res.get("resolution_notes") or ""

        if target_uid:
            status_label = "Resolved ✅" if new_status == "resolved" else new_status.title()
            msg = f"Your support ticket #{tkt_num} has been marked as {status_label}."
            if notes:
                msg += f" Note: \"{notes[:120]}\""
            await NotificationService.create_notification(
                db,
                NotificationCreate(
                    user_id=target_uid,
                    title=f"🎧 Support Ticket #{tkt_num} {status_label}",
                    message=msg,
                    category="support",
                    priority="High",
                    action_url="/help-support"
                )
            )
    except Exception as notify_err:
        print(f"⚠️ [SupportTickets] User resolution notification notice: {notify_err}")

    return {
        "success": True,
        "message": "Ticket updated successfully",
        "ticket": format_ticket_doc(res, is_admin=True)
    }

# ─────────────────────────────────────────────────────────────
# Helpdesk Contact & WhatsApp Dynamic Configuration
# ─────────────────────────────────────────────────────────────
class SupportConfigModel(BaseModel):
    whatsapp_number: Optional[str] = "+91 98765 43210"
    support_phone: Optional[str] = "1800-180-1551"
    support_hours: Optional[str] = "24x7 Emergency Assistance"
    auto_reply_enabled: Optional[bool] = True

@router.get("/config")
async def get_support_config(db = Depends(get_database)):
    """Public/Farmer endpoint to retrieve active helpdesk WhatsApp & phone contact details."""
    config_doc = await db.platform_settings.find_one({"_id": "support_config"})
    if not config_doc:
        return {
            "whatsapp_number": "+91 98765 43210",
            "support_phone": "1800-180-1551",
            "support_hours": "24x7 Emergency Assistance",
            "auto_reply_enabled": True
        }
    return {
        "whatsapp_number": config_doc.get("whatsapp_number", "+91 98765 43210"),
        "support_phone": config_doc.get("support_phone", "1800-180-1551"),
        "support_hours": config_doc.get("support_hours", "24x7 Emergency Assistance"),
        "auto_reply_enabled": config_doc.get("auto_reply_enabled", True)
    }

@router.put("/admin/config", dependencies=[Depends(require_role("admin"))])
async def update_support_config(
    payload: SupportConfigModel,
    db = Depends(get_database),
    current_user: dict = Depends(get_current_user)
):
    """Admin endpoint to update helpdesk WhatsApp phone number, hotline, and support hours."""
    await db.platform_settings.update_one(
        {"_id": "support_config"},
        {
            "$set": {
                "whatsapp_number": payload.whatsapp_number,
                "support_phone": payload.support_phone,
                "support_hours": payload.support_hours,
                "auto_reply_enabled": payload.auto_reply_enabled,
                "updated_at": datetime.now(timezone.utc),
                "updated_by": current_user.get("email")
            }
        },
        upsert=True
    )
    return {
        "success": True,
        "message": "Helpdesk configuration saved successfully!",
        "config": payload.dict()
    }

# ─────────────────────────────────────────────────────────────
# v1 Backward Compatibility Aliases (/api/v1/support/*)
# ─────────────────────────────────────────────────────────────
support_v1_router = APIRouter(prefix="/api/v1/support", tags=["Farmer Support & Helpdesk (v1 Alias)"])
support_v1_router.add_api_route("/admin/tickets", list_admin_tickets, methods=["GET"], dependencies=[Depends(require_role("admin"))])
support_v1_router.add_api_route("/admin/stats", get_admin_support_stats, methods=["GET"], dependencies=[Depends(require_role("admin"))])
support_v1_router.add_api_route("/admin/tickets/{ticket_id}", update_ticket_status, methods=["PATCH", "PUT"], dependencies=[Depends(require_role("admin"))])
support_v1_router.add_api_route("/admin/config", get_support_config, methods=["GET"], dependencies=[Depends(require_role("admin"))])
support_v1_router.add_api_route("/admin/config", update_support_config, methods=["POST"], dependencies=[Depends(require_role("admin"))])

