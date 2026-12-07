# Local Development

See [quickstart.md](../quickstart.md).

```bash
docker-compose up -d mongodb redis
cd backend && npm run start:dev    # :3001
cd frontend && npm run dev           # :3000
```

## Debug backend

```bash
npm run start:debug   # attach debugger port 9229
```

## API testing

- Swagger: http://localhost:3001/api/docs
- curl example:

```bash
curl -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"u@example.com","password":"secret"}'
```

## Quality

```bash
cd backend && npm run lint && npm run test
cd frontend && npm run lint && npm run type-check
```

## Redis / DB tools

- MongoDB Compass → `MONGODB_URI`
- `redis-cli -a redis123`

Testing: [testing.md](./testing.md). Issues: [troubleshooting/common.md](../troubleshooting/common.md).
