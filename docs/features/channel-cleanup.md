# Channel Cleanup

When a channel is deleted, related resources are cleaned up and clients notified.

## Backend

`ChannelsService.delete`:

- Removes channel document and member refs
- Clears related cache keys
- WebSocket: `channelDeleted`, `forcedLeaveChannel` on affected sockets (`ChatGateway`)

## Clients

On `channelDeleted` / `forcedLeaveChannel`, leave the room and update UI (see `socket-client.ts` listeners when wired).

## Direct channels

`GET /api/v1/channels/workspace/:workspaceId/direct/:userId` finds or creates DM channels.
