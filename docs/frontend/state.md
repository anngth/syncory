# Frontend State

## Zustand stores

| Store | File | Responsibility |
|-------|------|----------------|
| `useAuthStore` | `stores/auth-store.ts` | login, register, logout, `fetchUser`, tokens + `socketClient.connect` |
| `useWorkspaceStore` | `stores/workspace-store.ts` | workspaces list, current workspace |
| `useMessageStore` | `stores/message-store.ts` | messages per channel |

## React Query

`components/providers.tsx` wraps the app with `QueryClientProvider` (`staleTime: 60s`). Use for server state when building pages; stores handle auth/session today.

## Persistence

Tokens: `localStorage` (`accessToken`, `refreshToken`, `userId`). Managed by `api-client.ts`.

## Related

[Clients](./clients.md)
