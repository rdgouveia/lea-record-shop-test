import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');

async function main() {
  console.log('Seeding database...');

  const hohpe = await prisma.disk.upsert({
    where: { id: 'hohpe-we-are-reactive' },
    update: {},
    create: {
      id: 'hohpe-we-are-reactive',
      name: 'We are Reactive',
      artist: 'Hohpe',
      releaseYear: 2025,
      style: 'Indie',
      quantity: 500,
    },
  });

  await prisma.disk.createMany({
    skipDuplicates: true,
    data: [
      { name: 'Kind of Blue', artist: 'Miles Davis', releaseYear: 1959, style: 'Jazz', quantity: 50 },
      { name: 'Nevermind', artist: 'Nirvana', releaseYear: 1991, style: 'Grunge', quantity: 30 },
      { name: 'Abbey Road', artist: 'The Beatles', releaseYear: 1969, style: 'Rock', quantity: 40 },
    ],
  });

  await prisma.customer.upsert({
    where: { document: '000.000.000-01' },
    update: {},
    create: {
      document: '000.000.000-01',
      fullName: 'Ada Lovelace',
      birthDate: new Date('1815-12-10'),
      email: 'ada@example.com',
      phone: '+55 11 90000-0001',
    },
  });

  const allDisks = await prisma.disk.findMany({ select: { id: true, quantity: true } });
  const pipeline = redis.pipeline();
  for (const disk of allDisks) {
    pipeline.set(`stock:disk:${disk.id}`, disk.quantity);
  }
  await pipeline.exec();

  console.log(`Seeded ${allDisks.length} disks to Redis stock cache.`);
  console.log(`Hohpe disk (id: ${hohpe.id}) seeded with 500 copies.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await redis.quit();
  });
