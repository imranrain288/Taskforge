/**
 * In-memory sliding window rate limiter for Server Actions and API Route Handlers.
 */

interface RateLimitRecord {
  timestamps: number[];
}

declare global {
  // eslint-disable-next-line no-var
  var __rateLimitStore: Map<string, RateLimitRecord> | undefined;
}

const store = globalThis.__rateLimitStore || new Map<string, RateLimitRecord>();
if (process.env.NODE_ENV !== "production") {
  globalThis.__rateLimitStore = store;
}

export interface RateLimitOptions {
  intervalMs: number; // e.g. 60_000 for 1 minute
  maxRequests: number; // e.g. 10 requests per window
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetMs: number;
}

export function checkRateLimit(
  identifier: string,
  options: RateLimitOptions = { intervalMs: 60000, maxRequests: 20 }
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - options.intervalMs;

  const record = store.get(identifier) || { timestamps: [] };

  // Remove timestamps outside the sliding window
  const activeTimestamps = record.timestamps.filter((ts) => ts > windowStart);

  if (activeTimestamps.length >= options.maxRequests) {
    const oldestTimestamp = activeTimestamps[0];
    const resetMs = oldestTimestamp + options.intervalMs - now;

    return {
      success: false,
      limit: options.maxRequests,
      remaining: 0,
      resetMs: Math.max(0, resetMs),
    };
  }

  activeTimestamps.push(now);
  store.set(identifier, { timestamps: activeTimestamps });

  return {
    success: true,
    limit: options.maxRequests,
    remaining: options.maxRequests - activeTimestamps.length,
    resetMs: options.intervalMs,
  };
}

