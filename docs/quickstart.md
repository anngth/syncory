# Quickstart

## Prerequisites

- Node.js 18+
- Docker & Docker Compose
- Git

## Setup

```bash
git clone https://github.com/yourusername/syncory.git
cd syncory

docker-compose up -d mongodb redis

cd backend && cp .env.example .env && npm install
cd ../frontend && cp .env.example .env.local && npm install
```

## Run

```bash
# Terminal 1
cd backend && npm run start:dev

# Terminal 2
cd frontend && npm run dev
```

- App: http://localhost:3000
- API base: http://localhost:3001/api/v1
- Swagger (dev): http://localhost:3001/api/docs
- Simple probe: http://localhost:3001/health

## Verify

```bash
curl http://localhost:3001/health
curl http://localhost:3001/api/v1/health
docker exec syncory-redis redis-cli -a redis123 ping
```

## Next

- [Configuration](./configuration.md)
- [REST API](./api/rest.md)
- [Local development](./development/local.md)
