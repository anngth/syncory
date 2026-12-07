# Token Hashing

Refresh tokens and sensitive tokens are stored as **SHA-256 hashes** in MongoDB, not plaintext.

## Why

DB leak does not expose usable refresh tokens.

## Where

`UsersService` / `AuthService` — hash on save, compare on refresh.

## Client

Browser still holds the raw refresh token in `localStorage`; protect with HTTPS in production and short access-token TTL (`JWT_EXPIRATION`, default `15m`).
