import { Worker, Job } from 'bullmq';
import { PrismaClient } from '@lea-record-shop/database';
import { compensateStock, redisBullmq } from '../lib/redis';
import { OrderJobData } from '../lib/queue';

const prisma = new PrismaClient();

async function processOrder(job: Job<OrderJobData>) {
  const { customerId, diskId, quantity } = job.data;

  await prisma.order.create({
    data: {
      customerId,
      diskId,
      quantity,
      status: 'CONFIRMED',
    },
  });

  await prisma.disk.update({
    where: { id: diskId },
    data: { quantity: { decrement: quantity } },
  });
}

export function startOrderWorker() {
  const worker = new Worker<OrderJobData>('orders', processOrder, {
    connection: redisBullmq,
    concurrency: 10,
  });

  worker.on('completed', (job) => {
    console.log(`[worker] order job ${job.id} completed`);
  });

  worker.on('failed', async (job, err) => {
    console.error(`[worker] order job ${job?.id} failed:`, err.message);
    if (job) {
      const { diskId, quantity } = job.data;
      await compensateStock(diskId, quantity);
      console.log(`[worker] compensated ${quantity} units of stock for disk ${diskId}`);
    }
  });

  return worker;
}
