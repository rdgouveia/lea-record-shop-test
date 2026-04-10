jest.mock('@lea-record-shop/database', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    order: { create: jest.fn() },
    disk: { update: jest.fn() },
  })),
}));

jest.mock('../lib/redis', () => ({
  compensateStock: jest.fn(),
  redisBullmq: { maxRetriesPerRequest: null },
}));

jest.mock('bullmq', () => ({
  Worker: jest.fn().mockImplementation(() => ({ on: jest.fn().mockReturnThis() })),
}));

import { startOrderWorker } from '../workers/orders.worker';
import { Worker } from 'bullmq';
import { PrismaClient } from '@lea-record-shop/database';
import { compensateStock } from '../lib/redis';

const WorkerMock = Worker as jest.MockedClass<typeof Worker>;
const prismaInstance = (PrismaClient as jest.Mock).mock.results[0]!.value;

beforeEach(() => jest.clearAllMocks());

describe('orders.worker', () => {
  it('creates order and decrements disk quantity on success', async () => {
    startOrderWorker();

    const processor = WorkerMock.mock.calls[0][1] as (job: unknown) => Promise<void>;
    prismaInstance.order.create.mockResolvedValue({});
    prismaInstance.disk.update.mockResolvedValue({});

    await processor({ data: { customerId: 'cust-1', diskId: 'disk-1', quantity: 2 } });

    expect(prismaInstance.order.create).toHaveBeenCalledWith({
      data: { customerId: 'cust-1', diskId: 'disk-1', quantity: 2, status: 'CONFIRMED' },
    });
    expect(prismaInstance.disk.update).toHaveBeenCalledWith({
      where: { id: 'disk-1' },
      data: { quantity: { decrement: 2 } },
    });
  });

  it('calls compensateStock when job fails', async () => {
    startOrderWorker();

    const workerInstance = WorkerMock.mock.results[0]!.value;
    const onMock = workerInstance.on as jest.Mock;
    const failedHandler = onMock.mock.calls.find(([event]: [string]) => event === 'failed')?.[1];

    await failedHandler(
      { id: 'job-1', data: { diskId: 'disk-1', quantity: 3 } },
      new Error('db error')
    );

    expect(compensateStock).toHaveBeenCalledWith('disk-1', 3);
  });

  it('does not call compensateStock when job reference is undefined', async () => {
    startOrderWorker();

    const workerInstance = WorkerMock.mock.results[0]!.value;
    const onMock = workerInstance.on as jest.Mock;
    const failedHandler = onMock.mock.calls.find(([event]: [string]) => event === 'failed')?.[1];

    await failedHandler(undefined, new Error('no job'));

    expect(compensateStock).not.toHaveBeenCalled();
  });
});
