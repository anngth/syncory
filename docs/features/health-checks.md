# Health Checks

## Endpoints

| URL | Purpose |
|-----|---------|
| `GET /health` | Simple uptime (no DB) — registered in `main.ts` |
| `GET /api/v1/health` | Mongo + Redis + `status`: healthy / degraded / unhealthy |
| `GET /api/v1/health/live` | K8s liveness → `{ status: 'ok' }` |
| `GET /api/v1/health/ready` | K8s readiness → `503` if dependencies down |

All `@Public()`.

## Example

```json
{
  "status": "healthy",
  "timestamp": "2026-06-04T10:00:00.000Z",
  "services": {
    "mongodb": { "status": "up", "responseTime": 5 },
    "redis": { "status": "up", "responseTime": 2 }
  }
}
```

Code: `backend/src/health/`. Monitoring setup: [deployment/monitoring.md](../deployment/monitoring.md).
