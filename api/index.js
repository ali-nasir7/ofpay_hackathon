// Vercel serverless entry: the whole Express API runs as one function.
import { PrismaClient } from '@prisma/client';
import { createApp } from '../server/dist/app.js';

const prisma = globalThis.__offlinepayPrisma ?? new PrismaClient();
globalThis.__offlinepayPrisma = prisma;

export default createApp(prisma);
