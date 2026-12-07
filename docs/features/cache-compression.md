# Cache Compression

`CacheService` (`backend/src/common/services/cache.service.ts`) optionally compresses large Redis values to reduce memory.

## When

Applied above a size threshold for cache entries (e.g. message lists, workspace data).

## Config

Uses Node `zlib` — no extra env vars. Redis connection: [backend/redis.md](../backend/redis.md).

## Ops

Monitor memory via Redis `INFO memory` and [metrics](../deployment/monitoring.md) (`/api/v1/metrics`).
