# REST API

**Base:** `http://localhost:3001/api/v1`  
**Auth:** `Authorization: Bearer <access_token>` (except `@Public` routes)  
**Swagger (dev):** `/api/docs`

## Public

| Method | Path | Notes |
|--------|------|-------|
| GET | `/health` | Mongo + Redis status |
| GET | `/health/live` | Liveness |
| GET | `/health/ready` | Readiness |
| GET | `/metrics` | Prometheus text |
| GET | `/metrics/json` | Metrics JSON |
| POST | `/auth/register` | |
| POST | `/auth/login` | |
| POST | `/auth/refresh` | Body: `userId`, `refreshToken` |

**Outside versioning:** `GET http://localhost:3001/health` — simple `{ status, timestamp, uptime }`.

## Auth

| Method | Path |
|--------|------|
| POST | `/auth/logout` |

See [auth.md](./auth.md).

## Users

| Method | Path |
|--------|------|
| GET | `/users/me` |
| PUT | `/users/me` |
| PUT | `/users/me/status` |
| DELETE | `/users/me` |
| GET | `/users/search?q=` |
| GET | `/users/:id` |

## Workspaces

| Method | Path |
|--------|------|
| POST | `/workspaces` |
| GET | `/workspaces/my` |
| GET | `/workspaces/:id` |
| GET | `/workspaces/slug/:slug` |
| PUT | `/workspaces/:id` |
| DELETE | `/workspaces/:id` |
| POST | `/workspaces/:id/members` |
| DELETE | `/workspaces/:id/members/:userId` |
| PUT | `/workspaces/:id/members/:userId/role` |

## Channels

| Method | Path |
|--------|------|
| POST | `/channels` |
| GET | `/channels/workspace/:workspaceId` |
| GET | `/channels/workspace/:workspaceId/my` |
| GET | `/channels/workspace/:workspaceId/direct/:userId` |
| GET | `/channels/:id` |
| PUT | `/channels/:id` |
| DELETE | `/channels/:id` |
| POST | `/channels/:id/members` |
| DELETE | `/channels/:id/members/:userId` |
| PUT | `/channels/:id/read` |
| PUT | `/channels/:id/archive` |
| PUT | `/channels/:id/unarchive` |

## Messages

| Method | Path |
|--------|------|
| POST | `/messages` |
| GET | `/messages/channel/:channelId` | `?page=&limit=` |
| GET | `/messages/channel/:channelId/pinned` |
| GET | `/messages/thread/:parentId` |
| GET | `/messages/search/:workspaceId` |
| GET | `/messages/:id` |
| PUT | `/messages/:id` |
| DELETE | `/messages/:id` |
| POST | `/messages/:id/reactions` |
| DELETE | `/messages/:id/reactions/:emoji` |
| PUT | `/messages/:id/pin` |

## Files

| Method | Path |
|--------|------|
| POST | `/files/upload` | multipart field `file` |
| POST | `/files/upload-multiple` | field `files` (max 10) |
| DELETE | `/files/:fileId` |

## Pagination

Query: `page` (default 1), `limit` (default 20).

## Rate limiting

Throttler tiers: ~3/s, ~30/min, ~200/15min (see Nest `@Throttle` on routes).

## Related

- [WebSocket](./websocket.md)
- [Errors](./errors.md)
