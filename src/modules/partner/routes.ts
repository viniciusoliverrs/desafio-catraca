import { Router, type Request, type Response } from 'express';
import { requirePartnerApiKey } from '../auth/middleware.js';
import {
  EventNotAvailableError,
  InvalidCardError,
  SoldOutError,
} from '../purchases/service.js';
import {
  createPartnerPurchase,
  getPartnerTicket,
  listPartnerEvents,
  validatePartnerPurchaseBody,
} from './service.js';

export function createPartnerRouter(): Router {
  const router = Router();

  router.use(requirePartnerApiKey);

  router.get('/events', async (_req: Request, res: Response) => {
    const events = await listPartnerEvents();
    res.status(200).json(events);
  });

  router.post(
    '/events/:eventId/purchases',
    async (req: Request, res: Response) => {
      const validated = validatePartnerPurchaseBody(req.body);
      if (!validated) {
        res.status(422).json({ error: 'invalid_request' });
        return;
      }

      const eventId = String(req.params.eventId ?? '');

      try {
        const purchase = await createPartnerPurchase(eventId, validated);
        res.status(202).json(purchase);
      } catch (err) {
        if (err instanceof InvalidCardError) {
          res.status(422).json({ error: 'invalid_request' });
          return;
        }
        if (err instanceof EventNotAvailableError) {
          res.status(404).json({ error: 'event_not_available' });
          return;
        }
        if (err instanceof SoldOutError) {
          res.status(409).json({ error: 'sold_out' });
          return;
        }
        throw err;
      }
    },
  );

  router.get('/tickets/:ticketId', async (req: Request, res: Response) => {
    const ticketId = String(req.params.ticketId ?? '');
    const ticket = await getPartnerTicket(ticketId);
    if (!ticket) {
      res.status(404).json({ error: 'ticket_not_found' });
      return;
    }

    res.status(200).json(ticket);
  });

  return router;
}
