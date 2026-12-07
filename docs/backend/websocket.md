# Backend WebSocket

## Gateways (`gateway.module.ts`)

| Class | Namespace | File |
|-------|-----------|------|
| `ChatGateway` | `/chat` | `chat.gateway.ts` |
| `TypingGateway` | `/typing` | `typing.gateway.ts` |
| `PresenceGateway` | `/presence` | `presence.gateway.ts` |

Auth: JWT from `handshake.auth.token` or `Authorization` header.

## Guards

`WsThrottleGuard` — rate limits socket events (see `gateway/guards/`).

## Channel rooms

Chat uses Socket.io rooms `channel:{channelId}`. Presence uses `workspace:{workspaceId}`.

## Events

Full list: [api/websocket.md](../api/websocket.md).

## Channel delete

`ChannelsService` can emit `channelDeleted` / `forcedLeaveChannel` via gateway helpers when a channel is removed.
