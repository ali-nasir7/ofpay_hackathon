const bearer = [{ bearerAuth: [] }];
const json = (schema: object = { type: 'object' }) => ({ content: { 'application/json': { schema } } });
const ok = { 200: { description: 'OK' } };

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'OfflinePay API (MVP)',
    version: '0.1.0',
    description:
      'Offline-first QR payment authorization. Settlement is SIMULATED — no real bank integration. Amounts are integer paisa (PKR 1 = 100 paisa).',
  },
  servers: [{ url: '/' }],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
  paths: {
    '/api/health': { get: { summary: 'Health check', responses: ok } },
    '/api/auth/login': {
      post: {
        summary: 'Demo login (ali/demo123 customer, restaurant/demo123 merchant)',
        requestBody: json({ type: 'object', properties: { username: { type: 'string' }, password: { type: 'string' }, role: { type: 'string', enum: ['customer', 'merchant'] } } }),
        responses: ok,
      },
    },
    '/api/issuer/public-key': { get: { summary: 'Issuer ECDSA P-256 public key (JWK) for offline verification', responses: ok } },
    '/api/customer/wallet': { get: { summary: 'Customer wallet + allowances', security: bearer, responses: ok } },
    '/api/customer/public-key': {
      post: { summary: 'Register device public key (JWK)', security: bearer, requestBody: json(), responses: ok },
    },
    '/api/allowances': {
      post: {
        summary: 'Reserve signed offline allowance',
        security: bearer,
        requestBody: json({ type: 'object', properties: { amountPaisa: { type: 'integer', example: 200000 }, ttlHours: { type: 'integer', example: 72 } } }),
        responses: ok,
      },
    },
    '/api/merchants/register': { post: { summary: 'Register merchant', requestBody: json(), responses: ok } },
    '/api/merchant/profile': { get: { summary: 'Merchant profile + simulated settled balance', security: bearer, responses: ok } },
    '/api/sync/transactions': { post: { summary: 'Customer uploads signed transactions (idempotent). Without a merchant receipt the amount is only HELD (status SYNC_PENDING).', security: bearer, requestBody: json(), responses: ok } },
    '/api/sync/receipts': { post: { summary: 'Merchant uploads verified receipts (idempotent). The merchant receipt settles the payment (simulated).', security: bearer, requestBody: json(), responses: ok } },
    '/api/transactions/release': {
      post: {
        summary: 'Customer releases the hold of a payment no merchant claimed (allowed 2 min after the payment QR expired)',
        security: bearer,
        requestBody: json({ type: 'object', required: ['tx', 'sig'], properties: { tx: { type: 'object' }, sig: { type: 'string' } } }),
        responses: { 200: { description: 'Released (status VOIDED)' }, 409: { description: 'Not expired yet, already claimed by the merchant, or under review' } },
      },
    },
    '/api/transactions': { get: { summary: 'Transaction history for caller', security: bearer, responses: ok } },
    '/api/admin/login': {
      post: {
        summary: 'Back-office login (password from ADMIN_PASSWORD). Returns an admin token valid for 8 hours. Rate limited.',
        requestBody: json({ type: 'object', required: ['password'], properties: { password: { type: 'string' } } }),
        responses: { 200: { description: 'OK' }, 401: { description: 'Invalid password' }, 429: { description: 'Too many attempts' }, 503: { description: 'Not configured' } },
      },
    },
    '/api/reconciliation': { get: { summary: 'Back-office reconciliation view (admin token required)', security: bearer, responses: { 200: { description: 'OK' }, 401: { description: 'Admin authentication required' } } } },
    '/api/demo/reset': { post: { summary: 'Reset demo activity (admin token required). Never deletes or modifies accounts/credentials.', security: bearer, responses: { 200: { description: 'OK' }, 401: { description: 'Admin authentication required' } } } },
  },
};
