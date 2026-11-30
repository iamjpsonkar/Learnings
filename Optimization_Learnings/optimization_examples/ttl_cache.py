"""A small TTL cache with injectable time for deterministic testing."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from time import monotonic
from typing import Generic, TypeVar


Key = TypeVar("Key")
Value = TypeVar("Value")


@dataclass
class CacheEntry(Generic[Value]):
    value: Value
    expires_at: float


class TTLCache(Generic[Key, Value]):
    def __init__(
        self,
        ttl_seconds: float,
        clock: Callable[[], float] = monotonic,
    ) -> None:
        self.ttl_seconds = ttl_seconds
        self.clock = clock
        self.entries: dict[Key, CacheEntry[Value]] = {}
        self._next_sweep_at = self.clock() + ttl_seconds

    def get_or_load(self, key: Key, loader: Callable[[], Value]) -> Value:
        now = self.clock()
        self._sweep_if_due(now)
        entry = self.entries.get(key)

        if entry is not None and entry.expires_at > now:
            return entry.value

        if entry is not None:
            # Expired on access: drop it now so a failing loader cannot leave it behind.
            del self.entries[key]

        value = loader()
        self.entries[key] = CacheEntry(value, now + self.ttl_seconds)
        return value

    def purge_expired(self, now: float | None = None) -> int:
        """Remove every expired entry and return how many were removed."""
        now = self.clock() if now is None else now
        expired = [k for k, e in self.entries.items() if e.expires_at <= now]
        for k in expired:
            del self.entries[k]
        return len(expired)

    def _sweep_if_due(self, now: float) -> None:
        # Opportunistic full sweep at most once per TTL, so the O(n) cost is amortized.
        if now >= self._next_sweep_at:
            self.purge_expired(now)
            self._next_sweep_at = now + self.ttl_seconds

    def invalidate(self, key: Key) -> None:
        self.entries.pop(key, None)


def demonstration() -> None:
    current_time = [0.0]
    loads = [0]
    cache: TTLCache[str, str] = TTLCache(5, lambda: current_time[0])

    def load_user() -> str:
        loads[0] += 1
        return f"user-version-{loads[0]}"

    assert cache.get_or_load("user:1", load_user) == "user-version-1"
    assert cache.get_or_load("user:1", load_user) == "user-version-1"
    assert loads[0] == 1

    current_time[0] = 6.0
    assert cache.get_or_load("user:1", load_user) == "user-version-2"
    assert loads[0] == 2

    cache.invalidate("user:1")
    assert cache.get_or_load("user:1", load_user) == "user-version-3"
    for i in range(1000):
        cache.get_or_load(f"bulk:{i}", lambda: "x")
    assert len(cache.entries) >= 1000
    current_time[0] += 6.0
    cache.get_or_load("user:2", load_user)  # any access sweeps expired keys
    assert len(cache.entries) == 1, len(cache.entries)

    print("TTL, cache hit, expiry, eviction, and invalidation checks passed")


if __name__ == "__main__":
    demonstration()
