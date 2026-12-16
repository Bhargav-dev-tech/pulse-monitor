import express from 'express';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import healthRoutes from './routes/health.routes.js';

const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb', inflate: false }));
app.use('/api/v1/health', healthRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
