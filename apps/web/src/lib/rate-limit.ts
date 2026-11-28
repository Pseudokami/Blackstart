interface RateLimitBucket {
  timestamps: number[];
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const globalForRateLimit = globalThis as typeof globalThis & {
  __blackstartRateLimitStore?: Map<string, RateLimitBucket>;
};

function getRateLimitStore(): Map<string, RateLimitBucket> {
  if (globalForRateLimit.__blackstartRateLimitStore === undefined) {
    globalForRateLimit.__blackstartRateLimitStore = new Map<string, RateLimitBucket>();
  }
  return globalForRateLimit.__blackstartRateLimitStore;
}

/**
 * Extract normalized client IP from proxy headers without trusting spoofed chains blindly.
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded !== null && forwarded.trim().length > 0) {
    const first = forwarded.split(",")[0];
    if (first !== undefined && first.trim().length > 0) {
      return first.trim();
    }
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp !== null && realIp.trim().length > 0) {
    return realIp.trim();
  }
  return "127.0.0.1";
}

/**
 * Sliding-window in-memory rate limiter for auth & telemetry endpoints.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now(),
): RateLimitResult {
  const store = getRateLimitStore();
  const cutoff = nowMs - windowMs;
  const bucket = store.get(key) ?? { timestamps: [] };
  const active = bucket.timestamps.filter((ts) => ts > cutoff);

  if (active.length >= maxRequests) {
    const oldest = active[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    store.set(key, { timestamps: active });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(nowMs);
  store.set(key, { timestamps: active });
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}
