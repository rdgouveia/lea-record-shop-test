import { Redis } from 'ioredis';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

export const redisClient = new Redis(REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: null });
export const redisBullmq = new Redis(REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: null });

export async function atomicDecrement(diskId: string, qty: number): Promise<number> {
  const script = `
    local val = redis.call('GET', KEYS[1])
    if val == false then
      return -2
    end
    local current = tonumber(val)
    local requested = tonumber(ARGV[1])
    if current < requested then
      return -1
    end
    redis.call('DECRBY', KEYS[1], requested)
    return current - requested
  `;
  const result = await redisClient.eval(script, 1, `stock:disk:${diskId}`, qty);
  return result as number;
}

export async function compensateStock(diskId: string, qty: number): Promise<void> {
  await redisClient.incrby(`stock:disk:${diskId}`, qty);
}
