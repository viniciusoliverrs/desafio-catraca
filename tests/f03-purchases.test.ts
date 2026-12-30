import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getPool } from '../src/db/pool.js';
import { clearPendingGatewayTimers } from '../src/modules/purchases/gateway.js';
import {
  purchaseTicket,
  SoldOutError,
} from '../src/modules/purchases/service.js';
import { resetDatabase, teardownDatabase } from './helpers/db.js';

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

async function createAndPublishEvent(
  app: ReturnType<typeof createApp>,
  opts: { name: string; capacity: string; price: string },
): Promise<string> {
  const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
  const createRes = await orgA
    .post('/organizer/events')
    .type('form')
    .send({
      name: opts.name,
      startsAt: futureIso(30),
      location: 'Bar Teste',
      capacity: opts.capacity,
      price: opts.price,
    });
  expect(createRes.status).toBe(302);
  const manageUrl = createRes.headers.location!;
  const eventId = manageUrl.split('/').pop()!;
  const pubRes = await orgA.post(`${manageUrl}/publish`);
  expect(pubRes.status).toBe(302);
  return eventId;
}

describe('F03 - Motor de Compras, Concorrência e Gateway Simulado', () => {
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

  it('compra na vitrine nasce pendente, vira confirmado com cartão 0001 e aparece em Meus ingressos (R06, R08, R09, XF-02)', async () => {
    const eventId = await createAndPublishEvent(app, {
      name: 'Show de Blues',
      capacity: '2',
      price: '100,00',
    });

    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );

    // Cartão inválido (sem 16 dígitos) é rejeitado antes de criar ingresso
    const invalidCardRes = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '12345' });
    expect(invalidCardRes.status).toBe(422);

    const countAfterInvalid = await getPool().query(
      'SELECT COUNT(*)::int AS c FROM tickets',
    );
    expect(countAfterInvalid.rows[0]?.c).toBe(0);

    // Compra válida nasce pendente imediatamente
    const buyRes = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000001' });
    expect(buyRes.status).toBe(302);
    expect(buyRes.headers.location).toBe('/my-tickets');

    const myTicketsImmediate = await participant.get('/my-tickets');
    expect(myTicketsImmediate.status).toBe(200);
    expect(myTicketsImmediate.text).toContain('Show de Blues');
    expect(myTicketsImmediate.text).toContain('pendente');

    // Aguarda gateway rápido (testes usam 30-60ms)
    await sleep(150);

    const myTicketsAfter = await participant.get('/my-tickets');
    expect(myTicketsAfter.status).toBe(200);
    expect(myTicketsAfter.text).toContain('confirmado');
  });

  it('compra pendente ocupa vaga e recusa (0004/0002) libera vaga (R05, R07, R08)', async () => {
    const eventId = await createAndPublishEvent(app, {
      name: 'Meetup Tech',
      capacity: '1',
      price: '50,00',
    });

    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );

    // Compra com 0004 (recusa lenta: 350-450ms em teste)
    const buyRes = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000004' });
    expect(buyRes.status).toBe(302);

    // Enquanto pendente, vitrine mostra Ingressos esgotados e nova compra retorna 409
    const vitrineWhilePending = await participant.get('/');
    expect(vitrineWhilePending.text).toContain('Ingressos esgotados');

    const secondBuy = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000001' });
    expect(secondBuy.status).toBe(409);
    expect(secondBuy.text).toContain('Ingressos esgotados');

    // Após recusa do gateway, status vira recusado e vaga é liberada
    await sleep(550);

    const myTickets = await participant.get('/my-tickets');
    expect(myTickets.text).toContain('recusado');

    const vitrineAfterDecline = await participant.get('/');
    expect(vitrineAfterDecline.text).not.toContain('Ingressos esgotados');
    expect(vitrineAfterDecline.text).toContain('Vagas disponíveis:</strong> 1');
  });

  it('bloqueia redução de lotação abaixo das vagas ocupadas e preserva preço pago (R03, XF-03)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
    const createRes = await orgA
      .post('/organizer/events')
      .type('form')
      .send({
        name: 'Jazz VIP',
        startsAt: futureIso(30),
        location: 'Porão',
        capacity: '2',
        price: '100,00',
      });
    const manageUrl = createRes.headers.location!;
    const eventId = manageUrl.split('/').pop()!;

    // Evento em rascunho recusa compra
    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );
    const draftBuy = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000001' });
    expect(draftBuy.status).toBe(404);

    // Publica e compra 2 ingressos a R$ 100,00
    await orgA.post(`${manageUrl}/publish`);
    await purchaseTicket({
      eventId,
      userId: null,
      buyerEmail: 'a@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });
    await purchaseTicket({
      eventId,
      userId: null,
      buyerEmail: 'b@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });

    // Tentar reduzir lotação para 1 falha (2 vagas ocupadas)
    const reduceFail = await orgA
      .post(`${manageUrl}/edit`)
      .type('form')
      .send({
        name: 'Jazz VIP',
        startsAt: futureIso(30),
        location: 'Porão',
        capacity: '1',
        price: '100,00',
      });
    expect(reduceFail.status).toBe(422);

    // Aumentar lotação para 3 e mudar preço para R$ 150,00 é aceito
    const editOk = await orgA
      .post(`${manageUrl}/edit`)
      .type('form')
      .send({
        name: 'Jazz VIP',
        startsAt: futureIso(30),
        location: 'Porão',
        capacity: '3',
        price: '150,00',
      });
    expect(editOk.status).toBe(302);

    // Nova compra usa R$ 150,00; anteriores permanecem R$ 100,00
    const t3 = await purchaseTicket({
      eventId,
      userId: null,
      buyerEmail: 'c@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });
    expect(t3.priceCentsPaid).toBe(15000);

    const pricesRes = await getPool().query<{ price_cents_paid: number }>(
      'SELECT price_cents_paid FROM tickets WHERE event_id = $1 ORDER BY created_at ASC',
      [eventId],
    );
    expect(pricesRes.rows.map((r) => r.price_cents_paid)).toEqual([
      10000, 10000, 15000,
    ]);
  });

  it('garante lotação sob 30 compras simultâneas (5 sucessos e 25 sold_out) (R07)', async () => {
    const eventId = await createAndPublishEvent(app, {
      name: 'Show Lotado',
      capacity: '5',
      price: '10,00',
    });

    const attempts = Array.from({ length: 30 }, (_, idx) =>
      purchaseTicket({
        eventId,
        userId: null,
        buyerEmail: `carga${idx}@example.com`,
        cardNumber: '4000000000000001',
        channel: 'partner',
      })
        .then(() => 'ok' as const)
        .catch((err) => {
          if (err instanceof SoldOutError) return 'sold_out' as const;
          throw err;
        }),
    );

    const results = await Promise.all(attempts);
    const okCount = results.filter((r) => r === 'ok').length;
    const soldOutCount = results.filter((r) => r === 'sold_out').length;

    expect(okCount).toBe(5);
    expect(soldOutCount).toBe(25);
  });
});
