import { RedisService } from '../common/services/redis.service';

/**
 * Access tokens are stateless JWTs, so logging out cannot delete them. Instead logout records
 * the time, and every token issued before it is refused until it would have expired anyway.
 */
export const revokedBeforeKey = (userId: string) => `auth:revoked_before:${userId}`;

export async function revokeAccessTokens(redis: RedisService, userId: string, ttlSeconds: number) {
  await redis.set(revokedBeforeKey(userId), String(Date.now()), ttlSeconds);
}

export async function isAccessTokenRevoked(
  redis: RedisService,
  payload: { sub?: string; iat?: number; ims?: number },
): Promise<boolean> {
  if (!payload?.sub) return true;
  const revokedBefore = await redis.get(revokedBeforeKey(payload.sub));
  if (!revokedBefore) return false;
  // `ims` is the issue time in ms (iat is whole seconds, too coarse for log out + log in again).
  const issuedMs = typeof payload.ims === 'number' ? payload.ims : (payload.iat ?? 0) * 1000;
  return issuedMs <= Number(revokedBefore);
}
