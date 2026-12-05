// Vercel serverless handler: the whole Express API runs as one function.
import { PrismaClient } from '@prisma/client';
import { createApp } from './app.js';

const g = globalThis as unknown as { __offlinepayPrisma?: PrismaClient };
const prisma =
  g.__offlinepayPrisma ??
  new PrismaClient({
    // Neon pooled URL with pgbouncer=true (set by the Vercel Neon integration)
    datasourceUrl: process.env.POSTGRES_PRISMA_URL || process.env.DATABASE_URL,
  });
g.__offlinepayPrisma = prisma;

export default createApp(prisma);
