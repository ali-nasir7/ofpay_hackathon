import type { PrismaClient } from '@prisma/client';
import { hashPassword } from './crypto.js';

export const DEMO = {
  customer: { id: 'cust_ali', name: 'Ali', username: 'ali', password: 'demo123', balancePaisa: 1_000_000n },
  merchant: { id: 'merch_demo_restaurant', name: 'Demo Restaurant', username: 'restaurant', password: 'demo123' },
};

/**
 * Clears OfflinePay demo activity (transactions, sync log, allowances) and restores the demo balances.
 * NON-DESTRUCTIVE for accounts: customer/merchant rows are never deleted or recreated, and usernames,
 * names and password hashes are never modified. Demo accounts are only created if they do not exist yet.
 */
export async function resetDemo(prisma: PrismaClient) {
  const c = DEMO.customer;
  const m = DEMO.merchant;
  await prisma.$transaction([
    prisma.syncEvent.deleteMany(),
    prisma.transaction.deleteMany(),
    prisma.allowance.deleteMany(),
    // Balances only — credentials untouched.
    prisma.customer.updateMany({ where: { id: c.id }, data: { balancePaisa: c.balancePaisa, reservedPaisa: 0 } }),
    // Other customers: their allowances are cleared, so return any reserved funds to their balance.
    prisma.$executeRaw`UPDATE "Customer" SET "balancePaisa" = "balancePaisa" + "reservedPaisa", "reservedPaisa" = 0 WHERE id <> ${c.id}`,
    prisma.merchant.updateMany({ data: { settledBalancePaisa: 0 } }),
  ]);
  if (!(await prisma.customer.findUnique({ where: { id: c.id } }))) {
    await prisma.customer.create({
      data: { id: c.id, name: c.name, username: c.username, passwordHash: hashPassword(c.password), balancePaisa: c.balancePaisa },
    });
  }
  if (!(await prisma.merchant.findUnique({ where: { id: m.id } }))) {
    await prisma.merchant.create({
      data: { id: m.id, name: m.name, username: m.username, passwordHash: hashPassword(m.password) },
    });
  }
}
