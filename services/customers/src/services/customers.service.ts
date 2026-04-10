import { PrismaClient, Prisma } from '@lea-record-shop/database';

const prisma = new PrismaClient();

type CreateInput = {
  document: string;
  fullName: string;
  birthDate: string;
  email: string;
  phone: string;
};

export class CustomersService {
  async create(data: CreateInput) {
    try {
      return await prisma.customer.create({
        data: {
          ...data,
          birthDate: new Date(data.birthDate),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new Error('DUPLICATE');
      }
      throw err;
    }
  }

  async findById(id: string) {
    return prisma.customer.findUnique({ where: { id } });
  }

  async update(id: string, data: Partial<CreateInput>) {
    try {
      return await prisma.customer.update({
        where: { id },
        data: {
          ...data,
          ...(data.birthDate && { birthDate: new Date(data.birthDate) }),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2025') return null; // record not found
        if (err.code === 'P2002') throw new Error('DUPLICATE');
      }
      throw err;
    }
  }

  async deactivate(id: string) {
    try {
      return await prisma.customer.update({
        where: { id },
        data: { active: false },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        return null;
      }
      throw err;
    }
  }
}
