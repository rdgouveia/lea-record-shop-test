import { config } from 'dotenv';
config({ path: '../../.env' });

import express from 'express';
import { customerRoutes } from './routes/customers.routes';
import { errorHandler } from './middleware/error.middleware';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'customers' }));
app.use('/customers', customerRoutes);
app.use(errorHandler);

const PORT = process.env.PORT ?? 3002;
app.listen(PORT, () => {
  console.log(`[customers] listening on port ${PORT}`);
});

export default app;
