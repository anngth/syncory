# Frontend Structure

Next.js App Router API, built and served by [vinext](https://vinext.dev) on Vite (no `next` package). Every page is a client component; core logic lives in `lib/` and `stores/`.

Config: `vite.config.ts` (replaces `next.config.js`, holds the `/` → `/auth/login` redirect) and `cloudflare.config.ts` (Workers target only).

```
frontend/src/
├── app/
│   ├── layout.tsx      # Root layout + Providers
│   ├── page.tsx          # Home (redirect, normally handled in vite.config.ts)
│   ├── auth/             # login, register
│   ├── workspaces/       # list + [id] (channels, realtime chat)
│   └── globals.css
├── components/
│   ├── providers.tsx     # React Query + auth bootstrap
│   └── ui/               # button, input, toast, toaster
├── lib/
│   ├── api-client.ts     # REST (/api/v1)
│   ├── socket-client.ts  # chat, typing, presence
│   └── utils.ts
├── stores/
│   ├── auth-store.ts
│   ├── workspace-store.ts
│   └── message-store.ts
└── hooks/
    └── use-toast.ts
```

## Related

- [State](./state.md)
- [Clients](./clients.md)
