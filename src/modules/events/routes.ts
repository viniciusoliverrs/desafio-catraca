import { Router, type Response } from 'express';
import {
  AuthenticatedRequest,
  requireOrganizer,
} from '../auth/middleware.js';
import { getManagementHooks } from './managementHooks.js';
import {
  createEvent,
  EventError,
  getOrganizerEvent,
  listOrganizerEvents,
  listPublishedEvents,
  publishEvent,
  updateEvent,
} from './service.js';
import {
  renderEventManagementPage,
  renderForbiddenEventPage,
  renderNewEventPage,
  renderOrganizerEventsPage,
  renderStorefrontPage,
} from './views.js';

export async function renderOrganizerEventPageForRequest(
  req: AuthenticatedRequest,
  res: Response,
  eventId: string,
  extra?: {
    statusCode?: number;
    flashError?: string;
    flashSuccess?: string;
    checkinMessage?: string;
    checkinOk?: boolean;
    formValues?: {
      name?: string;
      startsAt?: string;
      location?: string;
      capacity?: string;
      price?: string;
    };
  },
): Promise<void> {
  const user = req.user!;
  const event = await getOrganizerEvent(user.id, eventId);
  if (!event) {
    res.status(403).send(renderForbiddenEventPage(user));
    return;
  }

  const hooks = getManagementHooks();
  const dashboardHtml = hooks.renderDashboard
    ? await hooks.renderDashboard(event)
    : undefined;
  const checkinHtml = hooks.renderCheckin
    ? hooks.renderCheckin(event, {
        checkinMessage: extra?.checkinMessage,
        checkinOk: extra?.checkinOk,
      })
    : undefined;
  const cancellationHtml = hooks.renderCancellation
    ? hooks.renderCancellation(event)
    : undefined;

  res.status(extra?.statusCode ?? 200).send(
    renderEventManagementPage({
      user,
      event,
      dashboardHtml,
      checkinHtml,
      cancellationHtml,
      flashError: extra?.flashError,
      flashSuccess: extra?.flashSuccess,
      formValues: extra?.formValues,
    }),
  );
}

export function createEventsRouter(): Router {
  const router = Router();

  // Vitrine pública (R02)
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    const events = await listPublishedEvents();
    const error =
      typeof req.query.error === 'string' ? req.query.error : undefined;
    const success =
      typeof req.query.success === 'string' ? req.query.success : undefined;
    res.send(
      renderStorefrontPage({
        events,
        user: req.user,
        flashError: error,
        flashSuccess: success,
      }),
    );
  });

  // Área do organizador — lista de eventos do próprio organizador (R13)
  router.get(
    '/organizer',
    requireOrganizer,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const events = await listOrganizerEvents(user.id);
      res.send(renderOrganizerEventsPage({ events, user }));
    },
  );

  // Formulário de criação
  router.get(
    '/organizer/events/new',
    requireOrganizer,
    (req: AuthenticatedRequest, res: Response) => {
      res.send(renderNewEventPage({ user: req.user! }));
    },
  );

  // Criação de evento (R01, R02)
  router.post(
    '/organizer/events',
    requireOrganizer,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const values = {
        name: typeof req.body?.name === 'string' ? req.body.name : '',
        startsAt:
          typeof req.body?.startsAt === 'string' ? req.body.startsAt : '',
        location:
          typeof req.body?.location === 'string' ? req.body.location : '',
        capacity:
          typeof req.body?.capacity === 'string' ? req.body.capacity : '',
        price: typeof req.body?.price === 'string' ? req.body.price : '',
      };

      try {
        const event = await createEvent(user.id, values);
        res.redirect(`/organizer/events/${event.id}`);
      } catch (err) {
        if (err instanceof EventError) {
          res.status(err.statusCode).send(
            renderNewEventPage({
              user,
              values,
              error: err.message,
            }),
          );
          return;
        }
        throw err;
      }
    },
  );

  // Página de gestão do evento (R04, R13)
  router.get(
    '/organizer/events/:id',
    requireOrganizer,
    async (req: AuthenticatedRequest, res: Response) => {
      const eventId = String(req.params.id ?? '');
      const flashSuccess =
        typeof req.query.success === 'string' ? req.query.success : undefined;
      const flashError =
        typeof req.query.error === 'string' ? req.query.error : undefined;
      await renderOrganizerEventPageForRequest(req, res, eventId, {
        flashSuccess,
        flashError,
      });
    },
  );

  // Edição de evento (R01, R03, R11, R13)
  router.post(
    '/organizer/events/:id/edit',
    requireOrganizer,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const eventId = String(req.params.id ?? '');
      const values = {
        name: typeof req.body?.name === 'string' ? req.body.name : '',
        startsAt:
          typeof req.body?.startsAt === 'string' ? req.body.startsAt : '',
        location:
          typeof req.body?.location === 'string' ? req.body.location : '',
        capacity:
          typeof req.body?.capacity === 'string' ? req.body.capacity : '',
        price: typeof req.body?.price === 'string' ? req.body.price : '',
      };

      try {
        await updateEvent(user.id, eventId, values);
        res.redirect(
          `/organizer/events/${eventId}?success=${encodeURIComponent('Evento atualizado com sucesso.')}`,
        );
      } catch (err) {
        if (err instanceof EventError) {
          if (err.statusCode === 403) {
            res.status(403).send(renderForbiddenEventPage(user));
            return;
          }
          await renderOrganizerEventPageForRequest(req, res, eventId, {
            statusCode: err.statusCode,
            flashError: err.message,
            formValues: values,
          });
          return;
        }
        throw err;
      }
    },
  );

  // Publicação de evento (R02, R11, R13)
  router.post(
    '/organizer/events/:id/publish',
    requireOrganizer,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const eventId = String(req.params.id ?? '');
      try {
        await publishEvent(user.id, eventId);
        res.redirect(
          `/organizer/events/${eventId}?success=${encodeURIComponent('Evento publicado com sucesso.')}`,
        );
      } catch (err) {
        if (err instanceof EventError) {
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
