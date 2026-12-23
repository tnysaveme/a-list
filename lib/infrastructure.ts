import 'server-only';
import { requireConfiguration, ConfigurationError } from './configuration';
import { runWithLease } from './lease';
import { createHmac, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';
import { observationFields, observationKey, type Timing } from './observations';
let redis: Redis | undefined;
export function cache() {
  requireConfiguration('api');
  return (redis ??= new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
    retry: { retries: 1, backoff: () => 100 },
    signal: () => AbortSignal.timeout(2500),
  }));
}
export function privateKey(value: string) {
  const salt = process.env.ALIST_KEY_SALT;
  if (!salt) throw new ConfigurationError(['ALIST_KEY_SALT']);
  return createHmac('sha256', salt).update(value).digest('hex');
}
export function clientAddress(request: Request) {
  // Vercel overwrites x-forwarded-for at its trusted edge. Local headers are ignored.
  if (process.env.VERCEL !== '1') return 'local';
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim();
  return ip && isIP(ip) ? ip : 'unknown';
}
// Atomic low-cardinality daily counters and fixed histograms; no request data is retained.
export const OBSERVE_SCRIPT = `
redis.call('hsetnx',KEYS[1],'_generation',ARGV[1])
redis.call('hincrby',KEYS[1],'_version',1)
for i=2,#ARGV,2 do redis.call('hincrby',KEYS[1],ARGV[i],ARGV[i+1]) end
redis.call('expire',KEYS[1],345600)
return 1`;
export async function recordObservation(counters: Record<string, number>, timings: Timing[] = []) {
  const fields = observationFields(counters, timings);
  if (!Object.keys(fields).length) return;
  try {
    await cache().eval(
      OBSERVE_SCRIPT,
      [observationKey(new Date().toISOString().slice(0, 10))],
      [randomUUID(), ...Object.entries(fields).flatMap(([key, value]) => [key, value])],
    );
  } catch {
    console.warn(JSON.stringify({ event: 'observations_buffer_unavailable' }));
  }
}
export async function metric(name: string, amount = 1) {
  await recordObservation({ [name]: amount });
}
export async function cached<T>(key: string): Promise<T | null> {
  try {
    return await cache().get<T>(`alist:${key}`);
  } catch {
    console.warn(JSON.stringify({ event: 'cache_read_failed' }));
    return null;
  }
}
export async function remember(key: string, value: unknown, seconds: number) {
  try {
    await cache().set(`alist:${key}`, value, { ex: seconds });
  } catch {
    console.warn(JSON.stringify({ event: 'cache_write_failed' }));
  }
}
/** Large shared JSON travels compressed: every reader otherwise downloads the whole value. */
export async function rememberPacked(key: string, value: unknown, seconds: number) {
  await remember(key, { gzip: gzipSync(JSON.stringify(value)).toString('base64') }, seconds);
}
export async function cachedPacked<T>(key: string): Promise<T | null> {
  const packed = await cached<{ gzip?: string }>(key);
  if (!packed?.gzip) return null;
  try {
    return JSON.parse(gunzipSync(Buffer.from(packed.gzip, 'base64')).toString()) as T;
  } catch {
    console.warn(JSON.stringify({ event: 'cache_read_failed' }));
    return null;
  }
}
/** Keeps an existing entry for longer without downloading it. False when there is none. */
export async function extendCached(key: string, seconds: number) {
  return (await cache().expire(`alist:${key}`, seconds)) === 1;
}
const limits = new Map<string, Ratelimit>();
const policies = {
  api: [120, '1 m'],
  search: [15, '1 m'],
  loginIp: [8, '15 m'],
  loginEmail: [3, '15 m'],
  verifyIp: [15, '15 m'],
  privacy: [10, '1 h'],
  feed: [30, '5 m'],
  feedIp: [120, '1 m'],
} as const;
export async function throttle(
  kind: keyof typeof policies,
  identity: string,
): Promise<Response | null> {
  try {
    let limiter = limits.get(kind);
    if (!limiter) {
      const [count, window] = policies[kind];
      limiter = new Ratelimit({
        redis: cache(),
        limiter: Ratelimit.slidingWindow(count, window),
        prefix: `alist:limit:${kind}`,
        analytics: false,
        timeout: 2500,
        ephemeralCache: new Map(),
      });
      limits.set(kind, limiter);
    }
    const result = await limiter.limit(privateKey(identity));
    await result.pending;
    if (result.reason === 'timeout') throw new Error('Rate limit timed out');
    if (result.success) return null;
    await metric('throttled');
    return Response.json(
      { error: 'Please wait a moment before trying again.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))),
          'Cache-Control': 'private, no-store',
        },
      },
    );
  } catch (error) {
    if (error instanceof ConfigurationError)
      console.error(JSON.stringify({ event: 'configuration_missing', keys: error.missing }));
    console.error(JSON.stringify({ event: 'rate_limit_unavailable', kind }));
    return Response.json(
      { error: 'A-List is temporarily unavailable. Please try again shortly.' },
      { status: 503, headers: { 'Retry-After': '30', 'Cache-Control': 'private, no-store' } },
    );
  }
}
export async function withLease<T>(
  key: string,
  seconds: number,
  work: () => Promise<T>,
): Promise<T | null> {
  const token = randomUUID();
  return runWithLease(
    {
      acquire: async (value) =>
        !!(await cache().set(`alist:lock:${key}`, value, { nx: true, ex: seconds })),
      release: (value) =>
        cache().eval(
          "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
          [`alist:lock:${key}`],
          [value],
        ),
    },
    token,
    work,
    () => console.warn(JSON.stringify({ event: 'lease_cleanup_failed' })),
  );
}
