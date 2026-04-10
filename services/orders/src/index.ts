import { config } from 'dotenv';
config({ path: '../../.env' });

import express from 'express';
import { orderRoutes } from './routes/orders.routes';
import { errorHandler } from './middleware/error.middleware';
import { startOrderWorker } from './workers/orders.worker';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'orders' }));
app.use('/orders', orderRoutes);
app.use(errorHandler);

startOrderWorker();

const PORT = process.env.PORT ?? 3003;
app.listen(PORT, () => {
  console.log(`[orders] listening on port ${PORT}`);
});

export default app;
