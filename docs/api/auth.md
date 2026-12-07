# Auth API

Base: `/api/v1/auth`

## Register

```http
POST /api/v1/auth/register
Content-Type: application/json

{ "email", "username", "password", "fullName" }
```

→ `201` `{ user, accessToken, refreshToken }`

## Login

```http
POST /api/v1/auth/login
{ "email", "password" }
```

→ `200` `{ user, accessToken, refreshToken }`

## Refresh

```http
POST /api/v1/auth/refresh
{ "userId", "refreshToken" }
```

→ `200` `{ accessToken, refreshToken }`

## Logout

```http
POST /api/v1/auth/logout
Authorization: Bearer <access_token>
```

→ `200` `{ message }`

## Token usage

- Access: `Authorization: Bearer …` on REST; `auth.token` on Socket.io
- Default TTL: 15m access, 7d refresh (`JWT_EXPIRATION`, `JWT_REFRESH_EXPIRATION`)
- Refresh tokens stored hashed — see [token hashing](../features/token-hashing.md)

## Implementation

Guards, rotation: [backend/auth.md](../backend/auth.md)
