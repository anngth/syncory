# Backend Auth

## Flow

Register/login → access + refresh JWT → bearer on REST / `auth.token` on sockets → refresh with `userId` + `refreshToken` → logout invalidates refresh.

## Components

| Piece | Role |
|-------|------|
| `JwtAuthGuard` | Access token on protected REST |
| `JwtRefreshGuard` | Refresh endpoint |
| `JwtStrategy` / `JwtRefreshStrategy` | Passport validation |
| `@Public()` | Skip auth (health, register, login, refresh, metrics) |
| `@CurrentUser()` | Inject `userId` from JWT |

## Token storage

Refresh tokens hashed (SHA-256) before MongoDB — [token hashing](../features/token-hashing.md).

Optional key rotation: [jwt-rotation](../features/jwt-rotation.md) (`JWT_ROTATION_ENABLED`).

## API contract

[api/auth.md](../api/auth.md)
