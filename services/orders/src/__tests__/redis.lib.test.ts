jest.mock('ioredis', () => ({
  Redis: jest.fn().mockImplementation(() => ({
    eval: jest.fn(),
    incrby: jest.fn(),
  })),
}));

import { atomicDecrement, compensateStock } from '../lib/redis';
import { Redis } from 'ioredis';

// redisClient is the first Redis instance created in redis.ts
const redisClientMock = (Redis as unknown as jest.Mock).mock.results[0]!.value;

beforeEach(() => jest.clearAllMocks());

describe('atomicDecrement', () => {
  it('returns remaining stock on success', async () => {
    redisClientMock.eval.mockResolvedValue(499);
    const result = await atomicDecrement('disk-1', 1);
    expect(result).toBe(499);
    expect(redisClientMock.eval).toHaveBeenCalledWith(
      expect.any(String), 1, 'stock:disk:disk-1', 1
    );
  });

  it('returns -1 when stock is insufficient', async () => {
    redisClientMock.eval.mockResolvedValue(-1);
    expect(await atomicDecrement('disk-1', 10)).toBe(-1);
  });

  it('returns -2 when key does not exist in Redis', async () => {
    redisClientMock.eval.mockResolvedValue(-2);
    expect(await atomicDecrement('disk-1', 1)).toBe(-2);
  });
});

describe('compensateStock', () => {
  it('increments key by given quantity', async () => {
    redisClientMock.incrby.mockResolvedValue(5);
    await compensateStock('disk-1', 3);
    expect(redisClientMock.incrby).toHaveBeenCalledWith('stock:disk:disk-1', 3);
  });
});
