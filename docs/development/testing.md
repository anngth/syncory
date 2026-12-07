# Testing

## Backend

Jest + Supertest (`backend/package.json`):

```bash
cd backend
npm run test           # unit
npm run test:cov
npm run test:e2e       # test/jest-e2e.json
```

E2E specs in `backend/test/`:

- `security.e2e-spec.ts`
- `performance.e2e-spec.ts`

Require MongoDB + Redis (e.g. `docker-compose up -d mongodb redis`).

## Frontend

No test runner configured yet. When added, prefer Vitest + React Testing Library with `npm run test` in `frontend/package.json`.

## Writing tests

- Mock Mongoose models with `getModelToken`
- Use `@Public()` routes or login helper for authenticated e2e
- Keep e2e focused on auth, permissions, rate limits — not every CRUD path
