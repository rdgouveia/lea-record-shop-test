jest.mock('../services/customers.service');

import request from 'supertest';
import express from 'express';
import { CustomersService } from '../services/customers.service';
import { customerRoutes } from '../routes/customers.routes';
import { errorHandler } from '../middleware/error.middleware';

const app = express();
app.use(express.json());
app.use('/customers', customerRoutes);
app.use(errorHandler);

const MockService = CustomersService as jest.MockedClass<typeof CustomersService>;

const sampleCustomer = {
  id: 'cust-1',
  document: '123.456.789-00',
  fullName: 'Ada Lovelace',
  birthDate: '1815-12-10',
  email: 'ada@example.com',
  phone: '+55 11 91234-5678',
  active: true,
};

const validPayload = {
  document: '123.456.789-00',
  fullName: 'Ada Lovelace',
  birthDate: '1815-12-10',
  email: 'ada@example.com',
  phone: '+55 11 91234-5678',
};

beforeEach(() => jest.clearAllMocks());

describe('POST /customers', () => {
  it('201 — creates customer', async () => {
    MockService.prototype.create.mockResolvedValue(sampleCustomer as any);
    const res = await request(app).post('/customers').send(validPayload);
    expect(res.status).toBe(201);
    expect(res.body).toEqual(sampleCustomer);
  });

  it('400 — missing required fields', async () => {
    const res = await request(app).post('/customers').send({ fullName: 'Ada' });
    expect(res.status).toBe(400);
  });

  it('400 — invalid email', async () => {
    const res = await request(app).post('/customers').send({ ...validPayload, email: 'not-an-email' });
    expect(res.status).toBe(400);
  });

  it('409 — duplicate document or email', async () => {
    MockService.prototype.create.mockRejectedValue(new Error('DUPLICATE'));
    const res = await request(app).post('/customers').send(validPayload);
    expect(res.status).toBe(409);
  });

  it('500 — propagates unexpected errors', async () => {
    MockService.prototype.create.mockRejectedValue(new Error('unexpected'));
    const res = await request(app).post('/customers').send(validPayload);
    expect(res.status).toBe(500);
  });
});

describe('GET /customers/:id', () => {
  it('200 — returns customer', async () => {
    MockService.prototype.findById.mockResolvedValue(sampleCustomer as any);
    const res = await request(app).get('/customers/cust-1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(sampleCustomer);
  });

  it('404 — customer not found', async () => {
    MockService.prototype.findById.mockResolvedValue(null);
    const res = await request(app).get('/customers/ghost');
    expect(res.status).toBe(404);
  });
});

describe('PUT /customers/:id', () => {
  it('200 — updates customer', async () => {
    MockService.prototype.update.mockResolvedValue({ ...sampleCustomer, fullName: 'Ada King' } as any);
    const res = await request(app).put('/customers/cust-1').send({ fullName: 'Ada King' });
    expect(res.status).toBe(200);
  });

  it('400 — invalid email', async () => {
    const res = await request(app).put('/customers/cust-1').send({ email: 'bad' });
    expect(res.status).toBe(400);
  });

  it('404 — customer not found', async () => {
    MockService.prototype.update.mockResolvedValue(null);
    const res = await request(app).put('/customers/ghost').send({ fullName: 'Ghost' });
    expect(res.status).toBe(404);
  });

  it('409 — duplicate document or email', async () => {
    MockService.prototype.update.mockRejectedValue(new Error('DUPLICATE'));
    const res = await request(app).put('/customers/cust-1').send({ email: 'taken@example.com' });
    expect(res.status).toBe(409);
  });
});

describe('PATCH /customers/:id/deactivate', () => {
  it('200 — deactivates customer', async () => {
    MockService.prototype.deactivate.mockResolvedValue({ ...sampleCustomer, active: false } as any);
    const res = await request(app).patch('/customers/cust-1/deactivate');
    expect(res.status).toBe(200);
    expect(res.body.active).toBe(false);
  });

  it('404 — customer not found', async () => {
    MockService.prototype.deactivate.mockResolvedValue(null);
    const res = await request(app).patch('/customers/ghost/deactivate');
    expect(res.status).toBe(404);
  });
});
