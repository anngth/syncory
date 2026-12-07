# Docker

## Development services

```bash
docker-compose up -d mongodb redis
docker-compose ps
```

Services: MongoDB `27017`, Redis `6379` (password `redis123`), published on `127.0.0.1` only. Volumes persist data.

## Full stack

`docker-compose.yml` also defines development `backend` and `frontend` services (watch mode, source mounted).

`docker-compose.prod.yml` is a separate, self-contained production stack (nginx + frontend + backend + MongoDB + Redis, only nginx published): see [production.md](./production.md).

## Build images

```bash
docker build --target production -t syncory-backend ./backend
docker build --target production --build-arg NEXT_PUBLIC_API_URL=https://app.example.com \
  --build-arg NEXT_PUBLIC_WS_URL=https://app.example.com --build-arg NEXT_PUBLIC_APP_URL=https://app.example.com \
  -t syncory-frontend ./frontend
```

## Env

Mount `backend/.env` or use Compose `environment`. See [configuration.md](../configuration.md).

Production: [production.md](./production.md).
