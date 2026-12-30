import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getPool } from '../src/db/pool.js';
import { clearPendingGatewayTimers } from '../src/modules/purchases/gateway.js';
import { resetDatabase, teardownDatabase } from './helpers/db.js';

const PARTNER_KEY = 'catraca-partner-key-2026';

function futureIso(daysAhead = 30): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loginAs(
  app: ReturnType<typeof createApp>,
  email: string,
  password: string,
) {
  const agent = request.agent(app);
  const res = await agent
    .post('/login')
    .type('form')
    .send({ email, password });
  expect(res.status).toBe(302);
  return agent;
}

async function createEvent(
  app: ReturnType<typeof createApp>,
  opts: {
    name: string;
    capacity: string;
    price: string;
    daysAhead?: number;
    publish?: boolean;
  },
): Promise<string> {
  const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
  const createRes = await orgA
    .post('/organizer/events')
    .type('form')
    .send({
      name: opts.name,
      startsAt: futureIso(opts.daysAhead ?? 30),
      location: 'Bar Parceiro',
      capacity: opts.capacity,
      price: opts.price,
    });
  expect(createRes.status).toBe(302);
  const manageUrl = createRes.headers.location!;
  const eventId = manageUrl.split('/').pop()!;

  if (opts.publish !== false) {
    const pubRes = await orgA.post(`${manageUrl}/publish`);
    expect(pubRes.status).toBe(302);
  }

  return eventId;
}

