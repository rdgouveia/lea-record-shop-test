jest.mock('../lib/redis', () => ({
  atomicDecrement: jest.fn(),
  compensateStock: jest.fn(),
  redisClient: {},
  redisBullmq: {},
}));

jest.mock('../lib/queue', () => ({
  orderQueue: { add: jest.fn().mockResolvedValue({ id: 'job-1' }) },
}));

jest.mock('@lea-record-shop/database', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    customer: { findUnique: jest.fn() },
    disk: { findUnique: jest.fn() },
  })),
}));

import { OrdersService } from '../services/orders.service';
import { atomicDecrement } from '../lib/redis';
import { orderQueue } from '../lib/queue';
import { PrismaClient } from '@lea-record-shop/database';

const mockAtomicDecrement = atomicDecrement as jest.Mock;
const mockQueueAdd = orderQueue.add as jest.Mock;

const activeCustomer = { id: 'cust-1', active: true };
const inactiveCustomer = { id: 'cust-2', active: false };
const disk = { id: 'disk-1', quantity: 500 };

const prismaInstance = (PrismaClient as jest.Mock).mock.results[0]!.value;

function buildService() {
  return { service: new OrdersService(), prismaInstance };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('OrdersService.create', () => {
  describe('happy path — stock available', () => {
    it('returns ok:true and remaining stock when stock is sufficient', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(activeCustomer);
      prismaInstance.disk.findUnique.mockResolvedValue(disk);
      mockAtomicDecrement.mockResolvedValue(499);

      const result = await service.create({ customerId: 'cust-1', diskId: 'disk-1', quantity: 1 });

      expect(result).toEqual({ ok: true, remaining: 499 });
      expect(mockQueueAdd).toHaveBeenCalledWith('place-order', {
        customerId: 'cust-1',
        diskId: 'disk-1',
        quantity: 1,
      });
    });

    it('enqueues the job exactly once per order', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(activeCustomer);
      prismaInstance.disk.findUnique.mockResolvedValue(disk);
      mockAtomicDecrement.mockResolvedValue(498);

      await service.create({ customerId: 'cust-1', diskId: 'disk-1', quantity: 2 });

      expect(mockQueueAdd).toHaveBeenCalledTimes(1);
    });
  });

  describe('oversell protection', () => {
    it('returns OUT_OF_STOCK when Redis reports insufficient stock (-1)', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(activeCustomer);
      prismaInstance.disk.findUnique.mockResolvedValue(disk);
      mockAtomicDecrement.mockResolvedValue(-1);

      const result = await service.create({ customerId: 'cust-1', diskId: 'disk-1', quantity: 1 });

      expect(result).toEqual({ ok: false, reason: 'OUT_OF_STOCK' });
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it('does NOT enqueue when stock is 0', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(activeCustomer);
      prismaInstance.disk.findUnique.mockResolvedValue(disk);
      mockAtomicDecrement.mockResolvedValue(-1);

      await service.create({ customerId: 'cust-1', diskId: 'disk-1', quantity: 1 });

      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it('simulates 500-unit launch: exactly 500 succeed, rest get OUT_OF_STOCK', async () => {
      const TOTAL_STOCK = 500;
      const CONCURRENT_REQUESTS = 3000;

      let atomicStock = TOTAL_STOCK;
      mockAtomicDecrement.mockImplementation(async (_diskId: string, qty: number) => {
        if (atomicStock >= qty) {
          atomicStock -= qty;
          return atomicStock;
        }
        return -1;
      });

      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(activeCustomer);
      prismaInstance.disk.findUnique.mockResolvedValue(disk);

      const results = await Promise.all(
        Array.from({ length: CONCURRENT_REQUESTS }, () =>
          service.create({ customerId: 'cust-1', diskId: 'disk-1', quantity: 1 })
        )
      );

      const successful = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok).length;

      expect(successful).toBe(TOTAL_STOCK);
      expect(failed).toBe(CONCURRENT_REQUESTS - TOTAL_STOCK);
      expect(atomicStock).toBe(0);
    });
  });

  describe('business rule guards', () => {
    it('returns CUSTOMER_INACTIVE when customer does not exist', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(null);

      const result = await service.create({ customerId: 'ghost', diskId: 'disk-1', quantity: 1 });

      expect(result).toEqual({ ok: false, reason: 'CUSTOMER_INACTIVE' });
      expect(mockAtomicDecrement).not.toHaveBeenCalled();
    });

    it('returns CUSTOMER_INACTIVE when customer.active is false', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(inactiveCustomer);

      const result = await service.create({ customerId: 'cust-2', diskId: 'disk-1', quantity: 1 });

      expect(result).toEqual({ ok: false, reason: 'CUSTOMER_INACTIVE' });
      expect(mockAtomicDecrement).not.toHaveBeenCalled();
    });

    it('returns DISK_NOT_FOUND when disk does not exist', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(activeCustomer);
      prismaInstance.disk.findUnique.mockResolvedValue(null);

      const result = await service.create({ customerId: 'cust-1', diskId: 'ghost-disk', quantity: 1 });

      expect(result).toEqual({ ok: false, reason: 'DISK_NOT_FOUND' });
      expect(mockAtomicDecrement).not.toHaveBeenCalled();
    });

    it('returns STOCK_NOT_FOUND when Redis key is missing (-2)', async () => {
      const { service, prismaInstance } = buildService();
      prismaInstance.customer.findUnique.mockResolvedValue(activeCustomer);
      prismaInstance.disk.findUnique.mockResolvedValue(disk);
      mockAtomicDecrement.mockResolvedValue(-2);

      const result = await service.create({ customerId: 'cust-1', diskId: 'disk-1', quantity: 1 });

      expect(result).toEqual({ ok: false, reason: 'STOCK_NOT_FOUND' });
    });
  });
});
