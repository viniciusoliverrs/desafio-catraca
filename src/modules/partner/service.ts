import { isValidEmail } from '../auth/service.js';
import { listPublishedEvents } from '../events/service.js';
import { isValidCardNumber } from '../purchases/gateway.js';
import {
  getTicketById,
  purchaseTicket,
  type TicketStatus,
} from '../purchases/service.js';

export interface PartnerEventResponse {
  id: string;
  name: string;
  startsAt: string;
  priceCents: number;
  availableSeats: number;
}

export interface PartnerPurchaseInput {
  buyerEmail: string;
  cardNumber: string;
}

export interface PartnerPurchaseResponse {
  ticketId: string;
  code: string;
  status: TicketStatus;
}

export interface PartnerTicketResponse {
  ticketId: string;
  code: string;
  eventId: string;
  status: TicketStatus;
  checkedIn: boolean;
}

export function validatePartnerPurchaseBody(
  body: unknown,
): PartnerPurchaseInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }

  const record = body as Record<string, unknown>;
  const { buyerEmail, cardNumber } = record;

  if (typeof buyerEmail !== 'string' || typeof cardNumber !== 'string') {
    return null;
  }

  const trimmedEmail = buyerEmail.trim();
  if (!isValidEmail(trimmedEmail)) {
    return null;
  }

  if (!isValidCardNumber(cardNumber)) {
    return null;
  }

  return {
    buyerEmail: trimmedEmail.toLowerCase(),
    cardNumber,
  };
}

export async function listPartnerEvents(): Promise<PartnerEventResponse[]> {
  const events = await listPublishedEvents();
  return events.map((event) => ({
    id: event.id,
    name: event.name,
    startsAt: event.startsAt.toISOString(),
    priceCents: event.priceCents,
    availableSeats: event.availableSeats,
  }));
}

export async function createPartnerPurchase(
  eventId: string,
  input: PartnerPurchaseInput,
): Promise<PartnerPurchaseResponse> {
  const ticket = await purchaseTicket({
    eventId,
    userId: null,
    buyerEmail: input.buyerEmail,
    cardNumber: input.cardNumber,
    channel: 'partner',
  });

  return {
    ticketId: ticket.id,
    code: ticket.code,
    status: ticket.status,
  };
}

export async function getPartnerTicket(
  ticketId: string,
): Promise<PartnerTicketResponse | null> {
  const ticket = await getTicketById(ticketId);
  if (!ticket) {
    return null;
  }

  return {
    ticketId: ticket.id,
    code: ticket.code,
    eventId: ticket.eventId,
    status: ticket.status,
    checkedIn: ticket.checkedIn,
  };
}
