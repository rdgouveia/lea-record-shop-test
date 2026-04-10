import { PrismaClient } from '@lea-record-shop/database';
import { Redis } from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', { lazyConnect: true });

const CACHE_TTL_SECONDS = 60;

function isPrismaCode(err: unknown, code: string): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code: string }).code === code;
}

interface ListFilters {
  style?: string;
  releaseYear?: number;
  artist?: string;
  name?: string;
}

type DiskInput = {
  name: string;
  artist: string;
  releaseYear: number;
  style: string;
  quantity: number;
};

export class DisksService {
  async list(filters: ListFilters) {
    const cacheKey = `disks:list:${JSON.stringify(filters)}`;
    const cached = await redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const disks = await prisma.disk.findMany({
      where: {
        ...(filters.style && { style: { contains: filters.style, mode: 'insensitive' } }),
        ...(filters.releaseYear && { releaseYear: filters.releaseYear }),
        ...(filters.artist && { artist: { contains: filters.artist, mode: 'insensitive' } }),
        ...(filters.name && { name: { contains: filters.name, mode: 'insensitive' } }),
      },
      orderBy: { createdAt: 'desc' },
    });

    await redis.setex(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(disks));
    return disks;
  }

  async create(data: DiskInput) {
    try {
      const disk = await prisma.disk.create({ data });
      await redis.set(`stock:disk:${disk.id}`, disk.quantity);
      await this.invalidateListCache();
      return disk;
    } catch (err) {
      if (isPrismaCode(err, 'P2002')) throw new Error('DUPLICATE');
      throw err;
    }
  }

  async findById(id: string) {
    return prisma.disk.findUnique({ where: { id } });
  }

  async update(id: string, data: Partial<DiskInput>) {
    try {
      const disk = await prisma.disk.update({ where: { id }, data });
      if (data.quantity !== undefined) {
        await redis.set(`stock:disk:${disk.id}`, disk.quantity);
      }
      await this.invalidateListCache();
      return disk;
    } catch (err) {
      if (isPrismaCode(err, 'P2025')) return null;
      if (isPrismaCode(err, 'P2002')) throw new Error('DUPLICATE');
      throw err;
    }
  }

  async remove(id: string) {
    await prisma.disk.delete({ where: { id } });
    await redis.del(`stock:disk:${id}`);
    await this.invalidateListCache();
  }

  private async invalidateListCache() {
    const keys = await redis.keys('disks:list:*');
    if (keys.length > 0) await redis.del(keys);
  }
}
