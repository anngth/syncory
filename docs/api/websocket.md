# WebSocket API

Connect with JWT: `auth: { token: '<access_token>' }`  
Base URL: `NEXT_PUBLIC_WS_URL` (e.g. `http://localhost:3001`)

Namespaces are **not** under `/api/v1`.

## Namespaces

| Namespace | Purpose |
|-----------|---------|
| `/chat` | Messages, reactions, channel rooms |
| `/typing` | Typing indicators |
| `/presence` | Online status per workspace |

```typescript
const chat = io(`${baseUrl}/chat`, { auth: { token } });
const typing = io(`${baseUrl}/typing`, { auth: { token } });
const presence = io(`${baseUrl}/presence`, { auth: { token } });
```

## /chat

**Emit:** `joinChannel`, `leaveChannel`, `sendMessage`, `editMessage`, `deleteMessage`, `addReaction`, `removeReaction`

**Listen:** `joinedChannel`, `newMessage`, `messageEdited`, `messageDeleted`, `reactionAdded`, `reactionRemoved`, `userJoined`, `userLeft`, `channelDeleted`, `forcedLeaveChannel`, `error`

`sendMessage` body: `{ channelId, content, parentId?, mentions? }`

## /typing

**Emit:** `joinChannel`, `leaveChannel`, `startTyping`, `stopTyping`, `getTypingUsers`

**Listen:** `userTyping`, `typingUsers`, `error`

## /presence

**Emit:** `joinWorkspace`, `leaveWorkspace`, `updateStatus`, `getOnlineUsers`

**Listen:** `userOnline`, `userOffline`, `statusChanged`, `onlineUsers`, `error`

`updateStatus`: `{ status, statusMessage?, workspaceId }` — `status` uses `UserStatus` enum from backend.

## Errors

`error` event: `{ message, code? }`. Codes include `UNAUTHORIZED`, `FORBIDDEN`, `CHANNEL_NOT_FOUND`, `VALIDATION_ERROR` (see `gateway/enums/ws-error-codes.enum.ts`).

WS events are throttled (see `WsThrottleGuard`).

## Related

- [Backend WebSocket](../backend/websocket.md)
- [Frontend clients](../frontend/clients.md)
