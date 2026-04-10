jest.mock('../services/disks.service');

import request from 'supertest';
import express from 'express';
import { DisksService } from '../services/disks.service';
import { diskRoutes } from '../routes/disks.routes';
import { errorHandler } from '../middleware/error.middleware';

const app = express();
app.use(express.json());
app.use('/disks', diskRoutes);
app.use(errorHandler);

const MockService = DisksService as jest.MockedClass<typeof DisksService>;

const sampleDisk = {
  id: 'disk-1',
  name: 'Kind of Blue',
  artist: 'Miles Davis',
  releaseYear: 1959,
  style: 'Jazz',
  quantity: 10,
};

const validPayload = { name: 'Kind of Blue', artist: 'Miles Davis', releaseYear: 1959, style: 'Jazz', quantity: 10 };

beforeEach(() => jest.clearAllMocks());

describe('GET /disks', () => {
  it('200 — returns list of disks', async () => {
    MockService.prototype.list.mockResolvedValue([sampleDisk]);
    const res = await request(app).get('/disks');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([sampleDisk]);
  });

  it('400 — invalid releaseYear query param', async () => {
    const res = await request(app).get('/disks?releaseYear=abc');
    expect(res.status).toBe(400);
  });

  it('500 — propagates unexpected errors', async () => {
    MockService.prototype.list.mockRejectedValue(new Error('unexpected'));
    const res = await request(app).get('/disks');
    expect(res.status).toBe(500);
  });
});

describe('POST /disks', () => {
  it('201 — creates disk', async () => {
    MockService.prototype.create.mockResolvedValue(sampleDisk as any);
    const res = await request(app).post('/disks').send(validPayload);
    expect(res.status).toBe(201);
    expect(res.body).toEqual(sampleDisk);
  });

  it('400 — missing required fields', async () => {
    const res = await request(app).post('/disks').send({ name: 'Only Name' });
    expect(res.status).toBe(400);
  });

  it('409 — duplicate name+artist', async () => {
    MockService.prototype.create.mockRejectedValue(new Error('DUPLICATE'));
    const res = await request(app).post('/disks').send(validPayload);
    expect(res.status).toBe(409);
  });
});

describe('GET /disks/:id', () => {
  it('200 — returns disk', async () => {
    MockService.prototype.findById.mockResolvedValue(sampleDisk as any);
    const res = await request(app).get('/disks/disk-1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(sampleDisk);
  });

  it('404 — disk not found', async () => {
    MockService.prototype.findById.mockResolvedValue(null);
    const res = await request(app).get('/disks/ghost');
    expect(res.status).toBe(404);
  });
});

describe('PUT /disks/:id', () => {
  it('200 — updates disk', async () => {
    MockService.prototype.update.mockResolvedValue({ ...sampleDisk, quantity: 20 } as any);
    const res = await request(app).put('/disks/disk-1').send({ quantity: 20 });
    expect(res.status).toBe(200);
  });

  it('400 — invalid payload', async () => {
    const res = await request(app).put('/disks/disk-1').send({ quantity: -5 });
    expect(res.status).toBe(400);
  });

  it('404 — disk not found', async () => {
    MockService.prototype.update.mockResolvedValue(null);
    const res = await request(app).put('/disks/ghost').send({ quantity: 20 });
    expect(res.status).toBe(404);
  });

  it('409 — duplicate name+artist', async () => {
    MockService.prototype.update.mockRejectedValue(new Error('DUPLICATE'));
    const res = await request(app).put('/disks/disk-1').send({ name: 'Existing' });
    expect(res.status).toBe(409);
  });
});

describe('DELETE /disks/:id', () => {
  it('204 — removes disk', async () => {
    MockService.prototype.remove.mockResolvedValue(undefined);
    const res = await request(app).delete('/disks/disk-1');
    expect(res.status).toBe(204);
  });

  it('500 — propagates unexpected errors', async () => {
    MockService.prototype.remove.mockRejectedValue(new Error('unexpected'));
    const res = await request(app).delete('/disks/disk-1');
    expect(res.status).toBe(500);
  });
});
