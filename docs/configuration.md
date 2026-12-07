# Configuration

## Backend (`backend/.env`)

| Variable | Required | Default / notes |
|----------|----------|-----------------|
| `NODE_ENV` | yes | `development` |
| `PORT` | yes | `3001` |
| `MONGODB_URI` | yes | See `docker-compose.yml` |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | yes | |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | yes | Change in production |
| `JWT_EXPIRATION` | no | `15m` |
| `JWT_REFRESH_EXPIRATION` | no | `7d` |
| `JWT_ROTATION_ENABLED` | no | `false` |
| `JWT_KEYS_FILE_PATH` | no | `.jwt-keys.json` |
| `CORS_ORIGIN` | yes | `http://localhost:3000` (comma-separated list allowed) |
| `TRUST_PROXY` | behind a proxy | unset. Number of proxy hops to trust for the client IP (`1` behind nginx). Without it, rate limits see only the proxy's IP |
| `THROTTLE_AUTH_LIMIT` | no | `20` login/register attempts per IP per 15 min |
| `SWAGGER_ENABLED` | no | Docs at `/api/docs` on only when `NODE_ENV=development`, or `true` |
| `BACKEND_URL` | no | Public API origin, used in URLs of locally stored uploads |
| `FRONTEND_URL` | no | `http://localhost:3000` |
| `FILE_UPLOAD_PROVIDER` | no | `local` |
| `MAX_FILE_SIZE` | no | `10485760` |
| `EMAIL_PROVIDER` | no | `nodemailer` |
| `SMTP_*`, `EMAIL_FROM` | if email | |
| `SENDGRID_API_KEY` | if SendGrid | |
| `AWS_*`, `CLOUDINARY_*` | if cloud storage | |

Copy from `backend/.env.example`.

## Frontend (`frontend/.env.local`)

| Variable | Required |
|----------|----------|
| `NEXT_PUBLIC_API_URL` | yes — `http://localhost:3001` (no path suffix) |
| `NEXT_PUBLIC_WS_URL` | yes — `http://localhost:3001` |
| `NEXT_PUBLIC_APP_URL` | no — `http://localhost:3000` |

Copy from `frontend/.env.example`.

## Docker Compose

`docker-compose.yml` (development only): MongoDB `27017`, Redis `6379` (password `redis123`), bound to `127.0.0.1`.

`docker-compose.prod.yml` reads the root `.env` (copy `.env.example`): `PUBLIC_URL`, database and JWT secrets, `TRUST_PROXY`.

Production: [deployment/production.md](./deployment/production.md).
