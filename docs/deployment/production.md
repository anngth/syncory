# Production

## Checklist

- [ ] Strong `JWT_SECRET`, `JWT_REFRESH_SECRET`, `REDIS_PASSWORD`, Mongo credentials
- [ ] `NODE_ENV=production`
- [ ] `CORS_ORIGIN` = real frontend URL(s), no `*`
- [ ] HTTPS termination (Nginx / load balancer)
- [ ] `TRUST_PROXY` set to the number of proxies in front of the backend (`1` behind nginx), so rate limits see real client IPs
- [ ] MongoDB and Redis not reachable from the internet (the prod compose file never publishes them)
- [ ] `JWT_ROTATION_ENABLED=true` (optional)
- [ ] File provider: S3 or Cloudinary if not local disk
- [ ] Swagger off unless `NODE_ENV=development` or `SWAGGER_ENABLED=true`

## Option 1: Docker Compose (whole stack)

`docker-compose.prod.yml` runs nginx, the frontend (Node target), the backend, MongoDB and Redis. Only nginx is published on the host; everything is served from one origin, `PUBLIC_URL`.

```bash
cp .env.example .env          # fill in PUBLIC_URL and generate every secret
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
docker compose -f docker-compose.prod.yml ps   # backend should become healthy
```

- nginx routes `/` to the frontend and `/api`, `/socket.io`, `/uploads` to the backend ([nginx/nginx.conf](../../nginx/nginx.conf)).
- It listens on plain HTTP (port 80) by default. To terminate TLS in nginx, put `fullchain.pem` and `privkey.pem` in `nginx/ssl/` (git-ignored) and uncomment the HTTPS block in `nginx/nginx.conf`.
- `PUBLIC_URL` is baked into the frontend at build time: rebuild (`--build`) after changing it.
- Uploads (`FILE_UPLOAD_PROVIDER=local`) live in the `uploads_data` volume.

The sections below deploy each part separately instead.

## Backend

```bash
cd backend && npm run build && npm run start:prod
```

Or PM2 / Docker (`docker build --target production -t syncory-backend backend`). Expose port `PORT` (default 3001). Behind a reverse proxy, set `TRUST_PROXY`.

## Frontend

Built with vinext. `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` and `NEXT_PUBLIC_APP_URL` are inlined at build time: set them to the public hosts **before** building, and add the frontend URL to the backend's `CORS_ORIGIN`.

### Option A: Node server (self-hosted / Docker)

```bash
cd frontend && npm run build && PORT=3000 HOST=0.0.0.0 npm start   # node .output/server/index.mjs
```

Docker: `docker build --target production --build-arg NEXT_PUBLIC_API_URL=https://api.example.com --build-arg NEXT_PUBLIC_WS_URL=https://api.example.com --build-arg NEXT_PUBLIC_APP_URL=https://app.example.com -t syncory-frontend frontend`.
The Node target goes through Nitro, so `NITRO_PRESET` (e.g. `vercel`, `netlify`) can retarget the same build to other hosts.

### Option B: Cloudflare Workers

```bash
cd frontend
npx cf auth login                  # or set CLOUDFLARE_API_TOKEN (Edit Cloudflare Workers template)
export CLOUDFLARE_ACCOUNT_ID=...   # or accountId in cloudflare.config.ts
npm run deploy:cloudflare          # builds with DEPLOY_TARGET=cloudflare and deploys
```

Local check before deploying: `npm run build:cloudflare && npm run preview:cloudflare` (runs the Worker in workerd).
The Worker (`syncory-frontend`, see `cloudflare.config.ts`) needs no KV, R2 or Images bindings. The NestJS backend still runs on its own host.

## Reverse proxy

Route `/api` and `/uploads` → backend, `/` → frontend (Node target). WebSocket upgrade for `/socket.io` (namespaces `/chat`, `/typing`, `/presence`). [nginx/nginx.conf](../../nginx/nginx.conf) is a working example. Set the backend's `TRUST_PROXY` to the number of proxies in front of it.

## Backup

MongoDB dumps + Redis AOF (see `docker-compose` volumes). Schedule `mongodump` off-host.

Monitoring: [monitoring.md](./monitoring.md).
