# Syncory Documentation

## Getting started

- Install, run, and verify locally — [Quickstart](./quickstart.md)
- Environment variables (backend & frontend) — [Configuration](./configuration.md)
- System overview, stack, and URL conventions — [Architecture](./architecture.md)

## API

- HTTP endpoints reference (`/api/v1`) — [REST](./api/rest.md)
- Socket.io namespaces and events — [WebSocket](./api/websocket.md)
- Register, login, refresh, logout — [Auth](./api/auth.md)
- Error format and status codes — [Errors](./api/errors.md)

## Backend

- Modules and folders — [Structure](./backend/structure.md)
- MongoDB collections and schemas — [Database](./backend/database.md)
- Redis, cache keys, and CLI — [Redis](./backend/redis.md)
- JWT guards, strategies, and token flow — [Auth implementation](./backend/auth.md)
- Chat, typing, and presence gateways — [WebSocket implementation](./backend/websocket.md)

## Frontend

- Current `src/` layout (App Router) — [Structure](./frontend/structure.md)
- Zustand stores and React Query — [State (Zustand)](./frontend/state.md)
- `api-client` and `socket-client` usage — [API & Socket clients](./frontend/clients.md)

## Features

- Health, liveness, and readiness endpoints — [Health checks](./features/health-checks.md)
- Optional signing-key rotation — [JWT rotation](./features/jwt-rotation.md)
- Hashed refresh tokens in DB — [Token hashing](./features/token-hashing.md)
- Compressed Redis cache values — [Cache compression](./features/cache-compression.md)
- Channel delete and WS notifications — [Channel cleanup](./features/channel-cleanup.md)

## Deployment

- Docker Compose and images — [Docker](./deployment/docker.md)
- Production checklist and proxy — [Production](./deployment/production.md)
- Health probes, metrics, and logs — [Monitoring](./deployment/monitoring.md)

## Development

- Daily workflow, debug, and tools — [Local workflow](./development/local.md)
- Jest unit/e2e tests — [Testing](./development/testing.md)

## Troubleshooting

- MongoDB, Redis, auth, WS, and build fixes — [Common issues](./troubleshooting/common.md)
