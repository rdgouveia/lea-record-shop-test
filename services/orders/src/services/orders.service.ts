import { PrismaClient } from '@lea-record-shop/database';
import { atomicDecrement } from '../lib/redis';
import { orderQueue } from '../lib/queue';

const prisma = new PrismaClient();

export type StockResult =
  | { ok: true; remaining: number }
  | { ok: false; reason: 'OUT_OF_STOCK' | 'STOCK_NOT_FOUND' | 'CUSTOMER_INACTIVE' | 'DISK_NOT_FOUND' };

interface CreateOrderInput {
  customerId: string;
  diskId: string;
  quantity: number;
}

interface ListFilters {
  customerId?: string;
  from?: string;
  to?: string;
}

export class OrdersService {
  async create(input: CreateOrderInput): Promise<StockResult> {
    const { customerId, diskId, quantity } = input;

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) return { ok: false, reason: 'CUSTOMER_INACTIVE' };
    if (!customer.active) return { ok: false, reason: 'CUSTOMER_INACTIVE' };

    const disk = await prisma.disk.findUnique({ where: { id: diskId } });
    if (!disk) return { ok: false, reason: 'DISK_NOT_FOUND' };

    const result = await atomicDecrement(diskId, quantity);

    if (result === -2) return { ok: false, reason: 'STOCK_NOT_FOUND' };
    if (result === -1) return { ok: false, reason: 'OUT_OF_STOCK' };

    await orderQueue.add('place-order', { customerId, diskId, quantity });

    return { ok: true, remaining: result };
  }

  async list(filters: ListFilters) {
    const { customerId, from, to } = filters;

    return prisma.order.findMany({
      where: {
        ...(customerId && { customerId }),
        ...(from || to
          ? {
              orderedAt: {
                ...(from && { gte: new Date(from) }),
                ...(to && { lte: new Date(to) }),
              },
            }
          : {}),
      },
      include: {
        customer: { select: { id: true, fullName: true, email: true } },
        disk: { select: { id: true, name: true, artist: true } },
      },
      orderBy: { orderedAt: 'desc' },
    });
  }

  async findById(id: string) {
    return prisma.order.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, fullName: true, email: true } },
        disk: { select: { id: true, name: true, artist: true } },
      },
    });
  }
}
