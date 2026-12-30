import { Router, type Response } from 'express';
import {
  AuthenticatedRequest,
  requireOrganizer,
} from '../auth/middleware.js';
import { registerManagementHooks } from '../events/managementHooks.js';
import { renderOrganizerEventPageForRequest } from '../events/routes.js';
import { renderForbiddenEventPage } from '../events/views.js';
import { getEventDashboardMetrics } from './dashboard.js';
import { CheckinForbiddenError, performCheckin } from './service.js';
import {
  renderCheckinSection,
  renderEventDashboardSection,
} from './views.js';

export function createCheckinRouter(): Router {
  registerManagementHooks({
    renderDashboard: async (event) => {
      const metrics = await getEventDashboardMetrics(event.id);
      return renderEventDashboardSection(metrics);
    },
    renderCheckin: (event, opts) => renderCheckinSection(event, opts),
  });

  const router = Router();

  router.post(
    '/organizer/events/:id/checkin',
    requireOrganizer,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const eventId = String(req.params.id ?? '');
      const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';

      try {
        const result = await performCheckin(user.id, eventId, rawCode);
        await renderOrganizerEventPageForRequest(req, res, eventId, {
          checkinMessage: result.message,
          checkinOk: result.ok,
        });
      } catch (err) {
        if (err instanceof CheckinForbiddenError) {
          res.status(403).send(renderForbiddenEventPage(user));
          return;
        }
        throw err;
      }
    },
  );

  return router;
}
