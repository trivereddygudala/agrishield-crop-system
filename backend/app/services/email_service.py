"""
AgriShield Email & Pluggable SMS Notification Service
Supports Resend HTTP API (primary) with optional SMTP fallback, plus an optional
SMS gateway webhook for self-hosted Android SIM gateways or Indian DLT providers.
"""
import asyncio
import html
import logging
import os
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any, Dict, Optional, Tuple

from bson import ObjectId
import httpx

from backend.app.core.config import settings

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"


def is_deliverable_email(email: str) -> bool:
    """Return True if address looks like a real external email rather than an internal placeholder."""
    clean = (email or "").strip().lower()
    if "@" not in clean:
        return False
    local, _, domain = clean.partition("@")
    if not local or "." not in domain:
        return False
    if domain in ("agrishield.com", "localhost", "example.com") or domain.endswith(".local"):
        return False
    return True


def _get_env(name: str, default: str = "") -> str:
    return (os.environ.get(name) or getattr(settings, name, default) or default).strip()


def _send_smtp_sync(
    host: str,
    port: int,
    user: str,
    password: str,
    sender: str,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
) -> Dict[str, Any]:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender or user
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(host, port, timeout=12) as server:
        server.starttls()
        server.login(user, password)
        server.send_message(msg)
    return {
        "attempted": True,
        "sent": True,
        "provider": "smtp",
        "detail": "Email sent via SMTP.",
    }


async def send_email(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
) -> Dict[str, Any]:
    """
    Dispatch transactional email via Resend API first, falling back cleanly to SMTP if configured.
    Never raises uncaught exceptions so API endpoints remain resilient.
    """
    recipient = (to_email or "").strip()
    if not is_deliverable_email(recipient):
        return {
            "attempted": False,
            "sent": False,
            "provider": None,
            "detail": "Account uses a local/placeholder username address without a deliverable external email.",
        }

    resend_key = _get_env("RESEND_API_KEY")
    resend_from = _get_env("RESEND_FROM_EMAIL", "AgriShield Support <onboarding@resend.dev>")

    resend_result: Dict[str, Any] = {"attempted": False, "sent": False, "provider": None, "detail": "No email provider configured."}

    if resend_key:
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    RESEND_API_URL,
                    headers={
                        "Authorization": f"Bearer {resend_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": resend_from,
                        "to": [recipient],
                        "subject": subject,
                        "html": html_body,
                        "text": text_body,
                    },
                )
            if 200 <= resp.status_code < 300:
                payload = resp.json() if resp.content else {}
                return {
                    "attempted": True,
                    "sent": True,
                    "provider": "resend",
                    "message_id": payload.get("id"),
                    "detail": "Email dispatched successfully via Resend.",
                }
            err_msg = ""
            try:
                err_msg = resp.json().get("message") or resp.text
            except Exception:
                err_msg = resp.text
            logger.warning("Resend API returned HTTP %s: %s", resp.status_code, err_msg)
            resend_result = {
                "attempted": True,
                "sent": False,
                "provider": "resend",
                "status_code": resp.status_code,
                "detail": err_msg or f"Resend returned HTTP {resp.status_code}",
            }
        except Exception as exc:
            logger.warning("Resend dispatch failed: %s", exc)
            resend_result = {
                "attempted": True,
                "sent": False,
                "provider": "resend",
                "detail": str(exc),
            }

    smtp_host = _get_env("SMTP_HOST")
    smtp_user = _get_env("SMTP_USER")
    smtp_pass = _get_env("SMTP_PASS")
    if smtp_host and smtp_user and smtp_pass:
        smtp_port = int(_get_env("SMTP_PORT", "587") or 587)
        smtp_from = _get_env("SMTP_FROM", smtp_user)
        try:
            return await asyncio.to_thread(
                _send_smtp_sync,
                smtp_host,
                smtp_port,
                smtp_user,
                smtp_pass,
                smtp_from,
                recipient,
                subject,
                html_body,
                text_body,
            )
        except Exception as exc:
            logger.warning("SMTP fallback dispatch failed: %s", exc)
            return {
                "attempted": True,
                "sent": False,
                "provider": "smtp",
                "detail": f"Resend fallback failed and SMTP error: {exc}",
            }

    return resend_result


