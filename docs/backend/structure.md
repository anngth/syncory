# Backend Structure

```
backend/src/
├── auth/           guards, strategies, JwtRotationService, DTOs
├── users/
├── workspaces/
├── channels/
├── messages/       validators (emoji)
├── files/          local | S3 | Cloudinary
├── email/
├── gateway/        chat, typing, presence gateways; ws-throttle guard
├── health/
├── monitoring/     Prometheus metrics
├── common/         cache, redis, decorators, pagination DTO
├── app.module.ts
└── main.ts         prefix api, version v1, Swagger, /health probe
```

## Module pattern

`schemas/` · `dto/` · `*.controller.ts` · `*.service.ts` · `*.module.ts`

## Related

- [Database](./database.md)
- [REST API](../api/rest.md)
