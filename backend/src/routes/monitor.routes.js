import { Router } from 'express';
import { create, getById, list, remove, update } from '../controllers/monitor.controller.js';

const router = Router();

router.post('/', create);
router.get('/', list);
router.get('/:id', getById);
router.patch('/:id', update);
router.delete('/:id', remove);

export default router;
