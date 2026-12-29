"""Auth dependency for stratif.io Analytics.

OSS mode: optionally verify API key header.
SaaS override: replace get_current_user via app.dependency_overrides with a JWT verifier.
"""

import secrets

from fastapi import HTTPException, Request, Security, status
from fastapi.security import APIKeyHeader

from services.analytics.config import settings
from services.analytics.product_db.deps import DBSession

# It checks nothing: the reference then says that a program has to send a key.
KEY_WHEN_ASKED = (
    [Security(APIKeyHeader(name="X-API-Key", auto_error=False))]
    if settings.auth_enabled
    else []
)


async def get_current_user(
    request: Request,
    session: DBSession,  # unused in OSS path; available for SaaS JWT lookup via dependency_overrides
) -> None:
    """OSS: verify X-API-Key header when auth_enabled=True. No-op otherwise."""
    if not settings.auth_enabled:
        return
    api_key = request.headers.get("X-API-Key", "")
    if not secrets.compare_digest(api_key, settings.api_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key",
        )
