# ================================================================
# JFT API
# Description: FastAPI backend for the JFT application.
# Author: Jerry
# License: MIT
# ================================================================

# app/cache.py

from cachetools import TTLCache

# ---------------------------------------------------------------------------
# Cache configuration
# ---------------------------------------------------------------------------
# maxsize  – maximum number of distinct cache entries before LRU eviction.
# ttl      – seconds before a cached entry automatically expires.
#
# Cache keys used across the application
# ---------------------------------------------------------------------------

_cache: TTLCache = TTLCache(maxsize=256, ttl=60)


def cache_get(key: str):
    """Return cached value for key, or None if missing / expired."""

    return _cache.get(key)


def cache_set(key: str, value) -> None:
    """Store value in cache under key."""

    _cache[key] = value


def cache_invalidate(*keys: str) -> None:
    """Remove one or more specific keys from the cache."""

    for key in keys:
        _cache.pop(key, None)


def cache_invalidate_prefix(prefix: str | None = None) -> None:
    """Remove all cache entries whose key starts with prefix."""

    for key in list(_cache.keys()):
        if prefix and key.startswith(prefix):
            # If prefix provided and key matches, invalidate it
            _cache.pop(key, None)

        else:
            # If no prefix provided, invalidate all entries
            _cache.pop(key, None)


def cache_clear_all() -> None:
    """Remove all entries from the cache."""

    _cache.clear()

