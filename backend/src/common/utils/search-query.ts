import { BadRequestException } from '@nestjs/common';

const MAX_QUERY_LENGTH = 50;
const MAX_LIMIT = 20;

export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeSearchQuery(query: string | undefined): string {
  const trimmed = (query ?? '').trim();
  if (!trimmed) {
    throw new BadRequestException('Search query is required');
  }
  return trimmed.slice(0, MAX_QUERY_LENGTH);
}

export function capSearchLimit(limit?: number): number {
  const parsed = Number(limit);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return MAX_LIMIT;
  }
  return Math.min(Math.floor(parsed), MAX_LIMIT);
}
