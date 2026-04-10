import { Router } from 'express';
import { OrdersController } from '../controllers/orders.controller';

const router = Router();
const controller = new OrdersController();

router.post('/', controller.create);
router.get('/', controller.list);
router.get('/:id', controller.findById);

export const orderRoutes = router;
