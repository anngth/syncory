# Redis

Used for caching, presence sets, typing state, and optional pub/sub scaling.

## Config

```env
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=redis123
```

Docker: `docker-compose.yml` service `redis`.

## Services

| Service | Role |
|---------|------|
| `RedisService` | ioredis connection |
| `CacheService` | get/set, TTL, compression, key helpers (`getOnlineUsersKey`, etc.) |

## Key patterns (examples)

- Online users per workspace
- User presence TTL (~5 min)
- Channel/message cache invalidation on writes

## CLI

```bash
redis-cli -h localhost -p 6379 -a redis123 ping
redis-cli -a redis123 FLUSHDB   # dev only
```

Compression: [cache-compression](../features/cache-compression.md).
