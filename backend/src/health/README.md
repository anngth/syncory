# Health Check Module

Provides comprehensive health monitoring endpoints for the Syncory backend application.

## Endpoints

### GET /health

Full system health check with detailed service status.

**Response:**

```json
{
  "status": "healthy",
  "timestamp": "2026-06-03T10:30:00.000Z",
  "services": {
    "mongodb": {
      "status": "up",
      "responseTime": 5
    },
    "redis": {
      "status": "up",
      "responseTime": 2
    }
  }
}
```

**Status Values:**

- `healthy` - All services operational
- `degraded` - Some services down but app functional
- `unhealthy` - Critical services down

### GET /health/live

Kubernetes liveness probe. Returns 200 if application is alive.

**Response:**

```json
{
  "status": "ok",
  "timestamp": "2026-06-03T10:30:00.000Z"
}
```

### GET /health/ready

Kubernetes readiness probe. Returns 200 if ready to accept traffic, 503 if not.

**Response:**

```json
{
  "status": "ok",
  "ready": true
}
```

## Usage

### Basic Health Check

```bash
curl http://localhost:3001/health
```

### Kubernetes Configuration

```yaml
livenessProbe:
  httpGet:
    path: /health/live
    port: 3001
  initialDelaySeconds: 30
  periodSeconds: 10

readinessProbe:
  httpGet:
    path: /health/ready
    port: 3001
  initialDelaySeconds: 10
  periodSeconds: 5
```

### Load Balancer

Configure your load balancer to check `/health` endpoint every 30 seconds.

## Implementation

The health module checks:

- **MongoDB**: Connection state and ping response
- **Redis**: Client status and ping response

Each check includes response time measurement for performance monitoring.

## Files

- `health.controller.ts` - HTTP endpoints
- `health.service.ts` - Health check logic
- `health.module.ts` - Module configuration

## Security

All health endpoints are marked with `@Public()` decorator and don't require authentication. This allows monitoring tools and load balancers to check health without credentials.
