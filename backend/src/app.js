import express from 'express';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { checkRequestOrigin } from './middleware/requestOrigin.js';
import healthRoutes from './routes/health.routes.js';
import monitorRoutes from './routes/monitor.routes.js';

const app = express();

app.disable('x-powered-by');
app.use(checkRequestOrigin);
app.use(express.json({ limit: '16kb', inflate: false }));
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/monitors', monitorRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
