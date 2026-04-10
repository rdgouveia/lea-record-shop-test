jest.mock('../services/orders.service');

import request from 'supertest';
import express from 'express';
import { OrdersService } from '../services/orders.service';
import { orderRoutes } from '../routes/orders.routes';
import { errorHandler } from '../middleware/error.middleware';

const app = express();
app.use(express.json());
app.use('/orders', orderRoutes);
app.use(errorHandler);

const MockService = OrdersService as jest.MockedClass<typeof OrdersService>;

const sampleOrder = {
  id: 'order-1',
  customerId: '00000000-0000-0000-0000-000000000001',
  diskId: 'disk-1',
  quantity: 1,
  status: 'CONFIRMED',
  orderedAt: new Date().toISOString(),
};

const validPayload = {
  customerId: '00000000-0000-0000-0000-000000000001',
  diskId: 'disk-1',
  quantity: 1,
};

beforeEach(() => jest.clearAllMocks());

describe('POST /orders', () => {
  it('202 — accepts order when stock is available', async () => {
    MockService.prototype.create.mockResolvedValue({ ok: true, remaining: 499 });
    const res = await request(app).post('/orders').send(validPayload);
    expect(res.status).toBe(202);
    expect(res.body.remainingStock).toBe(499);
  });

  it('400 — invalid payload (quantity zero)', async () => {
    const res = await request(app).post('/orders').send({ ...validPayload, quantity: 0 });
    expect(res.status).toBe(400);
  });

  it('400 — invalid customerId (not a uuid)', async () => {
    const res = await request(app).post('/orders').send({ ...validPayload, customerId: 'not-a-uuid' });
    expect(res.status).toBe(400);
  });

  it('403 — customer is inactive', async () => {
    MockService.prototype.create.mockResolvedValue({ ok: false, reason: 'CUSTOMER_INACTIVE' });
    const res = await request(app).post('/orders').send(validPayload);
    expect(res.status).toBe(403);
  });

  it('404 — disk not found', async () => {
    MockService.prototype.create.mockResolvedValue({ ok: false, reason: 'DISK_NOT_FOUND' });
    const res = await request(app).post('/orders').send(validPayload);
    expect(res.status).toBe(404);
  });

  it('409 — out of stock', async () => {
    MockService.prototype.create.mockResolvedValue({ ok: false, reason: 'OUT_OF_STOCK' });
    const res = await request(app).post('/orders').send(validPayload);
    expect(res.status).toBe(409);
  });

  it('422 — stock key not found in Redis', async () => {
    MockService.prototype.create.mockResolvedValue({ ok: false, reason: 'STOCK_NOT_FOUND' });
    const res = await request(app).post('/orders').send(validPayload);
    expect(res.status).toBe(422);
  });

  it('500 — propagates unexpected errors', async () => {
    MockService.prototype.create.mockRejectedValue(new Error('unexpected'));
    const res = await request(app).post('/orders').send(validPayload);
    expect(res.status).toBe(500);
  });
});

describe('GET /orders', () => {
  it('200 — returns list of orders', async () => {
    MockService.prototype.list.mockResolvedValue([sampleOrder] as any);
    const res = await request(app).get('/orders');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([sampleOrder]);
  });

  it('400 — invalid date filter', async () => {
    const res = await request(app).get('/orders?from=not-a-date');
    expect(res.status).toBe(400);
  });
});

describe('GET /orders/:id', () => {
  it('200 — returns order', async () => {
    MockService.prototype.findById.mockResolvedValue(sampleOrder as any);
    const res = await request(app).get('/orders/order-1');
    expect(res.status).toBe(200);
  });

  it('404 — order not found', async () => {
    MockService.prototype.findById.mockResolvedValue(null);
    const res = await request(app).get('/orders/ghost');
    expect(res.status).toBe(404);
  });
});
