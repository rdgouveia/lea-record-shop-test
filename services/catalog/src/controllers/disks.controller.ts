import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { DisksService } from '../services/disks.service';

const CreateDiskSchema = z.object({
  name: z.string().min(1),
  artist: z.string().min(1),
  releaseYear: z.number().int().min(1900).max(new Date().getFullYear() + 1),
  style: z.string().min(1),
  quantity: z.number().int().min(0),
});

const UpdateDiskSchema = CreateDiskSchema.partial();

const ListDisksQuerySchema = z.object({
  style: z.string().optional(),
  releaseYear: z.coerce.number().int().optional(),
  artist: z.string().optional(),
  name: z.string().optional(),
});

export class DisksController {
  private service = new DisksService();

  list = async (req: Request, res: Response, next: NextFunction) => {
    const query = ListDisksQuerySchema.safeParse(req.query);
    if (!query.success) {
      return res.status(400).json({ error: query.error.flatten() });
    }
    try {
      return res.json(await this.service.list(query.data));
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    const body = CreateDiskSchema.safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({ error: body.error.flatten() });
    }
    try {
      return res.status(201).json(await this.service.create(body.data));
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'DUPLICATE') {
        return res.status(409).json({ error: 'A disk with this name and artist already exists' });
      }
      return next(err);
    }
  };

  findById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const disk = await this.service.findById(req.params.id);
      if (!disk) return res.status(404).json({ error: 'Disk not found' });
      return res.json(disk);
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    const body = UpdateDiskSchema.safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({ error: body.error.flatten() });
    }
    try {
      const disk = await this.service.update(req.params.id, body.data);
      if (!disk) return res.status(404).json({ error: 'Disk not found' });
      return res.json(disk);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'DUPLICATE') {
        return res.status(409).json({ error: 'A disk with this name and artist already exists' });
      }
      return next(err);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.remove(req.params.id);
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  };
}
