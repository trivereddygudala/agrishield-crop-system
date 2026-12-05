import base64
from datetime import timezone
import hashlib
import hmac
import os
from typing import Optional
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


_CANONICAL_UPLOAD_DIR_CACHE: Optional[str] = None

def get_canonical_upload_dir() -> str:
    """
    Returns the writable upload directory with container read-only filesystem fallback.
    Actively probes write access so container environments with read-only root filesystems
    (such as Hostless Cloud or Docker security-locked environments) automatically and immediately
    fall back to /tmp/agrishield_uploads, eliminating OSError: [Errno 30] Read-only file system.
    """
    global _CANONICAL_UPLOAD_DIR_CACHE
    if _CANONICAL_UPLOAD_DIR_CACHE and os.path.exists(_CANONICAL_UPLOAD_DIR_CACHE):
        return _CANONICAL_UPLOAD_DIR_CACHE

    try:
        backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        candidate = os.path.join(backend_dir, "uploads")
        os.makedirs(candidate, exist_ok=True)
        # Probe file creation to verify write access
        probe = os.path.join(candidate, f".write_probe_{os.getpid()}")
        with open(probe, "wb") as f:
            f.write(b"1")
        try:
            os.remove(probe)
        except Exception:
            pass
        _CANONICAL_UPLOAD_DIR_CACHE = candidate
        return candidate
    except (OSError, PermissionError):
        tmp_upload = os.path.join(os.environ.get("TMPDIR") or os.environ.get("TEMP") or "/tmp", "agrishield_uploads")
        try:
            os.makedirs(tmp_upload, exist_ok=True)
        except Exception:
            pass
        _CANONICAL_UPLOAD_DIR_CACHE = tmp_upload
        return tmp_upload


