# Backend Setup

See [Quickstart](../quickstart.md) for install steps.

```bash
cd backend
cp .env.example .env
npm install
npm run start:dev
```

- API: http://localhost:3001/api/v1
- Swagger: http://localhost:3001/api/docs
- Health: http://localhost:3001/api/v1/health

```bash
npm run build && npm run start:prod
npm run lint          # lint:fix to apply fixes
npm run test
npm run test:e2e
```

Env: [configuration.md](../configuration.md). Issues: [troubleshooting/common.md](../troubleshooting/common.md).
