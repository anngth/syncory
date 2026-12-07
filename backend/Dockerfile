# Development stage (nest start --watch; docker-compose.yml mounts the source)
FROM node:22-alpine AS development

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

EXPOSE 3001

CMD ["npm", "run", "start:dev"]

# Build stage: needs devDependencies (Nest CLI, TypeScript), then drops them
FROM node:22-alpine AS build

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build && npm prune --omit=dev && npm cache clean --force

# Production stage: compiled code + production dependencies only
FROM node:22-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# curl is used by the compose healthcheck
RUN apk add --no-cache curl

COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist

RUN mkdir -p uploads logs && chown -R node:node uploads logs

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS http://localhost:3001/api/v1/health || exit 1

CMD ["node", "dist/main"]
