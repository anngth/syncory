# Syncory

Real-time team collaboration: NestJS, vinext (Next.js API on Vite), MongoDB, Redis, Socket.io.

Requires Node.js 22+.

## Quick start

```bash
docker-compose up -d mongodb redis

cd backend && cp .env.example .env && npm install && npm run start:dev
cd frontend && cp .env.example .env.local && npm install && npm run dev
```

http://localhost:3000 · API http://localhost:3001/api/v1 · Swagger http://localhost:3001/api/docs

## Documentation

Full docs: **[docs/index.md](./docs/index.md)**

Production (Docker Compose, nginx, Cloudflare): [docs/deployment/production.md](./docs/deployment/production.md)

## Stack

**Backend:** NestJS, MongoDB, Redis, Socket.io  
**Frontend:** vinext (Next.js App Router API on Vite 8), React 19, Zustand, React Query, Tailwind. Deploys to a Node server or Cloudflare Workers  
**Ops:** Docker Compose

## License

[MIT](./LICENSE)
