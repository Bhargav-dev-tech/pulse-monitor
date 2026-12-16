import { Router } from 'express';
import { createCheck, listChecks } from '../controllers/check.controller.js';
import {
  create,
  getById,
  getStats,
  list,
  remove,
  update,
} from '../controllers/monitor.controller.js';

const router = Router();

router.post('/', create);
router.get('/', list);
router.get('/:id', getById);
router.patch('/:id', update);
router.delete('/:id', remove);
router.post('/:id/checks', createCheck);
router.get('/:id/checks', listChecks);
router.get('/:id/stats', getStats);

export default router;
