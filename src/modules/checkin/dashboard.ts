import { getPool } from '../../db/pool.js';
import type { EventStatus } from '../events/occupancy.js';

export interface EventDashboardMetrics {
  confirmed: number;
  pending: number;
  checkedIn: number;
  refunded: number;
  revenueCents: number;
  availableSeats: number;
}

interface RawDashboardRow {
  capacity: number;
  status: EventStatus;
  confirmed: number;
  pending: number;
  checked_in: number;
  refunded: number;
  revenue_cents: string | number;
}

export async function getEventDashboardMetrics(
  eventId: string,
): Promise<EventDashboardMetrics> {
  const result = await getPool().query<RawDashboardRow>(
    `SELECT
       e.capacity,
       e.status,
       COUNT(t.id) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
       COUNT(t.id) FILTER (WHERE t.status = 'pending')::int AS pending,
       COUNT(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in = TRUE)::int AS checked_in,
       COUNT(t.id) FILTER (WHERE t.status = 'refunded')::int AS refunded,
       COALESCE(SUM(t.price_cents_paid) FILTER (WHERE t.status = 'confirmed'), 0)::bigint AS revenue_cents
     FROM events e
     LEFT JOIN tickets t ON t.event_id = e.id
     WHERE e.id = $1
     GROUP BY e.id, e.capacity, e.status`,
    [eventId],
  );

  const row = result.rows[0];
  if (!row) {
    return {
      confirmed: 0,
      pending: 0,
      checkedIn: 0,
      refunded: 0,
      revenueCents: 0,
      availableSeats: 0,
    };
  }

  const confirmed = Number(row.confirmed);
  const pending = Number(row.pending);
  const checkedIn = Number(row.checked_in);
  const refunded = Number(row.refunded);
  const revenueCents = Number(row.revenue_cents);
  const availableSeats =
    row.status === 'cancelled'
      ? 0
      : Math.max(0, Number(row.capacity) - (confirmed + pending));

  return {
    confirmed,
    pending,
    checkedIn,
    refunded,
    revenueCents,
    availableSeats,
  };
}
