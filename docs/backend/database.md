# Database

MongoDB via Mongoose. Connection: `MONGODB_URI` in `.env`.

## Main collections

**users** — email, username, hashed password, profile, status, workspace refs, hashed refresh/reset/verification tokens.

**workspaces** — name, slug, owner, members `{ userId, role, joinedAt }`.

**channels** — workspaceId, name, type (`public` | `private` | `direct`), members, `isArchived`, lastRead per member.

**messages** — channelId, senderId, content, parentId (threads), reactions, pins, attachments, soft-delete flags.

Schemas live in `backend/src/*/schemas/`.

## Tools

```bash
mongosh "$MONGODB_URI" --eval "db.runCommand({ ping: 1 })"
```

Compass: connect with credentials from `docker-compose.yml`.

## Dev reset

```bash
mongosh "$MONGODB_URI" --eval "db.dropDatabase()"
```

Then restart backend.
