import asyncio
import os
import re
import hashlib
import secrets
from typing import Optional, List, Dict, Any
from datetime import datetime, timezone
from bson import ObjectId
from pydantic import BaseModel
from pymongo.errors import PyMongoError
from fastapi import APIRouter, Depends, HTTPException, status, Request, Query
from backend.app.core.config import settings
from backend.app.db.mongodb import get_database
from backend.app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    create_password_reset_token,
    decode_password_reset_token,
    decode_access_token,
    decode_refresh_token,
    revoke_token,
    validate_password_strength,
    oauth2_scheme
)
from backend.app.services.email_service import (
    send_email,
    is_deliverable_email,
    build_password_reset_link_email,
    resolve_password_reset_tickets,
)
from backend.app.core.lockout_manager import (
    is_account_locked,
    get_remaining_lockout_seconds,
    record_failed_login,
    record_successful_login,
    get_progressive_delay
)
from backend.app.core.rate_limiter import rate_limit, AUTH_LIMIT
from backend.app.core.audit_logger import log_security_event
from backend.app.core.security_walls import (
    validate_bot_trap,
    check_login_cooldown,
    record_failed_login as wall_record_failed_login,
    record_successful_login as wall_record_successful_login
)
from backend.app.models.schemas import UserRegister, UserLogin, UserResponse, TokenResponse, ProfileUpdate

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _last_10_digits(phone: str) -> str:
    digits = re.sub(r"\D", "", str(phone or ""))
    return digits[-10:] if len(digits) >= 10 else digits


def _build_account_lookup_queries(raw_identifier: str, include_regex_fallback: bool = True) -> List[Dict[str, Any]]:
    """Build unified Mongo/MockDB $or queries matching email, derived email, username, name, or 10-digit phone."""
    cleaned = str(raw_identifier or "").strip()
    lowered = cleaned.lower()
    email_guess = lowered if "@" in lowered else f"{lowered}@agrishield.com"
    username_guess = lowered.split("@")[0] if "@" in lowered else lowered

    queries: List[Dict[str, Any]] = [
        {"email": lowered},
        {"email": email_guess},
        {"username": username_guess},
        {"name": cleaned},
        {"full_name": cleaned},
    ]

    if include_regex_fallback and cleaned:
        queries.append({"name": {"$regex": f"^{re.escape(cleaned)}$", "$options": "i"}})

    if "@" not in cleaned:
        phone_10 = _last_10_digits(cleaned)
        if len(phone_10) == 10:
            queries.extend([
                {"phone": phone_10},
                {"mobile": phone_10},
                {"phone": f"+91{phone_10}"},
                {"mobile": f"+91{phone_10}"},
                {"phone": cleaned},
                {"mobile": cleaned},
            ])
    return queries

async def record_user_activity(db, user_id: str, email: str, role: str, action: str, req: Request, method: str = "password"):
    """Audit daily login and logout activity for the Admin Daily Activity Dashboard."""
    try:
        user_agent = (req.headers.get("user-agent") or "").lower()
        device_type = "mobile" if any(x in user_agent for x in ["mobi", "android", "iphone", "ipad"]) else "desktop"
        client_ip = req.client.host if req.client else "127.0.0.1"
        await db.user_activity_logs.insert_one({
            "user_id": str(user_id),
            "email": email or "user@agrishield.com",
            "role": role or "farmer",
            "action": action, # "login" | "logout"
            "method": method, # "password" | "google"
            "device_type": device_type,
            "client_ip": client_ip,
            "timestamp": datetime.now(timezone.utc)
        })
    except Exception as e:
        pass

