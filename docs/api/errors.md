# Errors

## Format

```json
{
  "statusCode": 400,
  "message": "Validation failed",
  "error": "Bad Request"
}
```

Validation errors may return `message` as a string array.

## Status codes

| Code | Meaning |
|------|---------|
| 200 / 201 | Success |
| 400 | Invalid input |
| 401 | Missing/invalid/expired token |
| 403 | Forbidden |
| 404 | Not found |
| 409 | Conflict (e.g. duplicate user) |
| 429 | Rate limited |
| 500 | Server error |
| 503 | Not ready (readiness probe) |

## WebSocket

Listen for `error` on the socket with `{ message, code? }`.

## Client handling

Frontend `api-client.ts` retries once after `POST /api/v1/auth/refresh` on `401`, then clears tokens and redirects.
