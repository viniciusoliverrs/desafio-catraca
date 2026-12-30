import type { Pool, PoolClient } from 'pg';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export async function getOccupiedSeats(
  db: Pool | PoolClient,
  eventId: string,
): Promise<number> {
  const tableCheck = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'tickets'
     ) AS exists`,
  );
  if (!tableCheck.rows[0]?.exists) {
    return 0;
  }

  const result = await db.query<{ occupied: number }>(
    `SELECT COUNT(*)::int AS occupied
     FROM tickets
     WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return result.rows[0]?.occupied ?? 0;
}

export function computeAvailableSeats(
  status: EventStatus,
  capacity: number,
  occupiedSeats: number,
): number {
  if (status === 'cancelled') {
    return 0;
  }
  return Math.max(0, capacity - occupiedSeats);
}
