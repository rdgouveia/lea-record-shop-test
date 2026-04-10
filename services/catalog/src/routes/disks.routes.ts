import { Router } from 'express';
import { DisksController } from '../controllers/disks.controller';

const router = Router();
const controller = new DisksController();

router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id', controller.findById);
router.put('/:id', controller.update);
router.delete('/:id', controller.remove);

export const diskRoutes = router;
