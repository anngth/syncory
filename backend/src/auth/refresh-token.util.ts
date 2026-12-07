import { createHash, timingSafeEqual } from 'crypto';

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshTokensMatch(storedHash: string, presentedToken: string): boolean {
  const presentedHash = hashRefreshToken(presentedToken);
  const stored = Buffer.from(storedHash);
  const presented = Buffer.from(presentedHash);
  if (stored.length !== presented.length) {
    return false;
  }
  return timingSafeEqual(stored, presented);
}
