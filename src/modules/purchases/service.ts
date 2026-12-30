import crypto from 'node:crypto';
import { getPool, withTransaction } from '../../db/pool.js';
import { isValidCardNumber, scheduleGatewayProcessing } from './gateway.js';

export type TicketStatus =
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'refunded';

export type TicketChannel = 'storefront' | 'partner';

export interface TicketRecord {
  id: string;
  eventId: string;
  userId: string | null;
  buyerEmail: string;
  code: string;
  status: TicketStatus;
  priceCentsPaid: number;
  checkedIn: boolean;
  checkedInAt: Date | null;
  channel: TicketChannel;
  createdAt: Date;
  updatedAt: Date;
}

export interface ParticipantTicketView {
  id: string;
  eventId: string;
  eventName: string;
  eventStartsAt: Date;
  code: string;
  status: TicketStatus;
  priceCentsPaid: number;
  checkedIn: boolean;
  createdAt: Date;
}

export class InvalidCardError extends Error {
  constructor(message = 'Número do cartão inválido. Informe 16 dígitos.') {
    super(message);
    this.name = 'InvalidCardError';
  }
}

export class EventNotAvailableError extends Error {
  constructor(message = 'Evento não disponível para compra.') {
    super(message);
    this.name = 'EventNotAvailableError';
  }
}

export class SoldOutError extends Error {
  constructor(message = 'Ingressos esgotados') {
    super(message);
    this.name = 'SoldOutError';
  }
}

export function formatTicketStatusLabel(status: TicketStatus): string {
  switch (status) {
    case 'pending':
      return 'pendente';
    case 'confirmed':
      return 'confirmado';
    case 'declined':
      return 'recusado';
    case 'cancelled':
      return 'cancelado';
    case 'refunded':
      return 'estornado';
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTicketCode(): string {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return code;
}

interface RawTicketRow {
  id: string;
  event_id: string;
  user_id: string | null;
  buyer_email: string;
  code: string;
  status: TicketStatus;
  price_cents_paid: number;
  checked_in: boolean;
  checked_in_at: Date | null;
  channel: TicketChannel;
  created_at: Date;
  updated_at: Date;
}

function mapTicketRow(row: RawTicketRow): TicketRecord {
  return {
    id: row.id,
    eventId: row.event_id,
    userId: row.user_id,
    buyerEmail: row.buyer_email,
    code: row.code,
    status: row.status,
    priceCentsPaid: Number(row.price_cents_paid),
    checkedIn: Boolean(row.checked_in),
    checkedInAt: row.checked_in_at ? new Date(row.checked_in_at) : null,
    channel: row.channel,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export async function purchaseTicket(input: {
  eventId: string;
  userId: string | null;
  buyerEmail: string;
  cardNumber: string;
  channel: TicketChannel;
}): Promise<TicketRecord> {
  const cardNumber = input.cardNumber.trim();
  if (!isValidCardNumber(cardNumber)) {
    throw new InvalidCardError();
  }

  const ticket = await withTransaction(async (client) => {
    // Row-level lock on the event serializes all concurrent purchases for this event (R07).
    const eventRes = await client.query<{
      id: string;
      capacity: number;
      price_cents: number;
      status: string;
    }>(
      `SELECT id, capacity, price_cents, status
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [input.eventId],
    );

    const event = eventRes.rows[0];
    if (!event || event.status !== 'published') {
      throw new EventNotAvailableError();
    }

    const occupiedRes = await client.query<{ occupied: number }>(
      `SELECT COUNT(*)::int AS occupied
       FROM tickets
       WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [input.eventId],
    );
    const occupied = occupiedRes.rows[0]?.occupied ?? 0;

    if (occupied >= Number(event.capacity)) {
      throw new SoldOutError();
    }

    const id = `tkt_${crypto.randomBytes(4).toString('hex')}`;
    const code = generateTicketCode();

    const insertRes = await client.query<RawTicketRow>(
      `INSERT INTO tickets (
         id, event_id, user_id, buyer_email, code, status, price_cents_paid, channel
       )
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7)
       RETURNING *`,
      [
        id,
        input.eventId,
        input.userId,
        input.buyerEmail.trim().toLowerCase(),
        code,
        Number(event.price_cents),
        input.channel,
      ],
    );

    return mapTicketRow(insertRes.rows[0]!);
  });

  // Trigger async simulated gateway only after DB transaction commits (R06/R08).
  scheduleGatewayProcessing(ticket.id, cardNumber);

  return ticket;
}

export async function listParticipantTickets(
  userId: string,
): Promise<ParticipantTicketView[]> {
  const result = await getPool().query<{
    id: string;
    event_id: string;
    event_name: string;
    event_starts_at: Date;
    code: string;
    status: TicketStatus;
    price_cents_paid: number;
    checked_in: boolean;
    created_at: Date;
  }>(
    `SELECT
       t.id,
       t.event_id,
       e.name AS event_name,
       e.starts_at AS event_starts_at,
       t.code,
       t.status,
       t.price_cents_paid,
       t.checked_in,
       t.created_at
     FROM tickets t
     JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1
     ORDER BY t.created_at DESC`,
    [userId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    eventId: row.event_id,
    eventName: row.event_name,
    eventStartsAt: new Date(row.event_starts_at),
    code: row.code,
    status: row.status,
    priceCentsPaid: Number(row.price_cents_paid),
    checkedIn: Boolean(row.checked_in),
    createdAt: new Date(row.created_at),
  }));
}

export async function getTicketById(
  ticketId: string,
): Promise<TicketRecord | null> {
  const result = await getPool().query<RawTicketRow>(
    `SELECT * FROM tickets WHERE id = $1`,
    [ticketId],
  );
  const row = result.rows[0];
  return row ? mapTicketRow(row) : null;
}