async def get_current_user(token: str = Depends(oauth2_scheme), db = Depends(get_database)):
    """Dependency to retrieve the currently authenticated user using JWT token."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials or session expired",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token:
        raise credentials_exception

    payload = await decode_access_token(token)
    if not payload:
        raise credentials_exception

    user_id = payload.get("sub") if isinstance(payload, dict) else payload
    if not user_id:
        raise credentials_exception

    try:
        obj_id = ObjectId(user_id)
    except Exception:
        raise credentials_exception

    try:
        user = await db.users.find_one({"_id": obj_id})
    except PyMongoError:
        raise
    except Exception:
        raise credentials_exception

    if user is None:
        raise credentials_exception


    user["id"] = str(user["_id"])
    resolved_name = user.get("name") or user.get("full_name") or user.get("username") or "User"
    user["name"] = resolved_name
    if not user.get("full_name"):
        user["full_name"] = resolved_name
    user.setdefault("role", "farmer")
    user.setdefault("farm_location", None)
    user.setdefault("preferred_language", "en")
    if not user.get("preferred_languages"):
        uplang = user.get("preferred_language") or "en"
        user["preferred_languages"] = ["en"] if uplang == "en" else ["en", uplang]
    user.setdefault("color_theme", "agrishield-default")
    user.setdefault("navbar_theme", "farmer-dynamic")
    user.setdefault("crop_history", [])
    user.setdefault("farming_practices", "Conventional")
    user.setdefault("farm_profile_completed", False)
    user.setdefault("notification_settings", {})

    active_fid = user.get("active_farm_id")
    user["active_farm_id"] = str(active_fid) if active_fid else None

    return user

async def get_optional_current_user(token: Optional[str] = Depends(oauth2_scheme), db = Depends(get_database)) -> Optional[dict]:
    """Retrieve current user if valid session exists, otherwise return None without throwing 401."""
    if not token:
        return None
    try:
        return await get_current_user(token, db)
    except Exception:
        return None

@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED, dependencies=[Depends(rate_limit(AUTH_LIMIT, 60))])
async def register(request: Request, user_data: UserRegister, db = Depends(get_database)):
    """Register a new user (farmer) with simplified password policy."""
    client_ip = request.client.host if request.client else "127.0.0.1"

    # Wall 4: Ghost Bot Trap Check
    if not validate_bot_trap(user_data.model_dump(), client_ip):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Automated registration blocked by security defense."
        )

    # Validate password strength (simplified: min 4 chars)
    is_valid, msg = validate_password_strength(user_data.password)
    if not is_valid:
        log_security_event("REGISTER_WEAK_PASSWORD", {"email": user_data.email, "reason": msg}, level="WARNING", client_ip=client_ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Weak password: {msg}"
        )

    # Normalize email / username and optional 10-digit phone
    raw_email = user_data.email.strip().lower()
    email_key = raw_email if "@" in raw_email else f"{raw_email}@agrishield.com"
    username_key = user_data.name.strip()
    derived_username = raw_email.split("@")[0] if "@" in raw_email else raw_email

    raw_phone = str(getattr(user_data, "phone", None) or getattr(user_data, "mobile", None) or "").strip()
    phone_10 = _last_10_digits(raw_phone) if raw_phone else ""
    if raw_phone and len(phone_10) != 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid 10-digit mobile number"
        )

    if phone_10:
        existing_phone = await db.users.find_one({
            "$or": [
                {"phone": phone_10},
                {"mobile": phone_10},
                {"phone": f"+91{phone_10}"},
                {"mobile": f"+91{phone_10}"},
            ]
        })
        if existing_phone:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A user with this phone number already exists"
            )

    # Check if email or username is already taken (only block duplicate full name when no distinct phone is supplied)
    identity_queries: List[Dict[str, Any]] = [
        {"email": email_key},
        {"email": raw_email},
        {"username": derived_username},
    ]
    if not phone_10:
        identity_queries.append({"name": {"$regex": f"^{re.escape(username_key)}$", "$options": "i"}})

    existing_user = await db.users.find_one({"$or": identity_queries})
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this username or email already exists"
        )

    # Public self-registration allows only farmer and equipment_provider (strictly block admin/internal roles)
    requested_role = str(getattr(user_data, "role", "farmer") or "farmer").lower().strip()
    if requested_role == "provider":
        requested_role = "equipment_provider"
    chosen_role = requested_role if requested_role in ["farmer", "equipment_provider"] else "farmer"

    # Hash password / 4-digit PIN and store password history
    hashed_pwd = hash_password(user_data.password)
    user_dict = {
        "name": username_key,
        "email": email_key,
        "username": derived_username,
        "phone": phone_10 or None,
        "mobile": phone_10 or None,
        "password_hash": hashed_pwd,
        "password_history": [hashed_pwd],
        "role": chosen_role,
        "farm_location": user_data.farm_location,
        "preferred_language": user_data.preferred_language or "en",
        "preferred_languages": user_data.preferred_languages or (["en"] if not user_data.preferred_language or user_data.preferred_language == "en" else ["en", user_data.preferred_language]),
        "crop_history": user_data.crop_history or [],
        "selected_crops": user_data.selected_crops or [],
        "equipment_types": user_data.equipment_types or [],
        "provider_profile": user_data.provider_profile or {},
        "farming_practices": user_data.farming_practices or "Conventional",
        "farm_profile_completed": True if chosen_role == "equipment_provider" else False,
        "active_farm_id": None,
        "created_at": datetime.now(timezone.utc)
    }

    result = await db.users.insert_one(user_dict)
    user_dict["id"] = str(result.inserted_id)

    log_security_event("REGISTER_SUCCESS", {"user_id": user_dict["id"], "email": user_dict["email"]}, client_ip=client_ip)
    return user_dict

@router.post("/login", response_model=TokenResponse, dependencies=[Depends(rate_limit(AUTH_LIMIT, 60))])
async def login(request: Request, credentials: UserLogin, db = Depends(get_database)):
    """Log in user with lockout tracking, progressive delay, and JWT access + refresh tokens."""
    client_ip = request.client.host if request.client else "127.0.0.1"
    login_key = credentials.email.lower().strip()
    login_as_email = login_key if "@" in login_key else f"{login_key}@agrishield.com"

    # Wall 4: Ghost Bot Trap Check
    if not validate_bot_trap(credentials.model_dump(), client_ip):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Automated submission blocked by security defense."
        )

    # Wall 2: Farmer-Friendly Soft Cooldown Check
    in_cooldown, rem_sec = check_login_cooldown(client_ip)
    if in_cooldown:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many attempts. For your account safety, please wait {rem_sec} seconds before trying again."
        )

    # 1. Lockout Check
    if is_account_locked(client_ip) or is_account_locked(login_key) or is_account_locked(login_as_email):
        rem_sec = max(get_remaining_lockout_seconds(client_ip), get_remaining_lockout_seconds(login_key), get_remaining_lockout_seconds(login_as_email))
        log_security_event("LOGIN_BLOCKED_LOCKOUT", {"email": login_key}, level="WARNING", client_ip=client_ip)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Account or IP locked out due to multiple failed login attempts. Try again in {rem_sec} seconds."
        )

    # Find user by exact email, derived email, username, name, or 10-digit phone number
    user = await db.users.find_one({"$or": _build_account_lookup_queries(credentials.email)})
    if not user:
        wall_record_failed_login(client_ip)
        attempts = record_failed_login(client_ip)
        record_failed_login(login_key)
        delay = get_progressive_delay(attempts)
        if delay > 0:
            await asyncio.sleep(delay)
        log_security_event("LOGIN_FAILED_USER_NOT_FOUND", {"email": login_key}, level="WARNING", client_ip=client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username, email, or password"
        )

    # 2. Constant-time Password Verification
    if not verify_password(credentials.password, user["password_hash"]):
        wall_record_failed_login(client_ip)
        attempts = record_failed_login(client_ip)
        record_failed_login(login_key)
        delay = get_progressive_delay(attempts)
        if delay > 0:
            await asyncio.sleep(delay)
        log_security_event("LOGIN_FAILED_INVALID_PASSWORD", {"email": login_key}, level="WARNING", client_ip=client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username, email, or password"
        )

    # Success: Reset failed attempts & lockouts
    wall_record_successful_login(client_ip)
    record_successful_login(client_ip)
    record_successful_login(login_key)
    record_successful_login(login_as_email)

    user_role = user.get("role", "farmer")
    user_id_str = str(user["_id"])

    # 3. Generate Access Token & Refresh Token
    access_token = create_access_token(subject=user_id_str, role=user_role)
    refresh_token = create_refresh_token(subject=user_id_str)

    user["id"] = user_id_str
    user["_id"] = user_id_str
    user["name"] = str(user.get("name") or user.get("full_name") or "User")
    user.setdefault("role", user_role)
    user.setdefault("preferred_language", "en")
    if not user.get("preferred_languages"):
        uplang = user.get("preferred_language") or "en"
        user["preferred_languages"] = ["en"] if uplang == "en" else ["en", uplang]
    user.setdefault("color_theme", "agrishield-default")
    user.setdefault("navbar_theme", "farmer-dynamic")
    active_fid = user.get("active_farm_id")
    user["active_farm_id"] = str(active_fid) if active_fid else None

    created_at_val = user.get("created_at")
    if isinstance(created_at_val, str):
        try:
            user["created_at"] = datetime.fromisoformat(created_at_val.replace('Z', '+00:00'))
        except Exception:
            user["created_at"] = datetime.now(timezone.utc)
    elif not isinstance(created_at_val, datetime):
        user["created_at"] = datetime.now(timezone.utc)

    log_security_event("LOGIN_SUCCESS", {"user_id": user_id_str, "role": user_role}, client_ip=client_ip)
    await record_user_activity(db, user_id_str, user.get("email") or login_as_email, user_role, "login", request, "password")

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": user
    }

@router.post("/refresh")
async def refresh_access_token(refresh_token: str, db = Depends(get_database)):
    """Refresh expired access token using valid refresh token."""
    payload = await decode_refresh_token(refresh_token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token"
        )

    user_id = payload.get("sub")
    user = await db.users.find_one({"_id": ObjectId(user_id)})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    new_access_token = create_access_token(subject=str(user["_id"]), role=user.get("role", "farmer"))
    new_refresh_token = create_refresh_token(subject=str(user["_id"]))

    # Rotate refresh token
    await revoke_token(refresh_token)

    return {
        "access_token": new_access_token,
        "refresh_token": new_refresh_token,
        "token_type": "bearer"
    }

@router.post("/logout")
async def logout(request: Request, token: str = Depends(oauth2_scheme), db = Depends(get_database)):
    """Revoke active JWT session token."""
    client_ip = request.client.host if request.client else "127.0.0.1"
    if token:
        await revoke_token(token)
        try:
            # We can decode it just to get the user ID for the log, ignoring expiration
            import jwt
            from backend.app.core.security import settings
            payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM], options={"verify_exp": False, "verify_aud": False, "verify_iss": False})
            user_id = payload.get("sub", "unknown")
            role = payload.get("role", "farmer")
            log_security_event("LOGOUT_SUCCESS", {"user_id": user_id}, client_ip=client_ip)
            await record_user_activity(db, user_id, f"user-{user_id[:6]}", role, "logout", request)
        except Exception:
            log_security_event("LOGOUT_SUCCESS", {"user_id": "unknown"}, client_ip=client_ip)
    return {"message": "Successfully logged out and session revoked."}

@router.get("/profile", response_model=UserResponse)
async def get_profile(current_user: dict = Depends(get_current_user)):
    """Retrieve profile of current logged in user."""
    return current_user

@router.put("/profile", response_model=UserResponse)
async def update_profile(
    update_data: ProfileUpdate,
    current_user: dict = Depends(get_current_user),
    db = Depends(get_database)
):
    """Update profile information with password history enforcement."""
    update_dict = {}
    if update_data.name is not None and update_data.name.strip():
        update_dict["name"] = update_data.name.strip()

    if update_data.password is not None and update_data.password != "":
        # Enforce password policy
        is_valid, msg = validate_password_strength(update_data.password)
        if not is_valid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Weak password: {msg}")

        # Check password history (last 5 passwords)
        user_id_raw = str(current_user.get("id") or current_user.get("_id") or "")
        user_query = {"$or": [{"_id": ObjectId(user_id_raw) if ObjectId.is_valid(user_id_raw) else user_id_raw}, {"email": current_user.get("email")}]}
        user_doc = await db.users.find_one(user_query)
        history = user_doc.get("password_history", []) if user_doc else []

        for old_hash in history[-5:]:
            if verify_password(update_data.password, old_hash):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot reuse any of your last 5 passwords."
                )

        new_hash = hash_password(update_data.password)
        update_dict["password_hash"] = new_hash
        history.append(new_hash)
        update_dict["password_history"] = history[-10:]  # keep last 10

    if update_data.farm_location is not None:
        update_dict["farm_location"] = update_data.farm_location

    # Active language & Language Pool Synchronization (Rules 1, 2, 3, 4)
    has_pl = update_data.preferred_language is not None
    has_pls = update_data.preferred_languages is not None

    if has_pl and has_pls:
        # Rule 3: Both provided (membership already validated in ProfileUpdate)
        update_dict["preferred_languages"] = update_data.preferred_languages
        update_dict["preferred_language"] = update_data.preferred_language
    elif has_pls:
        # Rule 1: Pool only -> preserve current active if still present; otherwise active = "en"
        new_pool = update_data.preferred_languages
        current_active = current_user.get("preferred_language") or "en"
        resolved_active = current_active if current_active in new_pool else "en"
        update_dict["preferred_languages"] = new_pool
        update_dict["preferred_language"] = resolved_active
    elif has_pl:
        # Rule 2: Active only -> update active only if it already exists in the pool; otherwise 422
        current_pool = current_user.get("preferred_languages")
        if not current_pool or not isinstance(current_pool, list) or len(current_pool) == 0:
            uplang = current_user.get("preferred_language") or "en"
            current_pool = ["en"] if uplang == "en" else ["en", uplang]

        target_active = update_data.preferred_language
        if target_active not in current_pool:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Requested active language '{target_active}' is not in your current language pool: {current_pool}. Please update your language pool first."
            )
        update_dict["preferred_language"] = target_active
    if update_data.farmer_mode is not None:
        update_dict["farmer_mode"] = update_data.farmer_mode
    if update_data.crop_history is not None:
        update_dict["crop_history"] = update_data.crop_history
    if update_data.farming_practices is not None:
        update_dict["farming_practices"] = update_data.farming_practices
    if update_data.farm_profile_completed is not None:
        update_dict["farm_profile_completed"] = update_data.farm_profile_completed
    if update_data.active_farm_id is not None:
        raw_fid = str(update_data.active_farm_id)
        update_dict["active_farm_id"] = ObjectId(raw_fid) if ObjectId.is_valid(raw_fid) else raw_fid
    if update_data.notification_settings is not None:
        update_dict["notification_settings"] = update_data.notification_settings
    if update_data.color_theme is not None:
        update_dict["color_theme"] = update_data.color_theme
    if update_data.navbar_theme is not None:
        update_dict["navbar_theme"] = update_data.navbar_theme
    if update_data.mobile is not None:
        update_dict["mobile"] = update_data.mobile
        update_dict["phone"] = update_data.mobile
    if update_data.phone is not None:
        update_dict["phone"] = update_data.phone
        if "mobile" not in update_dict:
            update_dict["mobile"] = update_data.phone
    if update_data.farmer_profile is not None:
        update_dict["farmer_profile"] = update_data.farmer_profile
        f_phone = update_data.farmer_profile.get("phone") or update_data.farmer_profile.get("mobile")
        if f_phone:
            update_dict["phone"] = f_phone
            update_dict["mobile"] = f_phone
    if update_data.selected_crops is not None:
        update_dict["selected_crops"] = update_data.selected_crops
    if update_data.provider_profile is not None:
        update_dict["provider_profile"] = update_data.provider_profile
        dispatch_p = update_data.provider_profile.get("dispatch_phone") or update_data.provider_profile.get("dispatchPhone")
        if dispatch_p:
            update_dict["phone"] = dispatch_p
            update_dict["mobile"] = dispatch_p

    user_id_raw = str(current_user.get("id") or current_user.get("_id") or "")
    user_query = {"$or": [{"_id": ObjectId(user_id_raw) if ObjectId.is_valid(user_id_raw) else user_id_raw}, {"email": current_user.get("email")}]}

    if not update_dict:
        return current_user

    update_dict["updated_at"] = datetime.now(timezone.utc)
    await db.users.update_one(
        user_query,
        {"$set": update_dict}
    )

    if "preferred_language" in update_dict:
        try:
            await db.devices.update_many(
                {"$or": [{"user_id": ObjectId(user_id_raw) if ObjectId.is_valid(user_id_raw) else user_id_raw}, {"user_id": user_id_raw}]},
                {"$set": {"display_language": update_dict["preferred_language"]}}
            )
        except Exception:
            pass

    updated_user = await db.users.find_one(user_query)
    if not updated_user:
        updated_user = current_user

    updated_user["id"] = str(updated_user.get("_id") or user_id_raw)
    updated_user.setdefault("role", "farmer")
    updated_user.setdefault("farm_location", None)
    updated_user.setdefault("preferred_language", "en")
    if not updated_user.get("preferred_languages"):
        uplang = updated_user.get("preferred_language") or "en"
        updated_user["preferred_languages"] = ["en"] if uplang == "en" else ["en", uplang]
    updated_user.setdefault("farmer_mode", False)
    updated_user.setdefault("color_theme", "agrishield-default")
    updated_user.setdefault("navbar_theme", "farmer-dynamic")
    updated_user.setdefault("crop_history", [])
    updated_user.setdefault("farming_practices", "Conventional")
    updated_user.setdefault("farm_profile_completed", False)
    updated_user.setdefault("notification_settings", {})

    active_fid = updated_user.get("active_farm_id")
    updated_user["active_farm_id"] = str(active_fid) if active_fid else None

    created_at_val = updated_user.get("created_at")
    if isinstance(created_at_val, str):
        try:
            updated_user["created_at"] = datetime.fromisoformat(created_at_val.replace('Z', '+00:00'))
        except Exception:
            updated_user["created_at"] = datetime.now(timezone.utc)
    elif not isinstance(created_at_val, datetime):
        updated_user["created_at"] = datetime.now(timezone.utc)

    # Sync other active browser sessions for the same user in real-time
    from backend.app.services.notification_service import active_websocket_manager
    if active_websocket_manager:
        try:
            await active_websocket_manager.broadcast_to_user(
                user_id_raw,
                {"type": "profile_updated", "user": updated_user}
            )
        except Exception as e:
            # Silently ignore WS broadcast failures on closed channels
            pass

    return updated_user


# ─────────────────────────────────────────────────────────────────────────────
# Biometric Authentication (Fingerprint / Face ID / WebAuthn Passkeys)
# ─────────────────────────────────────────────────────────────────────────────

class BiometricRegisterRequest(BaseModel):
    credential_id: str
    public_key: Optional[str] = None
    device_name: Optional[str] = "Personal Mobile / Device"
    transports: Optional[List[str]] = ["internal"]

class BiometricLoginRequest(BaseModel):
    credential_id: str
    email: Optional[str] = None

@router.get("/biometric/check")
async def check_account_biometric(
    account: str = Query(..., description="Username or Email to check for biometric enrollment"),
    db = Depends(get_database)
):
    """Public check to see if an account has enrolled biometrics, returning public credential IDs."""
    raw_account = account.strip().lower()
    if not raw_account:
        return {"biometric_enabled": False, "message": "Account identifier required"}

    user_doc = await db.users.find_one({"$or": _build_account_lookup_queries(raw_account)})
    if not user_doc:
        return {"biometric_enabled": False, "exists": False, "message": "Account not found"}

    is_enabled = bool(user_doc.get("biometric_enabled", False))
    credentials = user_doc.get("biometric_credentials", [])
    clean_creds = [c.get("credential_id") for c in credentials if c.get("credential_id")]

    return {
        "exists": True,
        "account": user_doc.get("email", raw_account),
        "biometric_enabled": is_enabled and len(clean_creds) > 0,
        "credential_ids": clean_creds
    }

@router.get("/biometric/status")
async def get_biometric_status(current_user: dict = Depends(get_current_user), db = Depends(get_database)):
    """Retrieve enrolled biometric credentials status for the current user."""
    user_doc = await db.users.find_one({"_id": ObjectId(current_user["id"])})
    if not user_doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    credentials = user_doc.get("biometric_credentials", [])
    clean_creds = []
    for c in credentials:
        clean_creds.append({
            "credential_id": c.get("credential_id"),
            "device_name": c.get("device_name", "Registered Device"),
            "registered_at": c.get("registered_at", datetime.now(timezone.utc)).isoformat() if isinstance(c.get("registered_at"), datetime) else str(c.get("registered_at", ""))
        })

    return {
        "biometric_enabled": bool(user_doc.get("biometric_enabled", False)) and len(clean_creds) > 0,
        "device_count": len(clean_creds),
        "devices": clean_creds
    }

@router.post("/biometric/register")
async def register_biometric_credential(
    payload: BiometricRegisterRequest,
    current_user: dict = Depends(get_current_user),
    db = Depends(get_database)
):
    """Enroll a new hardware biometric credential (Fingerprint / Face ID) for the logged-in farmer."""
    if not payload.credential_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Credential ID is required")

    clean_cid = payload.credential_id.strip()
    bio_hash = hashlib.sha256(clean_cid.encode('utf-8')).hexdigest()
    digital_key = f"BIO-SHA256-{bio_hash[:12].upper()}"

    cred_doc = {
        "credential_id": clean_cid,
        "biometric_hash": bio_hash,
        "digital_key": digital_key,
        "digital_format": f"SHA256:{bio_hash[:16]}...{bio_hash[-8:]}",
        "public_key": payload.public_key,
        "device_name": payload.device_name or "Farmer Device",
        "transports": payload.transports or ["internal"],
        "registered_at": datetime.now(timezone.utc)
    }

    # Avoid duplicate credential registrations
    await db.users.update_one(
        {"_id": ObjectId(current_user["id"])},
        {"$pull": {"biometric_credentials": {"credential_id": clean_cid}}}
    )

    await db.users.update_one(
        {"_id": ObjectId(current_user["id"])},
        {
            "$set": {
                "biometric_enabled": True,
                "biometric_hash": bio_hash,
                "biometric_digital_key": digital_key,
                "biometric_updated_at": datetime.now(timezone.utc)
            },
            "$push": {"biometric_credentials": cred_doc}
        }
    )

    log_security_event(
        "BIOMETRIC_REGISTER_SUCCESS",
        {"user_id": current_user["id"], "device": payload.device_name, "digital_key": digital_key},
        level="INFO"
    )

    return {
        "status": "success",
        "message": "Fingerprint / Face ID biometric credential enrolled and cryptographically hashed successfully!",
        "biometric_enabled": True,
        "biometric_hash": bio_hash,
        "digital_key": digital_key,
        "device_name": cred_doc["device_name"]
    }

@router.delete("/biometric/disable")
async def disable_biometric_login(
    current_user: dict = Depends(get_current_user),
    db = Depends(get_database)
):
    """Disable biometric sign-in and remove registered hardware credentials for the user."""
    await db.users.update_one(
        {"_id": ObjectId(current_user["id"])},
        {
            "$set": {
                "biometric_enabled": False,
                "biometric_credentials": []
            }
        }
    )

    log_security_event("BIOMETRIC_DISABLED", {"user_id": current_user["id"]}, level="INFO")
    return {
        "status": "success",
        "message": "Biometric sign-in disabled on this account.",
        "biometric_enabled": False
    }

@router.post("/biometric/login", response_model=TokenResponse, dependencies=[Depends(rate_limit(AUTH_LIMIT, 60))])
async def biometric_login(
    request: Request,
    payload: BiometricLoginRequest,
    db = Depends(get_database)
):
    """Authenticate registered farmer via hardware biometric token / credential or digital hash format."""
    client_ip = request.client.host if request.client else "127.0.0.1"
    cid = payload.credential_id.strip()

    if not cid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Biometric credential identifier is missing"
        )

    cid_hash = hashlib.sha256(cid.encode('utf-8')).hexdigest()
    account_id = (payload.email or "").strip().lower()

    # Strategy 1: Find by matching enrolled credential_id OR digital SHA-256 hash
    user = await db.users.find_one({
        "biometric_enabled": True,
        "$or": [
            {"biometric_credentials.credential_id": cid},
            {"biometric_credentials.biometric_hash": cid},
            {"biometric_credentials.biometric_hash": cid_hash},
            {"biometric_hash": cid_hash}
        ]
    })

    # Strategy 2: If not found by credential/hash alone, look up by account username, email, or phone
    if not user and account_id:
        user = await db.users.find_one({
            "biometric_enabled": True,
            "$or": _build_account_lookup_queries(account_id)
        })
        if user:
            # Add this new device credential and digital hash to the user's account
            digital_key = f"BIO-SHA256-{cid_hash[:12].upper()}"
            await db.users.update_one(
                {"_id": user["_id"]},
                {"$addToSet": {"biometric_credentials": {
                    "credential_id": cid,
                    "biometric_hash": cid_hash,
                    "digital_key": digital_key,
                    "registered_at": datetime.now(timezone.utc).isoformat() + "Z",
                    "device_name": "Active Biometric Authenticator"
                }}}
            )

    if not user:
        # Check if the account exists but doesn't have biometrics enabled
        if account_id:
            existing_account = await db.users.find_one({
                "$or": [
                    {"email": account_id},
                    {"email": f"{account_id}@agrishield.com" if "@" not in account_id else account_id},
                    {"name": {"$regex": f"^{re.escape(account_id)}$", "$options": "i"}},
                    {"username": account_id.split("@")[0]}
                ]
            })
            if existing_account and not existing_account.get("biometric_enabled"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Biometric sign-in is not enabled for this account. Please sign in with your password and enable biometrics in System Settings."
                )

        log_security_event(
            "BIOMETRIC_LOGIN_FAILED",
            {"credential_id": cid, "email": payload.email},
            level="WARNING",
            client_ip=client_ip
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Biometric authentication failed. Fingerprint or Face ID not enrolled for this account."
        )

    # Check lockouts
    user_email = user.get("email", "")
    if is_account_locked(user_email) or is_account_locked(client_ip):
        secs = max(get_remaining_lockout_seconds(user_email), get_remaining_lockout_seconds(client_ip))
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=f"Too many failed login attempts. Try again in {secs} seconds."
        )

    # Success: Reset failed attempts & lockouts
    wall_record_successful_login(client_ip)
    record_successful_login(client_ip)
    record_successful_login(user_email)

    user_role = user.get("role", "farmer")
    user_id_str = str(user["_id"])

    # Generate Access Token & Refresh Token
    access_token = create_access_token(subject=user_id_str, role=user_role)
    refresh_token = create_refresh_token(subject=user_id_str)

    user["id"] = user_id_str
    user["_id"] = user_id_str
    user["name"] = str(user.get("name") or user.get("full_name") or "Farmer")
    user.setdefault("role", user_role)
    user.setdefault("farm_location", None)
    user.setdefault("preferred_language", "en")
    if not user.get("preferred_languages"):
        uplang = user.get("preferred_language") or "en"
        user["preferred_languages"] = ["en"] if uplang == "en" else ["en", uplang]
    user.setdefault("farmer_mode", False)
    user.setdefault("color_theme", "agrishield-default")
    user.setdefault("navbar_theme", "farmer-dynamic")
    user.setdefault("crop_history", [])
    user.setdefault("farming_practices", "Conventional")
    user.setdefault("farm_profile_completed", False)
    user.setdefault("notification_settings", {})

    active_fid = user.get("active_farm_id")
    user["active_farm_id"] = str(active_fid) if active_fid else None

    # Track last login timestamp
    await db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"last_login": datetime.now(timezone.utc), "last_login_method": "biometric"}}
    )

    log_security_event(
        "BIOMETRIC_LOGIN_SUCCESS",
        {"user_id": user_id_str, "email": user_email},
        level="INFO",
        client_ip=client_ip
    )

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user=user
    )


class GoogleLoginRequest(BaseModel):
    email: str
    name: Optional[str] = "Farmer"
    photo_url: Optional[str] = None
    google_id: Optional[str] = None
    role: Optional[str] = "farmer"


@router.post("/google", response_model=TokenResponse)
async def google_login(
    payload: GoogleLoginRequest,
    req: Request,
    db = Depends(get_database)
):
    """Authenticate or register user via Firebase Google OAuth Sign-In."""
    client_ip = req.client.host if req.client else "unknown"
    user_email = (payload.email or "").strip().lower()

    if not user_email or "@" not in user_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Valid email address is required for Google Sign-In"
        )

    # Check if user already exists
    user = await db.users.find_one({
        "$or": [
            {"email": user_email},
            {"google_id": payload.google_id} if payload.google_id else {"email": user_email}
        ]
    })

    now_utc = datetime.now(timezone.utc)

    if not user:
        # Create brand-new user with Google credentials
        chosen_role = payload.role if payload.role in ["farmer", "equipment_provider"] else "farmer"
        base_username = user_email.split("@")[0]
        # Ensure unique username
        existing_username = await db.users.find_one({"username": base_username})
        final_username = base_username if not existing_username else f"{base_username}_{int(now_utc.timestamp()) % 10000}"

        user_doc = {
            "email": user_email,
            "username": final_username,
            "name": payload.name or "Farmer",
            "full_name": payload.name or "Farmer",
            "role": chosen_role,
            "auth_provider": "google",
            "google_id": payload.google_id,
            "photo_url": payload.photo_url or "",
            "verified": True,
            "farmer_mode": False,
            "preferred_language": "en",
            "preferred_languages": ["en"],
            "color_theme": "agrishield-default",
            "navbar_theme": "farmer-dynamic",
            "created_at": now_utc,
            "last_login": now_utc,
            "last_login_method": "google",
            "crop_history": [],
            "farming_practices": "Conventional",
            "farm_profile_completed": False,
            "notification_settings": {},
            "password_hash": ""
        }
        res = await db.users.insert_one(user_doc)
        user_doc["_id"] = res.inserted_id
        user = user_doc
        log_security_event("GOOGLE_USER_REGISTERED", {"email": user_email, "role": chosen_role}, client_ip=client_ip)
    else:
        # Update existing user
        update_fields = {
            "last_login": now_utc,
            "last_login_method": "google"
        }
        if payload.google_id and not user.get("google_id"):
            update_fields["google_id"] = payload.google_id
        if payload.photo_url and not user.get("photo_url"):
            update_fields["photo_url"] = payload.photo_url
        if not user.get("auth_provider"):
            update_fields["auth_provider"] = "google"
        
        await db.users.update_one({"_id": user["_id"]}, {"$set": update_fields})
        user.update(update_fields)

    user_role = user.get("role", "farmer")
    user_id_str = str(user["_id"])

    # Issue JWT tokens
    access_token = create_access_token(subject=user_id_str, role=user_role)
    refresh_token = create_refresh_token(subject=user_id_str)

    user["id"] = user_id_str
    user["_id"] = user_id_str
    user["name"] = str(user.get("name") or user.get("full_name") or "Farmer")
    user.setdefault("role", user_role)
    user.setdefault("farm_location", None)
    user.setdefault("preferred_language", "en")
    if not user.get("preferred_languages"):
        uplang = user.get("preferred_language") or "en"
        user["preferred_languages"] = ["en"] if uplang == "en" else ["en", uplang]
    user.setdefault("farmer_mode", False)
    user.setdefault("color_theme", "agrishield-default")
    user.setdefault("navbar_theme", "farmer-dynamic")
    user.setdefault("crop_history", [])
    user.setdefault("farming_practices", "Conventional")
    user.setdefault("farm_profile_completed", False)
    user.setdefault("notification_settings", {})

    active_fid = user.get("active_farm_id")
    user["active_farm_id"] = str(active_fid) if active_fid else None

    log_security_event("GOOGLE_LOGIN_SUCCESS", {"user_id": user_id_str, "email": user_email}, client_ip=client_ip)
    await record_user_activity(db, user_id_str, user_email, user_role, "login", req, "google")

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user=user
    )


class ForgotPasswordCheckRequest(BaseModel):
    identifier: str
    verify_phone: Optional[str] = None
    contact_phone: Optional[str] = None
    bot_trap: Optional[str] = None


class ForgotPasswordRequest(BaseModel):
    identifier: str
    contact_phone: Optional[str] = None
    notes: Optional[str] = None
    new_password: Optional[str] = None
    bot_trap: Optional[str] = None


class ResetPasswordConfirmRequest(BaseModel):
    token: str
    new_password: str


def _assess_reset_risk(matched_user: dict, submitted_phone: str, notes: str) -> tuple[Dict[str, Any], Dict[str, Any]]:
    """Compute deterministic profile verification signals and advisory risk score for Admin review."""
    reg_phone_raw = str(matched_user.get("phone") or matched_user.get("mobile") or "").strip()
    reg_digits = _last_10_digits(reg_phone_raw)
    sub_digits = _last_10_digits(submitted_phone)

    if reg_digits and sub_digits:
        phone_match: Optional[bool] = (reg_digits == sub_digits)
    else:
        phone_match = None

    location_str = str(matched_user.get("farm_location") or matched_user.get("district") or matched_user.get("location") or "").strip().lower()
    notes_lower = (notes or "").strip().lower()
    if location_str and notes_lower:
        tokens = [w for w in re.split(r"[\s,/-]+", location_str) if len(w) >= 3]
        location_match: Optional[bool] = any(t in notes_lower for t in tokens) if tokens else None
    else:
        location_match = None

    has_email = is_deliverable_email(str(matched_user.get("email") or ""))

    if phone_match is True:
        risk = {
            "level": "low",
            "score": 92,
            "summary": "Phone number matches registered account profile.",
            "recommended_action": "Verified phone match — safe to approve after quick review.",
        }
    elif phone_match is False:
        risk = {
            "level": "high",
            "score": 25,
            "summary": "Submitted mobile number differs from registered profile phone.",
            "recommended_action": "Call or WhatsApp the registered phone before approving.",
        }
    elif location_match is True:
        risk = {
            "level": "medium",
            "score": 72,
            "summary": "No registered phone to compare, but farm location notes match profile.",
            "recommended_action": "Confirm via WhatsApp/Call if phone provided before approving.",
        }
    else:
        risk = {
            "level": "medium",
            "score": 50,
            "summary": "Account has no matching phone or location hint on file.",
            "recommended_action": "Verify farmer identity via phone or email before approving.",
        }

    signals = {
        "phone_match": phone_match,
        "location_match": location_match,
        "has_deliverable_email": has_email,
        "submitted_phone": submitted_phone,
        "registered_phone": reg_phone_raw,
    }
    return signals, risk


async def _find_user_for_password_reset(db, identifier: str) -> Optional[dict]:
    """Match registered account by email, derived @agrishield email, username, name, full_name, or 10-digit phone."""
    lookup_key = identifier.lower()
    email_guess = lookup_key if "@" in lookup_key else f"{lookup_key}@agrishield.com"

    # First attempt exact/indexed fields (also compatible with unit-test MockDatabase)
    matched = await db.users.find_one({
        "$or": _build_account_lookup_queries(identifier, include_regex_fallback=False)
    })
    if matched:
        return matched

    # Case-insensitive MongoDB fallback for mixed-case names/emails
    safe_id = re.escape(identifier)
    safe_lower = re.escape(lookup_key)
    safe_guess = re.escape(email_guess)
    return await db.users.find_one({
        "$or": [
            {"email": {"$regex": f"^{safe_lower}$", "$options": "i"}},
            {"email": {"$regex": f"^{safe_guess}$", "$options": "i"}},
            {"username": {"$regex": f"^{safe_lower}$", "$options": "i"}},
            {"name": {"$regex": f"^{safe_id}$", "$options": "i"}},
            {"full_name": {"$regex": f"^{safe_id}$", "$options": "i"}},
        ]
    })


@router.post("/forgot-password/check", dependencies=[Depends(rate_limit(AUTH_LIMIT, 60))])
async def check_forgot_password_account(
    payload: ForgotPasswordCheckRequest,
    req: Request,
    db = Depends(get_database),
):
    """
    Two-factor account lookup check before entering desired new password.
    Verifies username/email + registered phone together to avoid open username enumeration.
    """
    client_ip = req.client.host if req.client else "127.0.0.1"
    if not validate_bot_trap(payload.model_dump(), client_ip):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Automated submission blocked by security defense.",
        )

    identifier = (payload.identifier or "").strip()
    if len(identifier) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter your username or email.",
        )

    matched_user = await _find_user_for_password_reset(db, identifier)
    sub_digits = _last_10_digits(payload.contact_phone or payload.verify_phone or "")
    verified = False
    if matched_user:
        reg_digits = _last_10_digits(str(matched_user.get("phone") or matched_user.get("mobile") or ""))
        if reg_digits and sub_digits and reg_digits == sub_digits:
            verified = True

    if verified:
        display = matched_user.get("name") or matched_user.get("username") or identifier
        has_email = is_deliverable_email(str(matched_user.get("email") or ""))
        return {
            "verified": True,
            "review_mode": False,
            "display_name": display,
            "has_deliverable_email": has_email,
            "message": "Account identity verified. Enter your desired new password below for Admin approval or email link confirmation.",
        }

    # Neutral non-enumerating response: allows continuing to Step 2 under manual Admin review
    return {
        "verified": False,
        "review_mode": True,
        "display_name": None,
        "has_deliverable_email": False,
        "message": "Continue below to choose your new password and submit a verification request to AgriShield Admin.",
    }


@router.post("/forgot-password", dependencies=[Depends(rate_limit(AUTH_LIMIT, 60))])
async def request_password_reset(
    payload: ForgotPasswordRequest,
    req: Request,
    db = Depends(get_database)
):
    """Non-enumerating password reset request: stores pending hashed password if supplied, logs Admin Helpdesk ticket, and dispatches Resend link when deliverable email exists."""
    client_ip = req.client.host if req.client else "127.0.0.1"
    if not validate_bot_trap(payload.model_dump(), client_ip):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Automated submission blocked by security defense."
        )

    identifier = (payload.identifier or "").strip()
    if len(identifier) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid username or email."
        )

    pending_pwd_hash = None
    if payload.new_password is not None and payload.new_password != "":
        is_valid, msg = validate_password_strength(payload.new_password)
        if not is_valid:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)
        pending_pwd_hash = hash_password(payload.new_password)

    lookup_key = identifier.lower()
    email_guess = lookup_key if "@" in lookup_key else f"{lookup_key}@agrishield.com"
    matched_user = await _find_user_for_password_reset(db, identifier)

    now_utc = datetime.now(timezone.utc)
    if matched_user:
        user_id_str = str(matched_user["_id"])
        user_display = matched_user.get("name") or matched_user.get("full_name") or matched_user.get("username") or identifier
        user_email = matched_user.get("email") or email_guess
        submitted_phone = (payload.contact_phone or "").strip()
        farmer_phone = submitted_phone or str(matched_user.get("phone") or matched_user.get("mobile") or "").strip()
        ticket_num = f"PWD-{secrets.randbelow(9000) + 1000}"
        verification_signals, ai_risk_triage = _assess_reset_risk(matched_user, submitted_phone, payload.notes or "")

        ticket_doc = {
            "ticket_number": ticket_num,
            "user_id": user_id_str,
            "farmer_name": user_display,
            "farmer_email": user_email,
            "user_role": matched_user.get("role", "farmer"),
            "phone": farmer_phone,
            "contact_phone": farmer_phone,
            "category": "account_profile",
            "is_password_reset": True,
            "has_pending_password": bool(pending_pwd_hash),
            "pending_password_hash": pending_pwd_hash,
            "approval_status": "pending_admin" if pending_pwd_hash else "pending_reset",
            "verification_signals": verification_signals,
            "ai_risk_triage": ai_risk_triage,
            "reset_requested_identifier": identifier,
            "priority": "high",
            "status": "open",
            "subject": "Password Reset Request",
            "description": (
                f"Self-service password reset requested using '{identifier}' "
                f"(Account: {user_email}). "
                f"{'Farmer submitted a chosen new password awaiting Admin approval.' if pending_pwd_hash else 'Requesting Admin password assistance.'} "
                f"Notes: {(payload.notes or 'None').strip()}"
            ),
            "language": matched_user.get("preferred_language", "en"),
            "created_at": now_utc,
            "updated_at": now_utc,
        }
        await db.support_tickets.insert_one(ticket_doc)

        # Alert active administrators via in-app notification bell without blocking response
        try:
            admin_cursor = db.users.find({"role": "admin"}, {"_id": 1})
            admin_docs = await admin_cursor.to_list(20)
            for adm in admin_docs:
                adm_id = str(adm.get("_id") or "")
                if adm_id:
                    await db.notifications.insert_one({
                        "user_id": adm_id,
                        "category": "support_tickets",
                        "type": "info",
                        "priority": "high",
                        "title": f"Password Reset Request ({ticket_num})",
                        "message": f"{user_display} ({user_email}) requested a password reset. Open Helpdesk to reset or verify.",
                        "read": False,
                        "created_at": now_utc,
                    })
        except Exception:
            pass

        # Option B: Dispatch signed self-service reset link via Resend/SMTP for real external email addresses
        if is_deliverable_email(user_email):
            pwd_hash = str(matched_user.get("password_hash") or "")
            pwd_fp = hashlib.sha256(pwd_hash.encode("utf-8")).hexdigest()[:16]
            reset_token = create_password_reset_token(user_id_str, pwd_fp, expires_minutes=15)
            frontend_base = (os.environ.get("FRONTEND_APP_URL") or settings.FRONTEND_APP_URL or "https://agrishield-crop-system-rust.vercel.app").rstrip("/")
            reset_url = f"{frontend_base}/reset-password?token={reset_token}"
            subj, html_b, text_b = build_password_reset_link_email(user_display, reset_url)
            email_res = await send_email(user_email, subj, html_b, text_b)
            log_security_event(
                "PASSWORD_RESET_EMAIL_DISPATCHED",
                {"user_id": user_id_str, "sent": email_res.get("sent"), "provider": email_res.get("provider")},
                client_ip=client_ip,
            )

    log_security_event("PASSWORD_RESET_REQUESTED", {"identifier": lookup_key, "matched": bool(matched_user)}, client_ip=client_ip)
    return {
        "status": "accepted",
        "approval_required": bool(pending_pwd_hash),
        "message": (
            "If an account matches those details, your new password has been encrypted and sent to AgriShield Admin for approval."
            if pending_pwd_hash
            else "If an account matches those details, a password-reset link or support ticket has been processed for your account."
        ),
    }


@router.post("/reset-password-confirm", dependencies=[Depends(rate_limit(AUTH_LIMIT, 60))])
async def confirm_password_reset(
    payload: ResetPasswordConfirmRequest,
    req: Request,
    db = Depends(get_database),
):
    """Consume a signed 15-minute password reset link and update the user's password."""
    client_ip = req.client.host if req.client else "127.0.0.1"
    decoded = await decode_password_reset_token((payload.token or "").strip())
    if not decoded:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset link is invalid or has expired. Please request a new password reset."
        )

    is_valid, msg = validate_password_strength(payload.new_password)
    if not is_valid:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    user_id_str = decoded.get("sub")
    token_fp = decoded.get("pwd_fp", "")
    try:
        user_obj_id = ObjectId(user_id_str)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset token subject.")

    user = await db.users.find_one({"_id": user_obj_id})
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account no longer exists.")

    current_fp = hashlib.sha256(str(user.get("password_hash") or "").encode("utf-8")).hexdigest()[:16]
    if token_fp != current_fp:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset link has already been used. Please request a fresh one if needed."
        )

    now_utc = datetime.now(timezone.utc)
    new_hash = hash_password(payload.new_password)
    await db.users.update_one(
        {"_id": user_obj_id},
        {"$set": {
            "password_hash": new_hash,
            "password_history": [new_hash],
            "failed_login_attempts": 0,
            "account_locked_until": None,
            "must_change_password": False,
            "updated_at": now_utc,
        }},
    )
    await revoke_token(payload.token.strip())

    # Resolve open password reset tickets for this user automatically
    await resolve_password_reset_tickets(
        db,
        user_id_str,
        "Resolved via verified self-service email reset link.",
    )

    log_security_event("SELF_PASSWORD_RESET_COMPLETED", {"user_id": user_id_str}, client_ip=client_ip)
    return {
        "status": "ok",
        "message": "Your password has been updated successfully. You can now sign in."
    }


