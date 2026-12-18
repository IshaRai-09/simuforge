from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from fastapi import Header, HTTPException, Request

from . import config, db

GUEST_AI_GENERATION_LIMIT = 2
TOKEN_TTL_DAYS = 7


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("ascii"))


def _jwt_secret() -> bytes:
    if config.JWT_SECRET_ENV:
        return config.JWT_SECRET_ENV.encode("utf-8")
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    secret_file = config.DATA_DIR / ".jwt_secret"
    if secret_file.exists():
        raw = secret_file.read_text(encoding="utf-8").strip()
        if raw:
            return raw.encode("utf-8")
    generated = secrets.token_urlsafe(48)
    secret_file.write_text(generated, encoding="utf-8")
    return generated.encode("utf-8")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 310_000)
    return f"pbkdf2_sha256$310000${_b64u_encode(salt)}${_b64u_encode(digest)}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt_b64, digest_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = _b64u_decode(salt_b64)
        expected = _b64u_decode(digest_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_token(
    *,
    subject: str,
    is_guest: bool,
    email: str | None = None,
    name: str | None = None,
    ip_address: str = "",
) -> tuple[str, str]:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(days=TOKEN_TTL_DAYS)
    jti = f"tok_{uuid4().hex[:16]}"
    header = {"alg": "HS256", "typ": "JWT"}
    payload: dict[str, Any] = {
        "sub": subject,
        "jti": jti,
        "is_guest": is_guest,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    if email:
        payload["email"] = email
    if name:
        payload["name"] = name

    head_b64 = _b64u_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    body_b64 = _b64u_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{head_b64}.{body_b64}".encode("ascii")
    sig = hmac.new(_jwt_secret(), signing_input, hashlib.sha256).digest()
    token = f"{head_b64}.{body_b64}.{_b64u_encode(sig)}"

    db.create_session_record(
        token_id=jti,
        user_id=None if is_guest else subject,
        is_guest=is_guest,
        ip_address=ip_address,
        expires_at=exp.isoformat(),
    )
    return token, jti


def decode_token(token: str) -> dict[str, Any]:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            raise ValueError("Malformed token")
        head_b64, body_b64, sig_b64 = parts
        signing_input = f"{head_b64}.{body_b64}".encode("ascii")
        expected_sig = hmac.new(_jwt_secret(), signing_input, hashlib.sha256).digest()
        actual_sig = _b64u_decode(sig_b64)
        if not hmac.compare_digest(actual_sig, expected_sig):
            raise ValueError("Invalid signature")
        payload = json.loads(_b64u_decode(body_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(datetime.now(timezone.utc).timestamp()):
            raise ValueError("Token expired")
        jti = str(payload.get("jti", ""))
        if not jti or not db.is_session_active(jti):
            raise ValueError("Session revoked")
        return payload
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"Invalid or expired authentication token: {exc}") from exc


@dataclass
class AuthIdentity:
    authenticated: bool
    is_guest: bool
    user_id: str | None
    email: str | None
    name: str | None
    token_id: str | None
    guest_key: str | None
    client_ip: str


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
        return parts[1].strip()
    return None


def get_optional_identity(
    request: Request,
    authorization: str | None = Header(default=None),
) -> AuthIdentity:
    client_ip = request.client.host if request.client else "unknown"
    token = _extract_bearer(authorization)
    if not token:
        return AuthIdentity(
            authenticated=False,
            is_guest=True,
            user_id=None,
            email=None,
            name="Guest",
            token_id=None,
            guest_key=None,
            client_ip=client_ip,
        )
    payload = decode_token(token)
    is_guest = bool(payload.get("is_guest"))
    sub = str(payload.get("sub", ""))
    if is_guest:
        return AuthIdentity(
            authenticated=True,
            is_guest=True,
            user_id=None,
            email=None,
            name="Guest",
            token_id=str(payload.get("jti")),
            guest_key=sub,
            client_ip=client_ip,
        )
    user = db.get_user_by_id(sub)
    if not user:
        raise HTTPException(status_code=401, detail="User account no longer exists.")
    return AuthIdentity(
        authenticated=True,
        is_guest=False,
        user_id=user["id"],
        email=user["email"],
        name=user["name"],
        token_id=str(payload.get("jti")),
        guest_key=None,
        client_ip=client_ip,
    )


def guest_usage_keys(identity: AuthIdentity) -> list[str]:
    keys: list[str] = []
    if identity.guest_key:
        keys.append(identity.guest_key)
    if identity.client_ip:
        keys.append(f"ip:{identity.client_ip}")
    return keys


def enforce_guest_ai_limit(identity: AuthIdentity) -> None:
    if not identity.is_guest:
        return
    keys = guest_usage_keys(identity)
    used = db.get_guest_generations(keys)
    if used >= GUEST_AI_GENERATION_LIMIT:
        raise HTTPException(
            status_code=403,
            detail=(
                f"Guest limit reached ({used}/{GUEST_AI_GENERATION_LIMIT} AI prototype generations used). "
                "Create a free account or sign in to continue generating prototypes."
            ),
        )


def record_guest_ai_generation(identity: AuthIdentity) -> int | None:
    if not identity.is_guest:
        return None
    keys = guest_usage_keys(identity)
    used = db.increment_guest_generations(keys)
    return max(0, GUEST_AI_GENERATION_LIMIT - used)
