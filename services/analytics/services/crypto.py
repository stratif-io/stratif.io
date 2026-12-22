"""Credential encryption/decryption using Fernet symmetric encryption."""

import base64
import hashlib
import json
import os
import secrets
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from services.analytics.config import settings


def _local_key() -> str:
    """The key generated on first use, kept next to the database it protects."""
    if not settings.product_db_url.startswith("sqlite"):
        return ""  # a shared database needs a key shared by every server
    path = settings.data_dir / "encryption.key"
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return path.read_text()
    with os.fdopen(fd, "w") as file:
        file.write(key := secrets.token_urlsafe(32))
    return key


def _get_fernet() -> Fernet:
    """Derive a valid 32-byte Fernet key from the configured encryption_key."""
    key = settings.encryption_key or _local_key()
    if len(key) < 32:
        raise RuntimeError(
            "STRATIFIO_ENCRYPTION_KEY must be set to a 32+ character secret. "
            "Generate one with: openssl rand -base64 32"
        )
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(key.encode()).digest()))


def encrypt_credentials(credentials: dict[str, Any]) -> str:
    """Encrypt a credentials dict to a base64 token string."""
    plaintext = json.dumps(credentials).encode()
    return _get_fernet().encrypt(plaintext).decode()


def decrypt_credentials(token: str) -> dict[str, Any]:
    """Decrypt a credentials token back to a dict. Raises ValueError on failure."""
    try:
        plaintext = _get_fernet().decrypt(token.encode())
        return json.loads(plaintext)
    except (InvalidToken, json.JSONDecodeError) as exc:
        raise ValueError("Failed to decrypt credentials") from exc
