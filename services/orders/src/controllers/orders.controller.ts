import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { OrdersService } from '../services/orders.service';

const CreateOrderSchema = z.object({
  customerId: z.string().uuid(),
  diskId: z.string().min(1),
  quantity: z.number().int().min(1),
});

const ListOrdersQuerySchema = z.object({
  customerId: z.string().uuid().optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});

const HTTP_STATUS: Record<string, number> = {
  OUT_OF_STOCK: 409,
  STOCK_NOT_FOUND: 422,
  CUSTOMER_INACTIVE: 403,
  DISK_NOT_FOUND: 404,
};

export class OrdersController {
  private service = new OrdersService();

  create = async (req: Request, res: Response, next: NextFunction) => {
    const body = CreateOrderSchema.safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({ error: body.error.flatten() });
    }

    try {
      const result = await this.service.create(body.data);

      if (!result.ok) {
        const status = HTTP_STATUS[result.reason] ?? 400;
        return res.status(status).json({ error: result.reason });
      }

      return res.status(202).json({
        message: 'Order accepted and queued for processing',
        remainingStock: result.remaining,
      });
    } catch (err) {
      return next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction) => {
    const query = ListOrdersQuerySchema.safeParse(req.query);
    if (!query.success) {
      return res.status(400).json({ error: query.error.flatten() });
    }
    try {
      return res.json(await this.service.list(query.data));
    } catch (err) {
      return next(err);
    }
  };

  findById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await this.service.findById(req.params.id);
      if (!order) return res.status(404).json({ error: 'Order not found' });
      return res.json(order);
    } catch (err) {
      return next(err);
    }
  };
}
