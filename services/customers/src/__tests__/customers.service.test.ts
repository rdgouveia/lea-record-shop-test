jest.mock('@lea-record-shop/database', () => {
  class PrismaClientKnownRequestError extends Error {
    code: string;
    clientVersion: string;
    constructor(message: string, { code, clientVersion = '0' }: { code: string; clientVersion?: string }) {
      super(message);
      this.code = code;
      this.clientVersion = clientVersion;
    }
  }

  return {
    PrismaClient: jest.fn().mockImplementation(() => ({
      customer: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    })),
    Prisma: { PrismaClientKnownRequestError },
  };
});

import { CustomersService } from '../services/customers.service';
import { PrismaClient, Prisma } from '@lea-record-shop/database';

const prismaInstance = (PrismaClient as jest.Mock).mock.results[0]!.value;

function buildService() {
  return { service: new CustomersService(), customer: prismaInstance.customer };
}

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: '0' });
}

const sampleCustomer = {
  id: 'cust-1',
  document: '123.456.789-00',
  fullName: 'Ada Lovelace',
  birthDate: new Date('1815-12-10'),
  email: 'ada@example.com',
  phone: '+55 11 91234-5678',
  active: true,
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('CustomersService', () => {
  describe('create', () => {
    it('creates and returns the customer', async () => {
      const { service, customer } = buildService();
      customer.create.mockResolvedValue(sampleCustomer);

      const result = await service.create({
        document: '123.456.789-00',
        fullName: 'Ada Lovelace',
        birthDate: '1815-12-10',
        email: 'ada@example.com',
        phone: '+55 11 91234-5678',
      });

      expect(customer.create).toHaveBeenCalledTimes(1);
      expect(result).toEqual(sampleCustomer);
    });

    it('throws DUPLICATE when document or email already exists', async () => {
      const { service, customer } = buildService();
      customer.create.mockRejectedValue(prismaError('P2002'));

      await expect(
        service.create({
          document: '123.456.789-00',
          fullName: 'Ada Lovelace',
          birthDate: '1815-12-10',
          email: 'ada@example.com',
          phone: '+55 11 91234-5678',
        })
      ).rejects.toThrow('DUPLICATE');
    });
  });

  describe('findById', () => {
    it('returns the customer when found', async () => {
      const { service, customer } = buildService();
      customer.findUnique.mockResolvedValue(sampleCustomer);

      expect(await service.findById('cust-1')).toEqual(sampleCustomer);
    });

    it('returns null when customer does not exist', async () => {
      const { service, customer } = buildService();
      customer.findUnique.mockResolvedValue(null);

      expect(await service.findById('ghost')).toBeNull();
    });
  });

  describe('update', () => {
    it('updates and returns the customer', async () => {
      const { service, customer } = buildService();
      const updated = { ...sampleCustomer, fullName: 'Ada King' };
      customer.update.mockResolvedValue(updated);

      expect(await service.update('cust-1', { fullName: 'Ada King' })).toEqual(updated);
    });

    it('returns null when customer is not found', async () => {
      const { service, customer } = buildService();
      customer.update.mockRejectedValue(prismaError('P2025'));

      expect(await service.update('ghost', { fullName: 'Ghost' })).toBeNull();
    });

    it('throws DUPLICATE when email or document conflicts', async () => {
      const { service, customer } = buildService();
      customer.update.mockRejectedValue(prismaError('P2002'));

      await expect(service.update('cust-1', { email: 'taken@example.com' })).rejects.toThrow('DUPLICATE');
    });
  });

  describe('deactivate', () => {
    it('sets active to false', async () => {
      const { service, customer } = buildService();
      const deactivated = { ...sampleCustomer, active: false };
      customer.update.mockResolvedValue(deactivated);

      const result = await service.deactivate('cust-1');

      expect(customer.update).toHaveBeenCalledWith({ where: { id: 'cust-1' }, data: { active: false } });
      expect(result?.active).toBe(false);
    });

    it('returns null when customer is not found', async () => {
      const { service, customer } = buildService();
      customer.update.mockRejectedValue(prismaError('P2025'));

      expect(await service.deactivate('ghost')).toBeNull();
    });
  });
});
