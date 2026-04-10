import { Queue } from 'bullmq';
import { redisBullmq } from './redis';

export interface OrderJobData {
  customerId: string;
  diskId: string;
  quantity: number;
}

export const orderQueue = new Queue<OrderJobData>('orders', {
  connection: redisBullmq,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 500 },
  },
});
