import { withTransaction } from '../../db/pool.js';
import type { EventStatus } from '../events/occupancy.js';
import type { TicketStatus } from '../purchases/service.js';

export class CheckinForbiddenError extends Error {
  public readonly statusCode = 403;

  constructor(message = 'Acesso negado.') {
    super(message);
    this.name = 'CheckinForbiddenError';
  }
}

export interface CheckinResult {
  ok: boolean;
  message: string;
}

export async function performCheckin(
  organizerId: string,
  eventId: string,
  rawCode: string,
): Promise<CheckinResult> {
  return withTransaction(async (client) => {
    const eventRes = await client.query<{ id: string; status: EventStatus }>(
      `SELECT id, status
       FROM events
       WHERE id = $1 AND organizer_id = $2
       FOR SHARE`,
      [eventId, organizerId],
    );

    const event = eventRes.rows[0];
    if (!event) {
      throw new CheckinForbiddenError();
    }

    const normalizedCode = rawCode.trim().toUpperCase();
    if (!normalizedCode) {
      return {
        ok: false,
        message: 'Ingresso inválido para este evento',
      };
    }

    const ticketRes = await client.query<{
      id: string;
      status: TicketStatus;
      checked_in: boolean;
    }>(
      `SELECT id, status, checked_in
       FROM tickets
       WHERE event_id = $1 AND UPPER(code) = $2
       FOR UPDATE`,
      [eventId, normalizedCode],
    );

    const ticket = ticketRes.rows[0];

    // Ordem estrita definida em R10:
    // 1. Código não existe ou pertence a outro evento
    if (!ticket) {
      return {
        ok: false,
        message: 'Ingresso inválido para este evento',
      };
    }

    // 2. Evento cancelado
    if (event.status === 'cancelled') {
      return {
        ok: false,
        message: 'Evento cancelado',
      };
    }

    // 3. Ingresso não confirmado (pendente, recusado, cancelado, estornado)
    if (ticket.status !== 'confirmed') {
      return {
        ok: false,
        message: 'Ingresso não confirmado',
      };
    }

    // 4. Ingresso já utilizado
    if (ticket.checked_in) {
      return {
        ok: false,
        message: 'Ingresso já utilizado',
      };
    }

    // 5. Entrada liberada
    await client.query(
      `UPDATE tickets
       SET checked_in = TRUE,
           checked_in_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [ticket.id],
    );

    return {
      ok: true,
      message: 'Entrada liberada',
    };
  });
}
