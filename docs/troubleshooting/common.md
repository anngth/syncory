# Troubleshooting

## Services won't start

```bash
docker-compose ps
docker-compose up -d mongodb redis
lsof -ti:3001 | xargs kill -9   # free backend port
```

## MongoDB connection failed

- Check `MONGODB_URI` matches Compose credentials (`admin` / `admin123`, `authSource=admin`)
- `mongosh "$MONGODB_URI" --eval "db.runCommand({ ping: 1 })"`

## Redis connection failed

- `REDIS_PASSWORD` must match Compose (`redis123`)
- `redis-cli -h localhost -p 6379 -a redis123 ping`

## 401 on API

- Token expired → refresh with `userId` + `refreshToken`
- Paths must use `/api/v1/...`
- Clock skew rare; re-login if refresh fails

## WebSocket disconnects

- Pass JWT in `auth: { token }`
- Connect to `NEXT_PUBLIC_WS_URL` + `/chat` (not `/api/v1/chat`)
- Check CORS / proxy WebSocket upgrade in production

## Frontend build (vinext)

```bash
cd frontend
rm -rf .output dist .vinext .cloudflare .next node_modules && npm install
npm run build              # Node target
npm run build:cloudflare   # Cloudflare Workers target
```

- Needs Node.js 22+.
- `Missing @cloudflare/vite-plugin` on `npm run build`: vinext treats a root `cloudflare.config.ts` as a Workers app; the Node target must keep the Nitro plugin in `vite.config.ts`.
- A page that only calls `redirect()` may reach the browser as an empty 200 under vinext + Nitro; put such redirects in `redirects` in `vite.config.ts` instead.

## Backend build

```bash
cd backend && rm -rf dist && npm run build
```

Check `logs/error.log` for runtime errors.

## Health shows degraded

`GET /api/v1/health` — inspect `services.mongodb` / `services.redis`. Readiness: `/api/v1/health/ready`.

## More

- [Configuration](../configuration.md)
- [REST API](../api/rest.md)
