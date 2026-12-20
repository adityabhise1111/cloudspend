import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { env } from '../config/env';

const hasUpstashConfig = Boolean(
  env.UPSTASH_REDIS_REST_URL?.trim() && env.UPSTASH_REDIS_REST_TOKEN?.trim()
);

export const redis: Redis | null = hasUpstashConfig
  ? new Redis({
      url: env.UPSTASH_REDIS_REST_URL!.trim(),
      token: env.UPSTASH_REDIS_REST_TOKEN!.trim(),
    })
  : null;

export const aiRatelimit: Ratelimit | null = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(env.AI_RATE_LIMIT, '1 m'),
      analytics: false,
      prefix: 'cs:rl:ai',
    })
  : null;

export function isRedisConfigured(): boolean {
  return redis !== null;
}

export async function getUserCacheVersion(userId: string): Promise<number> {
  if (!redis) return 0;
  try {
    const ver = await redis.get<number>(`cs:ver:${userId}`);
    return typeof ver === 'number' ? ver : 0;
  } catch {
    return 0;
  }
}

export async function invalidateUserCache(userId: string): Promise<void> {
  if (!redis) return;
  try {
    await redis.incr(`cs:ver:${userId}`);
  } catch {
    // Cache invalidation failure should not block primary DB writes
  }
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const cached = await redis.get<T>(key);
    return cached ?? null;
  } catch {
    return null;
  }
}

export async function setCachedJson<T>(
  key: string,
  value: T,
  ttlSeconds: number = 300
): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(key, value, { ex: ttlSeconds });
  } catch {
    // Cache write failure should not block API responses
  }
}
