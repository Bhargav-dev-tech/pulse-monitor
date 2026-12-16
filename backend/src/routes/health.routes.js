import { Router } from 'express';
import { isDatabaseReady } from '../config/database.js';

const router = Router();

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!(await isDatabaseReady())) {
    return res.status(503).json({
      error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable.' },
    });
  }

  res.json({ data: { status: 'ok' } });
});

export default router;
