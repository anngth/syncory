import { BadRequestException } from '@nestjs/common';
import { hashRefreshToken, refreshTokensMatch } from '../../auth/refresh-token.util';
import { capSearchLimit, escapeRegex, normalizeSearchQuery } from './search-query';

describe('security helpers', () => {
  it('hashes refresh tokens and rejects a different token or a short digest', () => {
    const token = 'refresh-token-value';
    const hash = hashRefreshToken(token);

    expect(hash).toHaveLength(64);
    expect(hash).not.toBe(token);
    expect(refreshTokensMatch(hash, token)).toBe(true);
    expect(refreshTokensMatch(hash, 'other-token')).toBe(false);
    expect(refreshTokensMatch('short', token)).toBe(false);
  });

  it('escapes regex, rejects an empty query, and caps length and limit', () => {
    expect(escapeRegex('a.b*')).toBe('a\\.b\\*');
    expect(() => normalizeSearchQuery('   ')).toThrow(BadRequestException);
    expect(normalizeSearchQuery('x'.repeat(80))).toHaveLength(50);
    expect(capSearchLimit(undefined)).toBe(20);
    expect(capSearchLimit(500)).toBe(20);
    expect(capSearchLimit(5)).toBe(5);
  });
});
