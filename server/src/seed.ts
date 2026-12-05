import type { PrismaClient } from '@prisma/client';
import { hashPassword } from './crypto.js';

export const DEMO = {
  customer: { id: 'cust_ali', name: 'Ali', username: 'ali', password: 'demo123', balancePaisa: 1_000_000n },
  merchant: { id: 'merch_demo_restaurant', name: 'Demo Restaurant', username: 'restaurant', password: 'demo123' },
};

/** Wipes only OfflinePay tables (in the offlinepay database) and re-creates demo data. */
export async function resetDemo(prisma: PrismaClient) {
  await prisma.$transaction([
    prisma.syncEvent.deleteMany(),
    prisma.transaction.deleteMany(),
    prisma.allowance.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.merchant.deleteMany(),
  ]);
  const c = DEMO.customer;
  const m = DEMO.merchant;
  await prisma.customer.create({
    data: { id: c.id, name: c.name, username: c.username, passwordHash: hashPassword(c.password), balancePaisa: c.balancePaisa },
  });
  await prisma.merchant.create({
    data: { id: m.id, name: m.name, username: m.username, passwordHash: hashPassword(m.password) },
  });
}
