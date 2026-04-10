import { Router } from 'express';
import { CustomersController } from '../controllers/customers.controller';

const router = Router();
const controller = new CustomersController();

router.post('/', controller.create);
router.get('/:id', controller.findById);
router.put('/:id', controller.update);
router.patch('/:id/deactivate', controller.deactivate);

export const customerRoutes = router;
