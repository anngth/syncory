# Architecture

```
Browser ──► vinext frontend (Node or Cloudflare Workers) ──► NestJS /api/v1 ──► MongoDB
                              └──► Socket.io (/chat, /typing, /presence) ──► Redis
```

## Stack

| Layer | Tech |
|-------|------|
| Frontend | vinext (Next.js API on Vite 8), React 19, TypeScript, Tailwind, Zustand, React Query |
| Backend | NestJS, Mongoose, ioredis, Socket.io, JWT |
| Data | MongoDB, Redis |
| Ops | Docker Compose |

## Repo layout

```
syncory/
├── backend/src/     auth, users, workspaces, channels, messages,
│                    files, email, gateway, health, monitoring, common
├── frontend/src/    app/, components/ui/, lib/, stores/, hooks/
└── docs/
```

## URL conventions

| Kind | Pattern | Example |
|------|---------|---------|
| REST | `/api/v1/{resource}` | `/api/v1/workspaces/my` |
| WebSocket | `/{namespace}` | `/chat`, `/typing`, `/presence` |
| Simple liveness | `/health` | No Mongo/Redis check |
| Detailed health | `/api/v1/health` | Mongo + Redis |
| Swagger (non-prod) | `/api/docs` | |

## Security

JWT bearer auth, refresh tokens (hashed at rest), Helmet, CORS, throttling, validation pipe (`whitelist` + `forbidNonWhitelisted`).

## Related

- [Backend structure](./backend/structure.md)
- [Frontend structure](./frontend/structure.md)
