import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { resetDemo } from '../src/seed.js';

const prisma = new PrismaClient();
resetDemo(prisma)
  .then(() => console.log('Seeded demo data: customer Ali (PKR 10,000), merchant Demo Restaurant'))
  .finally(() => prisma.$disconnect());