describe('F04 - API de Parceiros', () => {
  const app = createApp();

  beforeEach(async () => {
    clearPendingGatewayTimers();
    await resetDatabase();
  });

  afterEach(() => {
    clearPendingGatewayTimers();
  });

  afterAll(async () => {
    clearPendingGatewayTimers();
    await teardownDatabase();
  });

  it('rejeita requisições sem X-Api-Key ou com chave inválida nas 3 rotas com 401 unauthorized (C-F04-01, XF-04)', async () => {
    const routes = [
      () => request(app).get('/api/partner/events'),
      () =>
        request(app)
          .post('/api/partner/events/evt_inexistente/purchases')
          .send({
            buyerEmail: 'ana@example.com',
            cardNumber: '4000000000000001',
          }),
      () => request(app).get('/api/partner/tickets/tkt_inexistente'),
    ];

    for (const makeReq of routes) {
      const noKey = await makeReq();
      expect(noKey.status).toBe(401);
      expect(noKey.body).toEqual({ error: 'unauthorized' });

      const wrongKey = await makeReq().set('X-Api-Key', 'chave-errada');
      expect(wrongKey.status).toBe(401);
      expect(wrongKey.body).toEqual({ error: 'unauthorized' });
    }

    // Mesmo com JSON malformado, ausência de chave retorna 401 antes de 422
    const malformedWithoutKey = await request(app)
      .post('/api/partner/events/evt_inexistente/purchases')
      .set('Content-Type', 'application/json')
      .send('{invalid-json');
    expect(malformedWithoutKey.status).toBe(401);
    expect(malformedWithoutKey.body).toEqual({ error: 'unauthorized' });
  });

  it('lista somente eventos publicados ordenados por startsAt com priceCents e availableSeats exatos (C-F04-02, R02, R05, XF-05)', async () => {
    const draftId = await createEvent(app, {
      name: 'Evento Rascunho',
      capacity: '10',
      price: '80,00',
      daysAhead: 10,
      publish: false,
    });

    const laterId = await createEvent(app, {
      name: 'Show Mais Tarde',
      capacity: '20',
      price: '125,50',
      daysAhead: 40,
      publish: true,
    });

    const soonerId = await createEvent(app, {
      name: 'Jazz no Porão',
      capacity: '5',
      price: '100,00',
      daysAhead: 15,
      publish: true,
    });

    const cancelledId = await createEvent(app, {
      name: 'Evento Cancelado',
      capacity: '10',
      price: '90,00',
      daysAhead: 12,
      publish: true,
    });
    await getPool().query(
      `UPDATE events SET status = 'cancelled' WHERE id = $1`,
      [cancelledId],
    );

    const listRes = await request(app)
      .get('/api/partner/events')
      .set('X-Api-Key', PARTNER_KEY);

    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    expect(listRes.body).toHaveLength(2);

    const [first, second] = listRes.body;
    expect(Object.keys(first).sort()).toEqual([
      'availableSeats',
      'id',
      'name',
      'priceCents',
      'startsAt',
    ]);
    expect(first.id).toBe(soonerId);
    expect(first.name).toBe('Jazz no Porão');
    expect(first.priceCents).toBe(10000);
    expect(first.availableSeats).toBe(5);
    expect(Number.isNaN(Date.parse(first.startsAt))).toBe(false);
    expect(first.startsAt.endsWith('Z')).toBe(true);

    expect(second.id).toBe(laterId);
    expect(second.name).toBe('Show Mais Tarde');
    expect(second.priceCents).toBe(12550);
    expect(second.availableSeats).toBe(20);

    // Rascunho e cancelado não aparecem na listagem e retornam 404 na compra
    const listedIds = listRes.body.map((e: { id: string }) => e.id);
    expect(listedIds).not.toContain(draftId);
    expect(listedIds).not.toContain(cancelledId);

    const draftBuy = await request(app)
      .post(`/api/partner/events/${draftId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'ana@example.com',
        cardNumber: '4000000000000001',
      });
    expect(draftBuy.status).toBe(404);
    expect(draftBuy.body).toEqual({ error: 'event_not_available' });

    const cancelledBuy = await request(app)
      .post(`/api/partner/events/${cancelledId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'ana@example.com',
        cardNumber: '4000000000000001',
      });
    expect(cancelledBuy.status).toBe(404);
    expect(cancelledBuy.body).toEqual({ error: 'event_not_available' });
  });

  it('aplica ordem estrita de erros: 422 antes de 404 e 404 antes de 409 (C-F04-03, R06, R07)', async () => {
    // 422 antes de 404: evento inexistente com corpo inválido retorna 422
    const invalidPayloads: unknown[] = [
      {},
      { buyerEmail: 'ana@example.com' },
      { cardNumber: '4000000000000001' },
      { buyerEmail: 'invalido', cardNumber: '4000000000000001' },
      { buyerEmail: 12345, cardNumber: '4000000000000001' },
      { buyerEmail: 'ana@example.com', cardNumber: '123' },
      { buyerEmail: 'ana@example.com', cardNumber: 4000000000000001 },
      { buyerEmail: 'ana@example.com', cardNumber: '4000-0000-0000-0001' },
      { buyerEmail: 'ana@example.com', cardNumber: '400000000000000a' },
      { buyerEmail: 'ana@example.com', cardNumber: '40000000000000001' },
    ];

    for (const payload of invalidPayloads) {
      const res = await request(app)
        .post('/api/partner/events/evt_nao_existe/purchases')
        .set('X-Api-Key', PARTNER_KEY)
        .send(payload as Record<string, unknown>);
      expect(res.status).toBe(422);
      expect(res.body).toEqual({ error: 'invalid_request' });
    }

    // JSON malformado com chave válida -> 422
    const malformedRes = await request(app)
      .post('/api/partner/events/evt_nao_existe/purchases')
      .set('X-Api-Key', PARTNER_KEY)
      .set('Content-Type', 'application/json')
      .send('{broken');
    expect(malformedRes.status).toBe(422);
    expect(malformedRes.body).toEqual({ error: 'invalid_request' });

    // Corpo válido para evento inexistente -> 404
    const notFoundRes = await request(app)
      .post('/api/partner/events/evt_nao_existe/purchases')
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'ana@example.com',
        cardNumber: '4000000000000001',
      });
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body).toEqual({ error: 'event_not_available' });

    // 404 antes de 409: evento lotado que foi cancelado retorna 404, não 409
    const eventId = await createEvent(app, {
      name: 'Evento Lotado e Cancelado',
      capacity: '1',
      price: '50,00',
      publish: true,
    });

    const firstBuy = await request(app)
      .post(`/api/partner/events/${eventId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'primeiro@example.com',
        cardNumber: '4000000000000001',
      });
    expect(firstBuy.status).toBe(202);

    // Enquanto publicado e sem vaga -> 409 sold_out
    const soldOutRes = await request(app)
      .post(`/api/partner/events/${eventId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'segundo@example.com',
        cardNumber: '4000000000000001',
      });
    expect(soldOutRes.status).toBe(409);
    expect(soldOutRes.body).toEqual({ error: 'sold_out' });

    // Cancela o evento no banco -> agora deve retornar 404 event_not_available
    await getPool().query(
      `UPDATE events SET status = 'cancelled' WHERE id = $1`,
      [eventId],
    );
    const afterCancelRes = await request(app)
      .post(`/api/partner/events/${eventId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'terceiro@example.com',
        cardNumber: '4000000000000001',
      });
    expect(afterCancelRes.status).toBe(404);
    expect(afterCancelRes.body).toEqual({ error: 'event_not_available' });
  });

  it('retorna 202 pending, sincroniza vitrine, confirma 0001 e libera vaga na recusa 0002/0004 (C-F04-03, R05, R06, R08, XF-06)', async () => {
    const eventId = await createEvent(app, {
      name: 'Noite de Samba',
      capacity: '1',
      price: '75,00',
      publish: true,
    });

    // Compra com cartão 0004 (recusa lenta: 350-450ms em teste)
    const declineSlowRes = await request(app)
      .post(`/api/partner/events/${eventId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'lento@example.com',
        cardNumber: '4000000000000004',
      });
    expect(declineSlowRes.status).toBe(202);
    expect(Object.keys(declineSlowRes.body).sort()).toEqual([
      'code',
      'status',
      'ticketId',
    ]);
    expect(declineSlowRes.body.status).toBe('pending');
    expect(typeof declineSlowRes.body.ticketId).toBe('string');
    expect(typeof declineSlowRes.body.code).toBe('string');

    const slowTicketId = declineSlowRes.body.ticketId as string;

    // Verifica persistência: user_id NULL e channel 'partner'
    const dbTicket = await getPool().query<{
      user_id: string | null;
      channel: string;
    }>('SELECT user_id, channel FROM tickets WHERE id = $1', [slowTicketId]);
    expect(dbTicket.rows[0]).toEqual({ user_id: null, channel: 'partner' });

    // Enquanto pendente: availableSeats = 0 e vitrine exibe "Ingressos esgotados"
    const eventsWhilePending = await request(app)
      .get('/api/partner/events')
      .set('X-Api-Key', PARTNER_KEY);
    expect(eventsWhilePending.body[0].availableSeats).toBe(0);

    const storefrontWhilePending = await request(app).get('/');
    expect(storefrontWhilePending.status).toBe(200);
    expect(storefrontWhilePending.text).toContain('Ingressos esgotados');

    // Aguarda recusa do cartão 0004 -> status vira declined e vaga é liberada
    await sleep(550);

    const slowTicketAfter = await request(app)
      .get(`/api/partner/tickets/${slowTicketId}`)
      .set('X-Api-Key', PARTNER_KEY);
    expect(slowTicketAfter.status).toBe(200);
    expect(slowTicketAfter.body).toEqual({
      ticketId: slowTicketId,
      code: declineSlowRes.body.code,
      eventId,
      status: 'declined',
      checkedIn: false,
    });

    const eventsAfterSlowDecline = await request(app)
      .get('/api/partner/events')
      .set('X-Api-Key', PARTNER_KEY);
    expect(eventsAfterSlowDecline.body[0].availableSeats).toBe(1);

    // Compra com cartão 0002 (recusa rápida) também libera vaga
    const declineFastRes = await request(app)
      .post(`/api/partner/events/${eventId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'rapido-recusado@example.com',
        cardNumber: '4000000000000002',
      });
    expect(declineFastRes.status).toBe(202);
    expect(declineFastRes.body.status).toBe('pending');

    await sleep(150);

    const fastDeclinedTicket = await request(app)
      .get(`/api/partner/tickets/${declineFastRes.body.ticketId}`)
      .set('X-Api-Key', PARTNER_KEY);
    expect(fastDeclinedTicket.status).toBe(200);
    expect(fastDeclinedTicket.body.status).toBe('declined');

    // Agora compra com cartão 0001 -> confirma e mantém vaga ocupada
    const approveRes = await request(app)
      .post(`/api/partner/events/${eventId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'aprovado@example.com',
        cardNumber: '4000000000000001',
      });
    expect(approveRes.status).toBe(202);
    expect(approveRes.body.status).toBe('pending');

    await sleep(150);

    const approvedTicket = await request(app)
      .get(`/api/partner/tickets/${approveRes.body.ticketId}`)
      .set('X-Api-Key', PARTNER_KEY);
    expect(approvedTicket.status).toBe(200);
    expect(approvedTicket.body).toEqual({
      ticketId: approveRes.body.ticketId,
      code: approveRes.body.code,
      eventId,
      status: 'confirmed',
      checkedIn: false,
    });

    const eventsAfterApprove = await request(app)
      .get('/api/partner/events')
      .set('X-Api-Key', PARTNER_KEY);
    expect(eventsAfterApprove.body[0].availableSeats).toBe(0);
  });

  it('consulta ingressos de qualquer canal (API e vitrine) e retorna 404 ticket_not_found para ID inexistente (C-F04-04, R09, XF-06)', async () => {
    const eventId = await createEvent(app, {
      name: 'Workshop Node',
      capacity: '5',
      price: '60,00',
      publish: true,
    });

    // Ingresso comprado pela vitrine
    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );
    const storefrontBuy = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000001' });
    expect(storefrontBuy.status).toBe(302);

    const storefrontRow = await getPool().query<{ id: string; code: string }>(
      `SELECT id, code FROM tickets WHERE event_id = $1 AND channel = 'storefront'`,
      [eventId],
    );
    expect(storefrontRow.rows).toHaveLength(1);
    const storefrontTicketId = storefrontRow.rows[0]!.id;
    const storefrontCode = storefrontRow.rows[0]!.code;

    // Ingresso comprado pela API de parceiros
    const partnerBuy = await request(app)
      .post(`/api/partner/events/${eventId}/purchases`)
      .set('X-Api-Key', PARTNER_KEY)
      .send({
        buyerEmail: 'parceiro@example.com',
        cardNumber: '4000000000000001',
      });
    expect(partnerBuy.status).toBe(202);

    await sleep(150);

    // Consulta ambos via GET /api/partner/tickets/:ticketId
    const getStorefrontTicket = await request(app)
      .get(`/api/partner/tickets/${storefrontTicketId}`)
      .set('X-Api-Key', PARTNER_KEY);
    expect(getStorefrontTicket.status).toBe(200);
    expect(getStorefrontTicket.body).toEqual({
      ticketId: storefrontTicketId,
      code: storefrontCode,
      eventId,
      status: 'confirmed',
      checkedIn: false,
    });

    const getPartnerTicket = await request(app)
      .get(`/api/partner/tickets/${partnerBuy.body.ticketId}`)
      .set('X-Api-Key', PARTNER_KEY);
    expect(getPartnerTicket.status).toBe(200);
    expect(getPartnerTicket.body).toEqual({
      ticketId: partnerBuy.body.ticketId,
      code: partnerBuy.body.code,
      eventId,
      status: 'confirmed',
      checkedIn: false,
    });

    // ID inexistente -> 404 ticket_not_found
    const notFound = await request(app)
      .get('/api/partner/tickets/tkt_inexistente')
      .set('X-Api-Key', PARTNER_KEY);
    expect(notFound.status).toBe(404);
    expect(notFound.body).toEqual({ error: 'ticket_not_found' });
  });

  it('mantém exatamente 5x 202 e 25x 409 em 2 rodadas independentes de 30 compras simultâneas via HTTP (C-F04-05, R07)', async () => {
    const server = app.listen(0);
    try {
      const address = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${address.port}`;

      for (let round = 1; round <= 2; round++) {
        const eventId = await createEvent(app, {
          name: `Carga Concorrente Rodada ${round}`,
          capacity: '5',
          price: '45,00',
          publish: true,
        });

        const requests = Array.from({ length: 30 }, (_, idx) =>
          fetch(`${baseUrl}/api/partner/events/${eventId}/purchases`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Api-Key': PARTNER_KEY,
            },
            body: JSON.stringify({
              buyerEmail: `rodada${round}-user${idx}@example.com`,
              cardNumber: '4000000000000001',
            }),
          }).then(async (res) => ({
            status: res.status,
            body: (await res.json()) as Record<string, unknown>,
          })),
        );

        const responses = await Promise.all(requests);
        const accepted = responses.filter((r) => r.status === 202);
        const soldOut = responses.filter((r) => r.status === 409);

        expect(accepted).toHaveLength(5);
        expect(soldOut).toHaveLength(25);

        for (const res of soldOut) {
          expect(res.body).toEqual({ error: 'sold_out' });
        }

        const codes = new Set(accepted.map((r) => r.body.code));
        expect(codes.size).toBe(5);
        for (const res of accepted) {
          expect(res.body.status).toBe('pending');
          expect(typeof res.body.ticketId).toBe('string');
        }

        const dbCount = await getPool().query<{ c: number }>(
          'SELECT COUNT(*)::int AS c FROM tickets WHERE event_id = $1',
          [eventId],
        );
        expect(dbCount.rows[0]?.c).toBe(5);

        const eventsRes = await request(app)
          .get('/api/partner/events')
          .set('X-Api-Key', PARTNER_KEY);
        const currentEvent = (
          eventsRes.body as Array<{ id: string; availableSeats: number }>
        ).find((e) => e.id === eventId);
        expect(currentEvent?.availableSeats).toBe(0);
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