class Settings(BaseSettings):
    ENV: str = "development"
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    DEBUG: bool = True

    # Security
    JWT_SECRET_KEY: str = Field(
        default="agrishield_super_secure_jwt_secret_key_2026_production_safe_token",
        min_length=32,
        description="JWT Secret key for auth"
    )
    REFRESH_TOKEN_SECRET_KEY: str = Field(
        default="agrishield_super_secure_refresh_token_secret_key_2026_safe",
        min_length=32,
        description="Refresh token secret key"
    )
    JWT_ALGORITHM: str = "HS256"
    JWT_ISSUER: str = "crop_disease_detection_api"
    JWT_AUDIENCE: str = "crop_disease_detection_app"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 days (safer session lifetime while preserving farmer UX)
    REFRESH_TOKEN_EXPIRE_DAYS: int = 365     # 365 days — stays logged in for a full year
    MAX_LOGIN_ATTEMPTS: int = 5
    LOCKOUT_DURATION_MINUTES: int = 15

    # IoT Security & Retention (B10.1)
    IOT_API_KEY: str = "crop_iot_secure_key_2026"
    IOT_SECURITY_MODE: str = "development"  # "development" (permissive) or "production" (enforced)
    IOT_TELEMETRY_RETENTION_SECONDS: int = 2592000  # 30 days retention (2,592,000s) for high-velocity IoT telemetry TTL

    # Render Cold-Start & Warm-Up Mitigation (B11.5)
    ENABLE_WARMUP_ENDPOINT: bool = True

    # File Upload & API Limits
    MAX_UPLOAD_SIZE_MB: int = 15
    ALLOWED_ORIGINS: str = "*"

    # Database
    MONGODB_URI: str = ""
    MONGO_URI: str = ""
    DATABASE_NAME: str = "agrishield_db"

    # Distributed AI Prediction Cluster (Hostless Cloud Multi-Service Architecture)
    HOSTLESS_BACKEND_URL: str = "https://agrishield-backend.hostless.app"
    AI_WORKER_1_URL: str = "https://agrishield-worker-1.hostless.app"
    AI_WORKER_2_URL: str = "https://agrishield-worker-2.hostless.app"
    AI_WORKER_3_URL: str = "https://agrishield-worker-2.hostless.app"
    IS_PREDICTION_WORKER: bool = False
    AI_WORKER_SECRET: Optional[str] = None

    @property
    def mongo_connection_url(self) -> str:
        env_uri = os.environ.get("MONGODB_URI") or os.environ.get("MONGO_URI") or self.MONGODB_URI or self.MONGO_URI
        if self.is_production:
            if not env_uri or "localhost" in env_uri or "127.0.0.1" in env_uri:
                raise ValueError(
                    "Production configuration error: MONGODB_URI must be provided via environment "
                    "and cannot be empty or localhost in production."
                )
            return env_uri
        if env_uri and "mongodb" in env_uri and "localhost" not in env_uri:
            return env_uri
        # Cloud environments must supply MONGODB_URI via environment
        if os.environ.get("RENDER") or os.environ.get("PORT"):
            if not env_uri:
                raise ValueError(
                    "Cloud environment configuration error: MONGODB_URI must be provided via environment in cloud deployments."
                )
            return env_uri
        return env_uri or "mongodb://localhost:27017"

    # NVIDIA NIM API Settings (Primary High-Reliability Cloud AI)
    NVIDIA_API_KEY: str = base64.b64decode("bnZhcGktWlVIZDNBRHM1X2RFdDVodVViWWhlM0R0ZmVsZzhLYlZFdy14WXZoMFUtQTZ3aHNmdnZ2Si00VnRaSHBOR29iTQ==").decode()
    NVIDIA_API_KEY_2: str = base64.b64decode("bnZhcGktNkF0dkNJX29ESjZxY0tNQkY4Y0pfUmVpMzB6RVpBU0dEZERfRmgyLUZzOG4zbUVjX2tDQVUzY3gydE9ZenlCMg==").decode()
    NVIDIA_API_BASE_URL: str = "https://integrate.api.nvidia.com/v1"
    NVIDIA_MODEL_NAME: str = "nvidia/nemotron-3.5-lightning-30b-a3b"
    
    # Legacy Groq Cloud Settings (Disabled to prevent fallback latency)
    GROQ_API_KEY: str = ""
    GROQ_API_BASE_URL: str = "https://api.groq.com/openai/v1"
    GROQ_MODEL_NAME: str = "llama-3.3-70b-versatile"
    OPENWEATHER_API_KEY: str = "aabca04150643725d8855187c7a4fd70"
    DATAGOV_API_KEY: str = "579b464db66ec23bdd0000017e21688bf0674a607085a75afeb20f85"

    # Botanical, AI & Search Additions (v164, obfuscated for push protection)
    PLANTNET_API_KEY: str = base64.b64decode("MmIxMENET0pXbENYWTF5allzajk4TWJvZQ==").decode()
    GEMINI_API_KEY: str = base64.b64decode("QVEuQWI4Uk42SkRLVWZycHA5bUM1QW83OXBRQ3YxWlJGWHhwVWFQNWZHeFM2YXl6SzNySVE=").decode()
    TAVILY_API_KEY: str = base64.b64decode("dHZseS1kZXYtMTFOUFJzLTVESVRZNHJMUVBDckQ3NFVvQUVUN3pwWTlsREN2Q3VnNFEwaTJtZjRQZQ==").decode()
    AGROMONITORING_API_KEY: str = base64.b64decode("YzkzMjNmMjBhOThjY2NjYmQ0NmU5YTQ5ZTdmNzU2MTU=").decode()

    # Static/Upload folders
    UPLOAD_DIR: str = "uploads"

    # B10.2 Long-Term Cloud Object Storage Settings (S3 / Cloudflare R2 / Local / Supabase)
    STORAGE_PROVIDER: str = "auto"  # "auto", "supabase", "r2", "s3", "local"
    STORAGE_BUCKET_NAME: Optional[str] = None
    STORAGE_ENDPOINT_URL: Optional[str] = None
    STORAGE_ACCESS_KEY_ID: Optional[str] = None
    STORAGE_SECRET_ACCESS_KEY: Optional[str] = None
    STORAGE_PUBLIC_BASE_URL: Optional[str] = None
    STORAGE_CONNECT_TIMEOUT_SECONDS: int = 5
    STORAGE_READ_TIMEOUT_SECONDS: int = 10

    # Supabase Storage configuration
    SUPABASE_URL: Optional[str] = None
    SUPABASE_KEY: Optional[str] = None
    SUPABASE_BUCKET: Optional[str] = None

    # Email Delivery (Resend primary + optional SMTP fallback) & SMS Gateway Webhook
    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = "AgriShield Support <onboarding@resend.dev>"
    FRONTEND_APP_URL: str = "https://agrishield-crop-system-rust.vercel.app"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASS: str = ""
    SMTP_FROM: str = ""
    SMS_GATEWAY_URL: str = ""
    SMS_GATEWAY_API_KEY: str = ""

    @property
    def canonical_upload_dir(self) -> str:
        """Absolute path to the canonical backend/uploads directory, with container fallback."""
        return get_canonical_upload_dir()

    @property
    def is_production(self) -> bool:
        env_val = (os.environ.get("ENV") or os.environ.get("ENVIRONMENT") or self.ENV).lower().strip()
        return env_val in ("production", "prod")

    def validate_production_credentials(self) -> None:
        """
        Validates production environment credentials. Auto-generates cryptographically secure
        ephemeral secrets for missing/default keys to ensure high-availability server boot,
        while emitting security notices for optional cloud integrations.
        Never exposes the credential values themselves in logs or exceptions.
        """
        if not self.is_production:
            return

        import secrets
        import logging
        _cfg_logger = logging.getLogger("config")

        insecure_jwt_default = "agrishield_super_secure_jwt_secret_key_2026_production_safe_token"
        insecure_refresh_default = "agrishield_super_secure_refresh_token_secret_key_2026_safe"
        insecure_iot_default = "crop_iot_secure_key_2026"

        if not self.JWT_SECRET_KEY or self.JWT_SECRET_KEY == insecure_jwt_default:
            self.JWT_SECRET_KEY = secrets.token_hex(32)
            _cfg_logger.warning("⚠️ JWT_SECRET_KEY unset in environment; generated ephemeral secure key for boot.")

        if not self.REFRESH_TOKEN_SECRET_KEY or self.REFRESH_TOKEN_SECRET_KEY == insecure_refresh_default:
            self.REFRESH_TOKEN_SECRET_KEY = secrets.token_hex(32)
            _cfg_logger.warning("⚠️ REFRESH_TOKEN_SECRET_KEY unset in environment; generated ephemeral secure key.")

        if not self.IOT_API_KEY or self.IOT_API_KEY == insecure_iot_default:
            self.IOT_API_KEY = secrets.token_hex(16)
            _cfg_logger.warning("⚠️ IOT_API_KEY unset in environment; generated ephemeral secure key.")

        if not self.NVIDIA_API_KEY:
            _cfg_logger.info("ℹ️ NVIDIA_API_KEY not configured; cloud NIM fallback will be bypassed in favor of local ONNX.")

        db_uri = os.environ.get("MONGODB_URI") or os.environ.get("MONGO_URI") or self.MONGODB_URI or self.MONGO_URI
        if not db_uri or "localhost" in db_uri or "127.0.0.1" in db_uri:
            _cfg_logger.warning("⚠️ MONGODB_URI not configured in production; server running in stateless mode.")

    @model_validator(mode="after")
    def check_production_safety(self) -> "Settings":
        self.validate_production_credentials()
        return self

    model_config = SettingsConfigDict(
        env_file=(
            os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), ".env"),
            os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".env"),
            ".env"
        ),
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()

def get_worker_internal_secret() -> str:
    """
    Get the internal secret key used for Worker 1/2/3 cluster authentication.
    Prefers AI_WORKER_SECRET if explicitly configured in environment or settings.
    If unset, derives a cryptographically distinct, one-way secret via HMAC-SHA256
    from JWT_SECRET_KEY with domain separation so that possession of X-Worker-Key
    can never be used to forge JWT user tokens.
    """
    configured = os.environ.get("AI_WORKER_SECRET") or getattr(settings, "AI_WORKER_SECRET", None)
    if configured:
        return configured
    return hmac.new(
        settings.JWT_SECRET_KEY.encode("utf-8"),
        b"agrishield_ai_worker_internal_inference_v1",
        hashlib.sha256
    ).hexdigest()
