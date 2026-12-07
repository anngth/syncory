# Frontend Clients

## REST (`lib/api-client.ts`)

- Base URL: `NEXT_PUBLIC_API_URL` (host only, e.g. `http://localhost:3001`)
- Paths: `/api/v1/...`
- Auto-attaches `Authorization` bearer
- On `401`: refresh via `POST /api/v1/auth/refresh` with `userId` + `refreshToken`, then retry once

Exported singleton: `apiClient`.

## WebSocket (`lib/socket-client.ts`)

Connect after login:

```typescript
socketClient.connect(accessToken);
socketClient.joinChannel(channelId);
socketClient.onNewMessage((msg) => { /* ... */ });
```

| Socket | Methods |
|--------|---------|
| Chat | `joinChannel`, `leaveChannel`, `sendMessage`, `editMessage`, `deleteMessage`, `addReaction`, `removeReaction` |
| Presence | `joinWorkspace`, `leaveWorkspace`, `updateStatus` |
| Typing | `startTyping`, `stopTyping` |

Disconnect on logout: `socketClient.disconnect()`.

## API reference

[REST](../api/rest.md) · [WebSocket](../api/websocket.md)
