import { Router } from 'express';
import { authGuard } from '../../middleware/authGuard.js';
import { createHelpTicket, getMyHelpTickets } from './helpTicketsController.js';

const router = Router();

router.use(authGuard);
router.post('/', createHelpTicket);
router.get('/my', getMyHelpTickets);

export default router;
