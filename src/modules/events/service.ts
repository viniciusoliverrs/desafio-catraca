import crypto from 'node:crypto';
import { getPool, withTransaction } from '../../db/pool.js';
import {
  computeAvailableSeats,
  EventStatus,
  getOccupiedSeats,
} from './occupancy.js';

export interface EventRecord {
  id: string;
  organizerId: string;
  name: string;
  startsAt: Date;
  location: string;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface EventWithAvailability extends EventRecord {
  occupiedSeats: number;
  availableSeats: number;
}

export class EventError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'EventError';
  }
}

interface RawEventRow {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  location: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
}

function mapEventRow(row: RawEventRow): EventRecord {
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    startsAt: new Date(row.starts_at),
    location: row.location,
    capacity: Number(row.capacity),
    priceCents: Number(row.price_cents),
    status: row.status,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export function parseBrlToCents(input: string): number | null {
  const cleaned = input
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s+/g, '');
  if (!cleaned) return null;

  // Handle formats like "1.200,50", "100,00", "100.00", "100"
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Brazilian format with thousand separator: 1.200,50
    normalized = cleaned.replaceAll('.', '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  const cents = Math.round(parsed * 100);
  return cents > 0 ? cents : null;
}

export function parseCapacity(input: string | number): number | null {
  const raw = typeof input === 'number' ? String(input) : input.trim();
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}

export function parseFutureDate(input: string): Date | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.getTime() <= Date.now()) return null;
  return parsed;
}

export interface EventMutationInput {
  name: string;
  startsAt: string;
  location: string;
  capacity: string | number;
  price: string;
}

function validateEventInput(input: EventMutationInput): {
  name: string;
  startsAt: Date;
  location: string;
  capacity: number;
  priceCents: number;
} {
  const name = input.name.trim();
  const location = input.location.trim();

  if (!name) {
    throw new EventError('O nome do evento é obrigatório.', 422);
  }
  if (!location) {
    throw new EventError('O local do evento é obrigatório.', 422);
  }

  const startsAt = parseFutureDate(input.startsAt);
  if (!startsAt) {
    throw new EventError(
      'A data e hora de início precisam estar no futuro.',
      422,
    );
  }

  const capacity = parseCapacity(input.capacity);
  if (capacity === null) {
    throw new EventError(
      'A lotação deve ser um número inteiro maior ou igual a 1.',
      422,
    );
  }

  const priceCents = parseBrlToCents(input.price);
  if (priceCents === null) {
    throw new EventError(
      'O preço deve ser um valor em reais maior que zero.',
      422,
    );
  }

  return { name, startsAt, location, capacity, priceCents };
}

export async function createEvent(
  organizerId: string,
  input: EventMutationInput,
): Promise<EventRecord> {
  const validated = validateEventInput(input);
  const id = `evt_${crypto.randomBytes(4).toString('hex')}`;

  const result = await getPool().query<RawEventRow>(
    `INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
     RETURNING *`,
    [
      id,
      organizerId,
      validated.name,
      validated.startsAt,
      validated.location,
      validated.capacity,
      validated.priceCents,
    ],
  );

  return mapEventRow(result.rows[0]!);
}

export async function listOrganizerEvents(
  organizerId: string,
): Promise<EventWithAvailability[]> {
  const pool = getPool();
  const result = await pool.query<RawEventRow>(
    `SELECT * FROM events
     WHERE organizer_id = $1
     ORDER BY created_at DESC`,
    [organizerId],
  );

  const enriched: EventWithAvailability[] = [];
  for (const row of result.rows) {
    const event = mapEventRow(row);
    const occupiedSeats = await getOccupiedSeats(pool, event.id);
    enriched.push({
      ...event,
      occupiedSeats,
      availableSeats: computeAvailableSeats(
        event.status,
        event.capacity,
        occupiedSeats,
      ),
    });
  }
  return enriched;
}

export async function getOrganizerEvent(
  organizerId: string,
  eventId: string,
): Promise<EventWithAvailability | null> {
  const pool = getPool();
  const result = await pool.query<RawEventRow>(
    `SELECT * FROM events
     WHERE id = $1 AND organizer_id = $2`,
    [eventId, organizerId],
  );
  const row = result.rows[0];
  if (!row) return null;

  const event = mapEventRow(row);
  const occupiedSeats = await getOccupiedSeats(pool, event.id);
  return {
    ...event,
    occupiedSeats,
    availableSeats: computeAvailableSeats(
      event.status,
      event.capacity,
      occupiedSeats,
    ),
  };
}

export async function updateEvent(
  organizerId: string,
  eventId: string,
  input: EventMutationInput,
): Promise<EventRecord> {
  const validated = validateEventInput(input);

  return withTransaction(async (client) => {
    const result = await client.query<RawEventRow>(
      `SELECT * FROM events WHERE id = $1 FOR UPDATE`,
      [eventId],
    );
    const row = result.rows[0];
    if (!row || row.organizer_id !== organizerId) {
      throw new EventError('Acesso negado.', 403);
    }
    if (row.status === 'cancelled') {
      throw new EventError('Evento cancelado não pode ser editado.', 409);
    }

    const occupied = await getOccupiedSeats(client, eventId);
    if (validated.capacity < occupied) {
      throw new EventError(
        `A lotação não pode ser menor que as vagas ocupadas (${occupied}).`,
        422,
      );
    }

    const updated = await client.query<RawEventRow>(
      `UPDATE events
       SET name = $1,
           starts_at = $2,
           location = $3,
           capacity = $4,
           price_cents = $5,
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        validated.name,
        validated.startsAt,
        validated.location,
        validated.capacity,
        validated.priceCents,
        eventId,
      ],
    );

    return mapEventRow(updated.rows[0]!);
  });
}

export async function publishEvent(
  organizerId: string,
  eventId: string,
): Promise<EventRecord> {
  return withTransaction(async (client) => {
    const result = await client.query<RawEventRow>(
      `SELECT * FROM events WHERE id = $1 FOR UPDATE`,
      [eventId],
    );
    const row = result.rows[0];
    if (!row || row.organizer_id !== organizerId) {
      throw new EventError('Acesso negado.', 403);
    }
    if (row.status === 'cancelled') {
      throw new EventError('Evento cancelado não pode ser republicado.', 409);
    }
    if (row.status === 'published') {
      return mapEventRow(row);
    }

    const updated = await client.query<RawEventRow>(
      `UPDATE events
       SET status = 'published', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [eventId],
    );
    return mapEventRow(updated.rows[0]!);
  });
}

export async function listPublishedEvents(): Promise<EventWithAvailability[]> {
  const pool = getPool();
  const result = await pool.query<RawEventRow>(
    `SELECT * FROM events
     WHERE status = 'published'
     ORDER BY starts_at ASC`,
  );

  const enriched: EventWithAvailability[] = [];
  for (const row of result.rows) {
    const event = mapEventRow(row);
    const occupiedSeats = await getOccupiedSeats(pool, event.id);
    enriched.push({
      ...event,
      occupiedSeats,
      availableSeats: computeAvailableSeats(
        event.status,
        event.capacity,
        occupiedSeats,
      ),
    });
  }
  return enriched;
}
