# Monitoring

## Health

- External ping: `GET /api/v1/health` or `GET /health`
- K8s: `/api/v1/health/live`, `/api/v1/health/ready`

Details: [health-checks](../features/health-checks.md).

## Metrics

```bash
curl http://localhost:3001/api/v1/metrics          # Prometheus
curl http://localhost:3001/api/v1/metrics/json   # JSON
```

`MetricsModule` — `MetricsInterceptor` records HTTP stats.

## Logs

Winston → console + `logs/error.log`, `logs/combined.log`.

## PM2 (optional)

```bash
pm2 monit
pm2 logs syncory-backend
```

Docker: `docker-compose logs -f backend`.
