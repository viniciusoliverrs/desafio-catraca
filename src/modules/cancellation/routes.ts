import { Router, type Response } from 'express';
import {
  AuthenticatedRequest,
  requireOrganizer,
} from '../auth/middleware.js';
import { registerManagementHooks } from '../events/managementHooks.js';
import { renderOrganizerEventPageForRequest } from '../events/routes.js';
import { renderForbiddenEventPage } from '../events/views.js';
import { cancelEvent, CancelEventError } from './service.js';
import { renderCancellationAction } from './views.js';

export function createCancellationRouter(): Router {
  registerManagementHooks({
    renderCancellation: renderCancellationAction,
  });

  const router = Router();

  // Cancelamento irreversível de evento (R11, R13)
  router.post(
    '/organizer/events/:id/cancel',
    requireOrganizer,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const eventId = String(req.params.id ?? '');

      try {
        const result = await cancelEvent(user.id, eventId);
        const message = `Evento cancelado de forma irreversível (${result.refundedCount} estornado(s), ${result.cancelledCount} pendente(s) cancelado(s)).`;
        res.redirect(
          `/organizer/events/${eventId}?success=${encodeURIComponent(message)}`,
        );
      } catch (err) {
        if (err instanceof CancelEventError) {
          if (err.statusCode === 403) {
            res.status(403).send(renderForbiddenEventPage(user));
            return;
          }
          await renderOrganizerEventPageForRequest(req, res, eventId, {
            statusCode: err.statusCode,
            flashError: err.message,
          });
          return;
        }
        throw err;
      }
    },
  );

  return router;
}
