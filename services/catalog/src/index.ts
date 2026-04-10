import { config } from 'dotenv';
config({ path: '../../.env' });

import express from 'express';
import { diskRoutes } from './routes/disks.routes';
import { errorHandler } from './middleware/error.middleware';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'catalog' }));
app.use('/disks', diskRoutes);
app.use(errorHandler);

const PORT = process.env.PORT ?? 3001;
app.listen(PORT, () => {
  console.log(`[catalog] listening on port ${PORT}`);
});

export default app;
