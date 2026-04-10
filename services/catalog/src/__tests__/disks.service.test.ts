const redisMock = {
  get: jest.fn(),
  setex: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  keys: jest.fn(),
};

jest.mock('ioredis', () => ({
  Redis: jest.fn().mockImplementation(() => redisMock),
}));

jest.mock('@lea-record-shop/database', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    disk: {
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  })),
}));

import { DisksService } from '../services/disks.service';
import { PrismaClient } from '@lea-record-shop/database';

const prismaInstance = (PrismaClient as jest.Mock).mock.results[0]!.value;

function buildService() {
  return { service: new DisksService(), disk: prismaInstance.disk };
}

const sampleDisk = {
  id: 'disk-1',
  name: 'Kind of Blue',
  artist: 'Miles Davis',
  releaseYear: 1959,
  style: 'Jazz',
  quantity: 10,
};

beforeEach(() => {
  jest.clearAllMocks();
  redisMock.get.mockResolvedValue(null);
  redisMock.setex.mockResolvedValue('OK');
  redisMock.set.mockResolvedValue('OK');
  redisMock.del.mockResolvedValue(1);
  redisMock.keys.mockResolvedValue([]);
});

describe('DisksService', () => {
  describe('list', () => {
    it('queries DB on cache miss and caches the result', async () => {
      const { service, disk } = buildService();
      disk.findMany.mockResolvedValue([sampleDisk]);

      const result = await service.list({});

      expect(disk.findMany).toHaveBeenCalledTimes(1);
      expect(redisMock.setex).toHaveBeenCalledTimes(1);
      expect(result).toEqual([sampleDisk]);
    });

    it('returns cached result without hitting DB on cache hit', async () => {
      const { service, disk } = buildService();
      redisMock.get.mockResolvedValue(JSON.stringify([sampleDisk]));

      const result = await service.list({});

      expect(disk.findMany).not.toHaveBeenCalled();
      expect(result).toEqual([sampleDisk]);
    });
  });

  describe('create', () => {
    it('creates disk and initialises Redis stock key', async () => {
      const { service, disk } = buildService();
      disk.create.mockResolvedValue(sampleDisk);

      const result = await service.create({
        name: 'Kind of Blue',
        artist: 'Miles Davis',
        releaseYear: 1959,
        style: 'Jazz',
        quantity: 10,
      });

      expect(redisMock.set).toHaveBeenCalledWith(`stock:disk:${sampleDisk.id}`, sampleDisk.quantity);
      expect(result).toEqual(sampleDisk);
    });

    it('throws DUPLICATE when name+artist already exists', async () => {
      const { service, disk } = buildService();
      disk.create.mockRejectedValue({ code: 'P2002' });

      await expect(
        service.create({ name: 'Kind of Blue', artist: 'Miles Davis', releaseYear: 1959, style: 'Jazz', quantity: 10 })
      ).rejects.toThrow('DUPLICATE');
    });
  });

  describe('findById', () => {
    it('returns the disk when found', async () => {
      const { service, disk } = buildService();
      disk.findUnique.mockResolvedValue(sampleDisk);

      expect(await service.findById('disk-1')).toEqual(sampleDisk);
    });

    it('returns null when disk does not exist', async () => {
      const { service, disk } = buildService();
      disk.findUnique.mockResolvedValue(null);

      expect(await service.findById('ghost')).toBeNull();
    });
  });

  describe('update', () => {
    it('syncs Redis stock when quantity is updated', async () => {
      const { service, disk } = buildService();
      const updated = { ...sampleDisk, quantity: 20 };
      disk.update.mockResolvedValue(updated);

      await service.update('disk-1', { quantity: 20 });

      expect(redisMock.set).toHaveBeenCalledWith(`stock:disk:${updated.id}`, updated.quantity);
    });

    it('does not touch Redis stock when quantity is not in the payload', async () => {
      const { service, disk } = buildService();
      disk.update.mockResolvedValue({ ...sampleDisk, style: 'Bebop' });

      await service.update('disk-1', { style: 'Bebop' });

      expect(redisMock.set).not.toHaveBeenCalled();
    });

    it('returns null when disk is not found', async () => {
      const { service, disk } = buildService();
      disk.update.mockRejectedValue({ code: 'P2025' });

      expect(await service.update('ghost', { name: 'New Name' })).toBeNull();
    });

    it('throws DUPLICATE when update conflicts with existing name+artist', async () => {
      const { service, disk } = buildService();
      disk.update.mockRejectedValue({ code: 'P2002' });

      await expect(service.update('disk-1', { name: 'Existing' })).rejects.toThrow('DUPLICATE');
    });
  });

  describe('remove', () => {
    it('deletes disk and removes Redis stock key', async () => {
      const { service, disk } = buildService();
      disk.delete.mockResolvedValue(sampleDisk);

      await service.remove('disk-1');

      expect(disk.delete).toHaveBeenCalledWith({ where: { id: 'disk-1' } });
      expect(redisMock.del).toHaveBeenCalledWith('stock:disk:disk-1');
    });
  });
});
