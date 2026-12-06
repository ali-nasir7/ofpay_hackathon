import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import { PrismaClient, Prisma } from '@prisma/client';
import { z } from 'zod';
import { adminPassword, adminPasswordTag, canonicalize, getIssuerKey, hashPassword, makeToken, pickPublicJwk, readToken, safeEqual, signIssuer } from './crypto.js';
import { reconcileItem, releaseHold, SyncItemSchema, type Source } from './reconcile.js';
import { resetDemo } from './seed.js';
import { openapi } from './openapi.js';

// BigInt -> number in JSON (paisa values are far below 2^53)
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

type Role = 'customer' | 'merchant';
interface AuthedRequest extends Request {
  auth?: { role: Role; id: string };
}

const wrap =
  (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedRequest, res).catch(next);

export function createApp(prisma: PrismaClient) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const auth = (role?: Role) => (req: Request, res: Response, next: NextFunction) => {
    const h = req.headers.authorization || '';
    const t = h.startsWith('Bearer ') ? readToken(h.slice(7)) : null;
    // Only customer/merchant session tokens are accepted here (admin tokens are rejected).
    if (!t || (t.role !== 'customer' && t.role !== 'merchant') || (role && t.role !== role)) return res.status(401).json({ error: 'Unauthorized' });
    (req as AuthedRequest).auth = { role: t.role, id: t.id };
    next();
  };

  app.get('/api/health', wrap(async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      return res.status(503).json({ ok: false, error: 'Database unreachable — check DATABASE_URL in server/.env' });
    }
    res.json({ ok: true, time: new Date().toISOString() });
  }));

  // Self-contained Swagger UI page (works identically locally and on Vercel serverless)
  const docsHtml = `<!doctype html><html><head><meta charset="utf-8"><title>OfflinePay API docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#ui" });</script></body></html>`;
  app.get(['/api/docs', '/api/docs/'], (_req, res) => res.type('html').send(docsHtml));
  app.get('/api/openapi.json', (_req, res) => res.json(openapi));

  // ---------- Admin (back office) ----------
  const ADMIN_TTL_MS = 8 * 3600_000;
  const adminAuth = (req: Request, res: Response, next: NextFunction) => {
    const pw = adminPassword();
    if (!pw) return res.status(503).json({ error: 'Admin access is not configured on this server' });
    const h = req.headers.authorization || '';
    const t = h.startsWith('Bearer ') ? readToken(h.slice(7)) : null;
    if (!t || t.role !== 'admin' || typeof t.exp !== 'number' || t.tag !== adminPasswordTag(pw)) {
      return res.status(401).json({ error: 'Admin authentication required' });
    }
    next();
  };
  // Brute-force throttle: max 10 failed attempts per client per 15 minutes (per server instance).
  const failures = new Map<string, { n: number; until: number }>();
  const clientKey = (req: Request) => String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  app.post('/api/admin/login', wrap(async (req, res) => {
    const pw = adminPassword();
    if (!pw) return res.status(503).json({ error: 'Admin access is not configured on this server' });
    const key = clientKey(req);
    const now = Date.now();
    const f = failures.get(key);
    if (f && f.until > now && f.n >= 10) return res.status(429).json({ error: 'Too many attempts — try again later' });
    const { password } = z.object({ password: z.string().min(1).max(200) }).parse(req.body);
    if (!safeEqual(password, pw)) {
      const cur = f && f.until > now ? f : { n: 0, until: now + 15 * 60_000 };
      cur.n++;
      failures.set(key, cur);
      return res.status(401).json({ error: 'Invalid admin password' });
    }
    failures.delete(key);
    const exp = now + ADMIN_TTL_MS;
    res.json({ token: makeToken({ role: 'admin', tag: adminPasswordTag(pw), exp }), expiresAt: new Date(exp).toISOString() });
  }));

  // ---------- Auth ----------
  app.post('/api/auth/login', wrap(async (req, res) => {
    const body = z.object({ username: z.string(), password: z.string(), role: z.enum(['customer', 'merchant']) }).parse(req.body);
    const ph = hashPassword(body.password);
    if (body.role === 'customer') {
      const c = await prisma.customer.findUnique({ where: { username: body.username } });
      if (!c || c.passwordHash !== ph) return res.status(401).json({ error: 'Invalid credentials' });
      return res.json({ token: makeToken({ role: 'customer', id: c.id }), role: 'customer', profile: { id: c.id, name: c.name } });
    }
    const m = await prisma.merchant.findUnique({ where: { username: body.username } });
    if (!m || m.passwordHash !== ph) return res.status(401).json({ error: 'Invalid credentials' });
    res.json({ token: makeToken({ role: 'merchant', id: m.id }), role: 'merchant', profile: { id: m.id, name: m.name } });
  }));

  // ---------- Issuer ----------
  app.get('/api/issuer/public-key', (_req, res) => {
    const k = getIssuerKey();
    res.json({ kid: k.kid, alg: 'ES256', jwk: k.publicJwk, serverTime: new Date().toISOString() });
  });

  // ---------- Customer ----------
  app.get('/api/customer/wallet', auth('customer'), wrap(async (req, res) => {
    const c = await prisma.customer.findUniqueOrThrow({
      where: { id: req.auth!.id },
      include: { allowances: { orderBy: { createdAt: 'desc' } } },
    });
    res.json({
      id: c.id,
      name: c.name,
      balancePaisa: c.balancePaisa,
      reservedPaisa: c.reservedPaisa,
      hasPublicKey: !!c.publicKeyJwk,
      allowances: c.allowances.map((a) => ({
        id: a.id, amountPaisa: a.amountPaisa, spentPaisa: a.spentPaisa, issuedAt: a.issuedAt, expiresAt: a.expiresAt, status: a.status,
      })),
    });
  }));

  app.post('/api/customer/public-key', auth('customer'), wrap(async (req, res) => {
    const { jwk } = z.object({
      jwk: z.object({ kty: z.literal('EC'), crv: z.literal('P-256'), x: z.string().min(40), y: z.string().min(40) }).passthrough(),
    }).parse(req.body);
    const pub = pickPublicJwk(jwk);
    try {
      crypto.createPublicKey({ key: pub as any, format: 'jwk' });
    } catch {
      return res.status(400).json({ error: 'Invalid public key' });
    }
    await prisma.customer.update({ where: { id: req.auth!.id }, data: { publicKeyJwk: pub as any } });
    res.json({ ok: true });
  }));

  app.post('/api/allowances', auth('customer'), wrap(async (req, res) => {
    const { amountPaisa, ttlHours } = z.object({
      amountPaisa: z.number().int().positive().max(5_000_000), // demo cap PKR 50,000
      ttlHours: z.number().int().min(1).max(168).default(72),
    }).parse(req.body);
    const customerId = req.auth!.id;
    const result = await prisma.$transaction(async (db) => {
      const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
      if (!c.publicKeyJwk) throw httpError(400, 'Register a device public key first');
      // Atomic conditional reservation
      const upd = await db.customer.updateMany({
        where: { id: customerId, balancePaisa: { gte: BigInt(amountPaisa) } },
        data: { balancePaisa: { decrement: BigInt(amountPaisa) }, reservedPaisa: { increment: BigInt(amountPaisa) } },
      });
      if (upd.count !== 1) throw httpError(400, 'Insufficient wallet balance');
      const issuedAt = new Date();
      const expiresAt = new Date(issuedAt.getTime() + ttlHours * 3600_000);
      const k = getIssuerKey();
      const payload = {
        v: 1,
        allowanceId: 'al_' + crypto.randomUUID(),
        customerId,
        amountPaisa,
        currency: 'PKR',
        issuedAt: issuedAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        customerPubKey: c.publicKeyJwk,
        issuer: 'OFFLINEPAY-DEMO-ISSUER',
        kid: k.kid,
      };
      const issuerSig = signIssuer(canonicalize(payload));
      await db.allowance.create({
        data: {
          id: payload.allowanceId, customerId, amountPaisa: BigInt(amountPaisa), issuedAt, expiresAt,
          payload: payload as unknown as Prisma.InputJsonValue, issuerSig,
        },
      });
      return { allowance: payload, issuerSig, issuerPublicKey: { kid: k.kid, jwk: k.publicJwk } };
    });
    res.json(result);
  }));

  // ---------- Merchant ----------
  app.post('/api/merchants/register', wrap(async (req, res) => {
    const b = z.object({ name: z.string().min(2).max(80), username: z.string().min(3).max(40), password: z.string().min(6) }).parse(req.body);
    const exists = await prisma.merchant.findUnique({ where: { username: b.username } });
    if (exists) return res.status(409).json({ error: 'Username taken' });
    const m = await prisma.merchant.create({
      data: { id: 'merch_' + crypto.randomUUID().slice(0, 8), name: b.name, username: b.username, passwordHash: hashPassword(b.password) },
    });
    res.json({ id: m.id, name: m.name });
  }));

  app.get('/api/merchant/profile', auth('merchant'), wrap(async (req, res) => {
    const m = await prisma.merchant.findUniqueOrThrow({ where: { id: req.auth!.id } });
    res.json({ id: m.id, name: m.name, settledBalancePaisa: m.settledBalancePaisa });
  }));

  // ---------- Sync ----------
  const syncHandler = (source: Source) => wrap(async (req, res) => {
    const { items } = z.object({ items: z.array(SyncItemSchema).max(200) }).parse(req.body);
    const results = [];
    for (const item of items) {
      try {
        results.push(await reconcileItem(prisma, item, source, req.auth!.id));
      } catch {
        // one retry covers concurrent first-insert races on the same txId
        results.push(await reconcileItem(prisma, item, source, req.auth!.id));
      }
    }
    res.json({ results });
  });
  app.post('/api/sync/transactions', auth('customer'), syncHandler('CUSTOMER'));
  app.post('/api/sync/receipts', auth('merchant'), syncHandler('MERCHANT'));

  app.get('/api/transactions', auth(), wrap(async (req, res) => {
    const where = req.auth!.role === 'customer' ? { customerId: req.auth!.id } : { merchantId: req.auth!.id };
    res.json(await prisma.transaction.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 }));
  }));

  // Customer releases the hold of a payment the merchant never accepted (only after the payment QR expired).
  app.post('/api/transactions/release', auth('customer'), wrap(async (req, res) => {
    const item = SyncItemSchema.pick({ tx: true, sig: true }).parse(req.body);
    const r = await releaseHold(prisma, item, req.auth!.id);
    res.status(r.httpStatus).json(r.body);
  }));

  // Back-office view (admin only)
  app.get('/api/reconciliation', adminAuth, wrap(async (_req, res) => {
    const [txs, events, customers, merchants, allowances] = await Promise.all([
      prisma.transaction.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
      prisma.syncEvent.findMany({ orderBy: { id: 'desc' }, take: 100 }),
      prisma.customer.findMany({ select: { id: true, name: true, balancePaisa: true, reservedPaisa: true } }),
      prisma.merchant.findMany({ select: { id: true, name: true, settledBalancePaisa: true } }),
      prisma.allowance.findMany({ select: { id: true, customerId: true, amountPaisa: true, spentPaisa: true, expiresAt: true } }),
    ]);
    const byStatus: Record<string, number> = {};
    for (const t of txs) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    res.json({ summary: { total: txs.length, byStatus, syncEvents: events.length }, transactions: txs, events, customers, merchants, allowances });
  }));

  app.post('/api/demo/reset', adminAuth, wrap(async (_req, res) => {
    await resetDemo(prisma);
    res.json({ ok: true });
  }));

  // ---------- Errors ----------
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'Validation failed', details: err.issues });
    if (err?.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Internal error' });
  });

  return app;
}

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}
