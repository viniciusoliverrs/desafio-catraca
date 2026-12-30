import { Router, type Response } from 'express';
import {
  escapeHtml,
  formatCentsToBrl,
  formatDateTime,
  renderLayout,
} from '../../views/layout.js';
import {
  AuthenticatedRequest,
  requireParticipant,
} from '../auth/middleware.js';
import type { AuthUser } from '../auth/service.js';
import { registerStorefrontHooks } from '../events/managementHooks.js';
import {
  EventWithAvailability,
  listPublishedEvents,
} from '../events/service.js';
import { renderStorefrontPage } from '../events/views.js';
import {
  EventNotAvailableError,
  formatTicketStatusLabel,
  InvalidCardError,
  listParticipantTickets,
  purchaseTicket,
  SoldOutError,
} from './service.js';

function renderStorefrontPurchaseAction(
  event: EventWithAvailability,
  user?: AuthUser,
): string {
  if (event.availableSeats <= 0) {
    return '<p class="sold-out">Ingressos esgotados</p>';
  }

  if (!user) {
    return '<p><a href="/login" class="btn">Entrar para comprar</a></p>';
  }

  if (user.role !== 'participant') {
    return '';
  }

  return `
    <form method="POST" action="/events/${escapeHtml(event.id)}/purchase" style="margin-top:12px;">
      <div class="field">
        <label for="card-${escapeHtml(event.id)}">Número do cartão (16 dígitos)</label>
        <input
          id="card-${escapeHtml(event.id)}"
          name="cardNumber"
          type="text"
          inputmode="numeric"
          placeholder="4000000000000001"
          required
        />
      </div>
      <button type="submit" class="btn">Comprar ingresso</button>
    </form>
  `;
}

export function createPurchasesRouter(): Router {
  registerStorefrontHooks({
    renderEventAction: renderStorefrontPurchaseAction,
  });

  const router = Router();

  router.post(
    '/events/:eventId/purchase',
    requireParticipant,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const eventId = String(req.params.eventId ?? '');
      const cardNumber =
        typeof req.body?.cardNumber === 'string' ? req.body.cardNumber : '';

      try {
        await purchaseTicket({
          eventId,
          userId: user.id,
          buyerEmail: user.email,
          cardNumber,
          channel: 'storefront',
        });
        res.redirect('/my-tickets');
      } catch (err) {
        const events = await listPublishedEvents();
        if (err instanceof SoldOutError) {
          res.status(409).send(
            renderStorefrontPage({
              events,
              user,
              flashError: 'Ingressos esgotados',
            }),
          );
          return;
        }
        if (err instanceof InvalidCardError) {
          res.status(422).send(
            renderStorefrontPage({
              events,
              user,
              flashError: err.message,
            }),
          );
          return;
        }
        if (err instanceof EventNotAvailableError) {
          res.status(404).send(
            renderStorefrontPage({
              events,
              user,
              flashError: err.message,
            }),
          );
          return;
        }
        throw err;
      }
    },
  );

  router.get(
    '/my-tickets',
    requireParticipant,
    async (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const tickets = await listParticipantTickets(user.id);

      const content =
        tickets.length === 0
          ? '<div class="card"><p>Você ainda não comprou nenhum ingresso.</p></div>'
          : `
            <div class="card">
              <table>
                <thead>
                  <tr>
                    <th>Evento</th>
                    <th>Data</th>
                    <th>Status</th>
                    <th>Código</th>
                    <th>Valor pago</th>
                  </tr>
                </thead>
                <tbody>
                  ${tickets
                    .map(
                      (t) => `
                    <tr>
                      <td>${escapeHtml(t.eventName)}</td>
                      <td>${escapeHtml(formatDateTime(t.eventStartsAt))}</td>
                      <td><span class="badge badge-${t.status}">${escapeHtml(formatTicketStatusLabel(t.status))}</span></td>
                      <td><span class="code">${escapeHtml(t.code)}</span></td>
                      <td>${escapeHtml(formatCentsToBrl(t.priceCentsPaid))}</td>
                    </tr>
                  `,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `;

      res.send(
        renderLayout({
          title: 'Meus ingressos',
          user,
          body: `<h1>Meus ingressos</h1>${content}`,
        }),
      );
    },
  );

  return router;
}
