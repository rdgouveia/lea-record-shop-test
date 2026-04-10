import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { CustomersService } from '../services/customers.service';

const CreateCustomerSchema = z.object({
  document: z.string().min(1),
  fullName: z.string().min(1),
  birthDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  email: z.string().email(),
  phone: z.string().min(1),
});

const UpdateCustomerSchema = CreateCustomerSchema.partial();

export class CustomersController {
  private service = new CustomersService();

  create = async (req: Request, res: Response, next: NextFunction) => {
    const body = CreateCustomerSchema.safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({ error: body.error.flatten() });
    }
    try {
      return res.status(201).json(await this.service.create(body.data));
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'DUPLICATE') {
        return res.status(409).json({ error: 'Document or e-mail already registered' });
      }
      return next(err);
    }
  };

  findById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const customer = await this.service.findById(req.params.id);
      if (!customer) return res.status(404).json({ error: 'Customer not found' });
      return res.json(customer);
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    const body = UpdateCustomerSchema.safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({ error: body.error.flatten() });
    }
    try {
      const customer = await this.service.update(req.params.id, body.data);
      if (!customer) return res.status(404).json({ error: 'Customer not found' });
      return res.json(customer);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'DUPLICATE') {
        return res.status(409).json({ error: 'Document or e-mail already registered' });
      }
      return next(err);
    }
  };

  deactivate = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const customer = await this.service.deactivate(req.params.id);
      if (!customer) return res.status(404).json({ error: 'Customer not found' });
      return res.json(customer);
    } catch (err) {
      return next(err);
    }
  };
}
