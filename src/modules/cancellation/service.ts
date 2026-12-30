import { withTransaction } from '../../db/pool.js';
import type { EventStatus } from '../events/occupancy.js';

export class CancelEventError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'CancelEventError';
  }
}

export interface CancelEventResult {
  eventId: string;
  refundedCount: number;
  cancelledCount: number;
}

export async function cancelEvent(
  organizerId: string,
  eventId: string,
): Promise<CancelEventResult> {
  return withTransaction(async (client) => {
    const eventRes = await client.query<{
      id: string;
      organizer_id: string;
      status: EventStatus;
    }>(
      `SELECT id, organizer_id, status
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [eventId],
    );

    const event = eventRes.rows[0];
    if (!event || event.organizer_id !== organizerId) {
      throw new CancelEventError('Acesso negado.', 403);
    }

    if (event.status === 'cancelled') {
      throw new CancelEventError('Este evento já foi cancelado.', 409);
    }

    if (event.status !== 'published') {
      throw new CancelEventError(
        'Apenas eventos publicados podem ser cancelados.',
        409,
      );
    }

    await client.query(
      `UPDATE events
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1`,
      [eventId],
    );

    const refundedRes = await client.query(
      `UPDATE tickets
       SET status = 'refunded', updated_at = NOW()
       WHERE event_id = $1 AND status = 'confirmed'`,
      [eventId],
    );

    const cancelledRes = await client.query(
      `UPDATE tickets
       SET status = 'cancelled', updated_at = NOW()
       WHERE event_id = $1 AND status = 'pending'`,
      [eventId],
    );

    return {
      eventId,
      refundedCount: refundedRes.rowCount ?? 0,
      cancelledCount: cancelledRes.rowCount ?? 0,
    };
  });
}