async def send_sms_webhook(phone: str, message: str) -> Dict[str, Any]:
    """Optional SMS notification hook for self-hosted Android SIM gateways or DLT providers."""
    gateway_url = _get_env("SMS_GATEWAY_URL")
    clean_phone = (phone or "").strip()
    if not gateway_url or not clean_phone:
        return {"attempted": False, "sent": False, "detail": "SMS gateway URL or recipient phone not configured."}

    api_key = _get_env("SMS_GATEWAY_API_KEY")
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["x-api-key"] = api_key
        headers["Authorization"] = f"Bearer {api_key}"

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                gateway_url,
                headers=headers,
                json={"recipients": [clean_phone], "to": clean_phone, "message": message},
            )
        if 200 <= resp.status_code < 300:
            return {"attempted": True, "sent": True, "detail": "SMS sent via configured gateway."}
        return {"attempted": True, "sent": False, "status_code": resp.status_code, "detail": resp.text}
    except Exception as exc:
        logger.warning("SMS gateway dispatch error: %s", exc)
        return {"attempted": True, "sent": False, "detail": str(exc)}


def build_password_reset_link_email(user_name: str, reset_url: str) -> Tuple[str, str, str]:
    """Build subject, HTML body, and plain-text body for self-service password reset."""
    safe_name = html.escape(user_name or "Farmer")
    safe_url = html.escape(reset_url, quote=True)
    subject = "Reset Your AgriShield AI Password"
    text_body = (
        f"Hello {user_name or 'Farmer'},\n\n"
        "We received a request to reset your AgriShield AI password.\n"
        f"Open this link within 15 minutes to choose a new password:\n{reset_url}\n\n"
        "If you did not request this, you can safely ignore this message.\n"
        "— AgriShield AI Support"
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:16px;">
      <h2 style="color:#34d399;margin:0 0 12px;">AgriShield AI — Password Reset</h2>
      <p style="font-size:14px;line-height:1.6;color:#cbd5e1;">Hello <strong>{safe_name}</strong>,</p>
      <p style="font-size:14px;line-height:1.6;color:#cbd5e1;">
        We received a password reset request for your AgriShield account. Click the button below within
        <strong>15 minutes</strong> to set a new password:
      </p>
      <p style="margin:24px 0;">
        <a href="{safe_url}" style="display:inline-block;background:#10b981;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:14px;">
          Reset Password
        </a>
      </p>
      <p style="font-size:12px;line-height:1.5;color:#94a3b8;word-break:break-all;">
        If the button does not work, copy this link into your browser:<br/>{safe_url}
      </p>
      <hr style="border:none;border-top:1px solid #1e293b;margin:20px 0;" />
      <p style="font-size:12px;color:#64748b;margin:0;">
        If you did not request a password reset, ignore this email and your password will stay unchanged.
      </p>
    </div>
    """
    return subject, html_body, text_body


def build_admin_reset_notice_email(
    user_name: str,
    login_id: str,
    temp_password: str,
    login_url: str,
) -> Tuple[str, str, str]:
    """Build subject, HTML body, and plain-text body when an Administrator issues a temporary password."""
    safe_name = html.escape(user_name or "Farmer")
    safe_login = html.escape(login_id)
    safe_pwd = html.escape(temp_password)
    safe_url = html.escape(login_url, quote=True)
    subject = "Your AgriShield AI Password Has Been Reset"
    text_body = (
        f"Hello {user_name or 'Farmer'},\n\n"
        "An AgriShield Support Administrator has reset your account password.\n"
        f"Username / Email: {login_id}\n"
        f"Temporary Password: {temp_password}\n\n"
        f"Sign in here: {login_url}\n"
        "After logging in, please change your password from Profile / Settings for security.\n"
        "— AgriShield AI Support"
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:16px;">
      <h2 style="color:#34d399;margin:0 0 12px;">AgriShield AI — Password Reset Complete</h2>
      <p style="font-size:14px;line-height:1.6;color:#cbd5e1;">Hello <strong>{safe_name}</strong>,</p>
      <p style="font-size:14px;line-height:1.6;color:#cbd5e1;">
        Your AgriShield Support request has been resolved. Use these temporary credentials to log back into your account:
      </p>
      <div style="background:#1e293b;border:1px solid #334155;border-radius:12px;padding:14px 16px;margin:16px 0;">
        <p style="margin:4px 0;font-size:13px;color:#cbd5e1;"><strong>Login ID:</strong> {safe_login}</p>
        <p style="margin:4px 0;font-size:13px;color:#34d399;font-family:monospace;"><strong>Temporary Password:</strong> {safe_pwd}</p>
      </div>
      <p style="margin:20px 0;">
        <a href="{safe_url}" style="display:inline-block;background:#10b981;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:14px;">
          Sign In Now
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;margin:0;">
        Please update your password after logging in from Account Settings.
      </p>
    </div>
    """
    return subject, html_body, text_body


def build_reset_approved_email(
    user_name: str,
    login_id: str,
    login_url: str,
) -> Tuple[str, str, str]:
    """Notify user via Resend/SMTP that Admin approved their self-chosen password reset."""
    safe_name = html.escape(user_name or "Farmer")
    safe_login = html.escape(login_id)
    safe_url = html.escape(login_url, quote=True)
    subject = "Your AgriShield AI Password Change Is Approved"
    text_body = (
        f"Hello {user_name or 'Farmer'},\n\n"
        "Good news! An AgriShield Administrator has approved your password reset request.\n"
        f"Username / Login ID: {login_id}\n\n"
        f"You can now sign in at {login_url} using the new password you submitted.\n"
        "— AgriShield AI Support"
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:16px;">
      <h2 style="color:#34d399;margin:0 0 12px;">AgriShield AI — Password Approved</h2>
      <p style="font-size:14px;line-height:1.6;color:#cbd5e1;">Hello <strong>{safe_name}</strong>,</p>
      <p style="font-size:14px;line-height:1.6;color:#cbd5e1;">
        An AgriShield Administrator has approved your password reset request for <strong>{safe_login}</strong>.
        You can now log in immediately using the new password you submitted.
      </p>
      <p style="margin:20px 0;">
        <a href="{safe_url}" style="display:inline-block;background:#10b981;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:14px;">
          Sign In Now
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;margin:0;">
        If you did not request this change, contact AgriShield Support immediately.
      </p>
    </div>
    """
    return subject, html_body, text_body


async def resolve_password_reset_tickets(
    db,
    user_id: str,
    resolution_notes: str,
    ticket_id: Optional[str] = None,
) -> bool:
    """Resolve explicit reset ticket or all open password-reset tickets for a user cleanly."""
    now_utc = datetime.now(timezone.utc)
    update_doc = {
        "$set": {
            "status": "resolved",
            "resolved_at": now_utc,
            "resolution_notes": resolution_notes,
            "updated_at": now_utc,
        }
    }
    resolved = False
    if ticket_id:
        try:
            res = await db.support_tickets.update_one({"_id": ObjectId(ticket_id)}, update_doc)
            if getattr(res, "matched_count", 0):
                resolved = True
        except Exception as exc:
            logger.warning("Explicit reset ticket update failed: %s", exc)

    if not resolved:
        try:
            cursor = db.support_tickets.find({
                "user_id": user_id,
                "subject": "Password Reset Request",
                "status": {"$in": ["open", "in_progress"]},
            })
            docs = await cursor.to_list(50)
            for doc in docs:
                res = await db.support_tickets.update_one({"_id": doc["_id"]}, update_doc)
                if getattr(res, "matched_count", 0):
                    resolved = True
        except Exception as exc:
            logger.warning("Batch password reset ticket resolve skipped: %s", exc)
    return resolved
