# JWT Rotation

Optional signing-key rotation via `JwtRotationService` (`backend/src/auth/jwt-rotation.service.ts`).

## Enable

```env
JWT_ROTATION_ENABLED=true
JWT_KEYS_FILE_PATH=.jwt-keys.json
```

When disabled (default), app uses `JWT_SECRET` only.

## Behavior

- Keys stored in `JWT_KEYS_FILE_PATH`
- Rotation interval ~30 days; old keys kept for verification during transition
- **Do not commit** `.jwt-keys.json` — add to `.gitignore`

## Auth flow

Rotation integrates with `AuthModule` when enabled. API unchanged: [api/auth.md](../api/auth.md).
