import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getPool } from '../src/db/pool.js';
import { getEventDashboardMetrics } from '../src/modules/checkin/dashboard.js';
import { clearPendingGatewayTimers } from '../src/modules/purchases/gateway.js';
import { purchaseTicket } from '../src/modules/purchases/service.js';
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
  orgAgent: ReturnType<typeof request.agent>,
  opts: { name: string; capacity: string; price: string; location?: string },
): Promise<{ eventId: string; manageUrl: string }> {
  const createRes = await orgAgent
    .post('/organizer/events')
    .type('form')
    .send({
      name: opts.name,
      startsAt: futureIso(30),
      location: opts.location ?? 'Bar Central',
      capacity: opts.capacity,
      price: opts.price,
    });
  expect(createRes.status).toBe(302);
  const manageUrl = createRes.headers.location!;
  const eventId = manageUrl.split('/').pop()!;
  const pubRes = await orgAgent.post(`${manageUrl}/publish`);
  expect(pubRes.status).toBe(302);
  return { eventId, manageUrl };
}

function expectMetricValue(
  html: string,
  metricKey: string,
  label: string,
  expectedValue: string,
): void {
  const pattern = new RegExp(
    `data-metric="${metricKey}"[\\s\\S]*?<div class="metric-label">${label}<\\/div>[\\s\\S]*?<div class="metric-value">${expectedValue.replaceAll('$', '\\$')}<\\/div>`,
  );
  expect(html).toMatch(pattern);
}

describe('F05 - Check-in e Painel do Organizador', () => {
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

  it('aplica todas as 5 situações de check-in na ordem estrita de R10 com mensagens literais (C-F05-01, AC-F05-1, XF-09)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
    const event1 = await createAndPublishEvent(orgA, {
      name: 'Show Principal',
      capacity: '10',
      price: '100,00',
    });
    const event2 = await createAndPublishEvent(orgA, {
      name: 'Outro Show',
      capacity: '5',
      price: '80,00',
    });

    // Ingresso confirmado no evento 1
    const confirmedTicket = await purchaseTicket({
      eventId: event1.eventId,
      userId: null,
      buyerEmail: 'ok@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });

    // Ingresso recusado no evento 1 (0002 -> rápido)
    const declinedTicket = await purchaseTicket({
      eventId: event1.eventId,
      userId: null,
      buyerEmail: 'declined@example.com',
      cardNumber: '4000000000000002',
      channel: 'partner',
    });

    // Ingresso confirmado no evento 2
    const otherEventTicket = await purchaseTicket({
      eventId: event2.eventId,
      userId: null,
      buyerEmail: 'other@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });

    // Aguarda gateways rápidos (30-60ms em ambiente de teste)
    await sleep(150);

    // Ingresso pendente no evento 1 (0003 -> lento: 350-450ms)
    const pendingTicket = await purchaseTicket({
      eventId: event1.eventId,
      userId: null,
      buyerEmail: 'pending@example.com',
      cardNumber: '4000000000000003',
      channel: 'partner',
    });

    // 1a. Código inexistente (ZZZZZZZZ) -> Ingresso inválido para este evento
    const missingRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: 'ZZZZZZZZ' });
    expect(missingRes.status).toBe(200);
    expect(missingRes.text).toContain('Ingresso inválido para este evento');

    // 1b. Código válido pertencente a outro evento -> Ingresso inválido para este evento
    const otherEventRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: otherEventTicket.code });
    expect(otherEventRes.status).toBe(200);
    expect(otherEventRes.text).toContain('Ingresso inválido para este evento');

    // 3a. Ingresso pendente -> Ingresso não confirmado
    const pendingRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: pendingTicket.code });
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.text).toContain('Ingresso não confirmado');

    // 3b. Ingresso recusado -> Ingresso não confirmado
    const declinedRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: declinedTicket.code });
    expect(declinedRes.status).toBe(200);
    expect(declinedRes.text).toContain('Ingresso não confirmado');

    // 5. Ingresso confirmado válido (aceitando espaços/minúsculas) -> Entrada liberada
    const validRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: `  ${confirmedTicket.code.toLowerCase()}  ` });
    expect(validRes.status).toBe(200);
    expect(validRes.text).toContain('Entrada liberada');

    const dbAfterValid = await getPool().query<{
      checked_in: boolean;
      checked_in_at: Date | null;
    }>('SELECT checked_in, checked_in_at FROM tickets WHERE id = $1', [
      confirmedTicket.id,
    ]);
    expect(dbAfterValid.rows[0]?.checked_in).toBe(true);
    expect(dbAfterValid.rows[0]?.checked_in_at).not.toBeNull();

    // 4. Repetir o mesmo código -> Ingresso já utilizado
    const repeatRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: confirmedTicket.code });
    expect(repeatRes.status).toBe(200);
    expect(repeatRes.text).toContain('Ingresso já utilizado');

    // 2. Evento cancelado: verificar prioridade exata (1º inválido -> 2º Evento cancelado antes de não confirmado/já utilizado)
    clearPendingGatewayTimers();
    await getPool().query(
      `UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
      [event1.eventId],
    );
    await getPool().query(
      `UPDATE tickets
       SET status = CASE
         WHEN status = 'confirmed' THEN 'refunded'
         WHEN status = 'pending' THEN 'cancelled'
         ELSE status
       END,
       updated_at = NOW()
       WHERE event_id = $1`,
      [event1.eventId],
    );

    // Código pertencente ao evento cancelado (mesmo estornado/já utilizado) -> Evento cancelado
    const cancelledEventTicketRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: confirmedTicket.code });
    expect(cancelledEventTicketRes.status).toBe(200);
    expect(cancelledEventTicketRes.text).toContain('Evento cancelado');
    expect(cancelledEventTicketRes.text).not.toContain(
      'Ingresso não confirmado',
    );
    expect(cancelledEventTicketRes.text).not.toContain('Ingresso já utilizado');

    // Código inexistente em evento cancelado ainda respeita prioridade 1 -> Ingresso inválido para este evento
    const cancelledInvalidRes = await orgA
      .post(`${event1.manageUrl}/checkin`)
      .type('form')
      .send({ code: 'ZZZZZZZZ' });
    expect(cancelledInvalidRes.status).toBe(200);
    expect(cancelledInvalidRes.text).toContain(
      'Ingresso inválido para este evento',
    );
  });

  it('exibe painel unificado (vitrine + partner) com receita de preço histórico, confirmados constantes pós check-in e exclusão de estornados (C-F05-02, R03, R05, R12, XF-08, XF-09)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
    const { eventId, manageUrl } = await createAndPublishEvent(orgA, {
      name: 'Jazz Histórico',
      capacity: '2',
      price: '100,00',
    });

    // Compra 1 pela vitrine (R$ 100,00)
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

    // Compra 2 pelo canal partner (R$ 100,00)
    const partnerTicket1 = await purchaseTicket({
      eventId,
      userId: null,
      buyerEmail: 'partner1@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });

    // Edita evento: aumenta lotação para 3 e altera preço para R$ 150,00
    const editRes = await orgA
      .post(`${manageUrl}/edit`)
      .type('form')
      .send({
        name: 'Jazz Histórico',
        startsAt: futureIso(30),
        location: 'Bar Central',
        capacity: '3',
        price: '150,00',
      });
    expect(editRes.status).toBe(302);

    // Compra 3 pelo canal partner ao novo preço (R$ 150,00)
    await purchaseTicket({
      eventId,
      userId: null,
      buyerEmail: 'partner2@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });

    // Aguarda confirmação dos 3 ingressos
    await sleep(150);

    // Executa 1 check-in
    const checkinRes = await orgA
      .post(`${manageUrl}/checkin`)
      .type('form')
      .send({ code: partnerTicket1.code });
    expect(checkinRes.status).toBe(200);
    expect(checkinRes.text).toContain('Entrada liberada');

    // Valida serviço de métricas
    const metrics = await getEventDashboardMetrics(eventId);
    expect(metrics).toEqual({
      confirmed: 3,
      pending: 0,
      checkedIn: 1,
      refunded: 0,
      revenueCents: 35000,
      availableSeats: 0,
    });

    // Valida renderização na página de gestão /organizer/events/:id
    const pageRes = await orgA.get(manageUrl);
    expect(pageRes.status).toBe(200);
    expectMetricValue(pageRes.text, 'confirmed', 'Confirmados', '3');
    expectMetricValue(pageRes.text, 'pending', 'Pendentes', '0');
    expectMetricValue(pageRes.text, 'checkedIn', 'Check-ins', '1');
    expectMetricValue(pageRes.text, 'availableSeats', 'Vagas disponíveis', '0');
    expectMetricValue(pageRes.text, 'revenue', 'Receita', 'R$ 350,00');
    expectMetricValue(pageRes.text, 'refunded', 'Estornados', '0');

    // Verifica que estornados aparecem em Estornados e não entram na receita nem em Confirmados
    await getPool().query(
      `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE id = $1`,
      [partnerTicket1.id],
    );

    const metricsAfterRefund = await getEventDashboardMetrics(eventId);
    expect(metricsAfterRefund).toEqual({
      confirmed: 2,
      pending: 0,
      checkedIn: 0,
      refunded: 1,
      revenueCents: 25000,
      availableSeats: 1,
    });

    const pageAfterRefund = await orgA.get(manageUrl);
    expect(pageAfterRefund.status).toBe(200);
    expectMetricValue(pageAfterRefund.text, 'confirmed', 'Confirmados', '2');
    expectMetricValue(pageAfterRefund.text, 'revenue', 'Receita', 'R$ 250,00');
    expectMetricValue(pageAfterRefund.text, 'refunded', 'Estornados', '1');
    expectMetricValue(
      pageAfterRefund.text,
      'availableSeats',
      'Vagas disponíveis',
      '1',
    );

    // Quando evento é cancelado e todos os confirmados estornados, receita = R$ 0,00 e vagas = 0
    await getPool().query(
      `UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
      [eventId],
    );
    await getPool().query(
      `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`,
      [eventId],
    );

    const cancelledPage = await orgA.get(manageUrl);
    expect(cancelledPage.status).toBe(200);
    expect(cancelledPage.text).toContain('Evento cancelado');
    expectMetricValue(cancelledPage.text, 'confirmed', 'Confirmados', '0');
    expectMetricValue(
      cancelledPage.text,
      'availableSeats',
      'Vagas disponíveis',
      '0',
    );
    expectMetricValue(cancelledPage.text, 'revenue', 'Receita', 'R$ 0,00');
    expectMetricValue(cancelledPage.text, 'refunded', 'Estornados', '3');
  });

  it('bloqueia acesso ao painel e ao check-in para Organizador B, Participante e Visitante sem vazar dados nem alterar checked_in (C-F05-03, R04, R13, XF-07)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
    const { eventId, manageUrl } = await createAndPublishEvent(orgA, {
      name: 'Evento Privado A',
      capacity: '5',
      price: '200,00',
      location: 'Sala Secreta',
    });

    const ticket = await purchaseTicket({
      eventId,
      userId: null,
      buyerEmail: 'vip@example.com',
      cardNumber: '4000000000000001',
      channel: 'partner',
    });
    await sleep(150);

    // Organizador B: GET e POST check-in retornam 403 sem vazamento
    const orgB = await loginAs(app, 'org-b@catraca.local', 'OrgB123!');
    const getB = await orgB.get(manageUrl);
    expect(getB.status).toBe(403);
    expect(getB.text).not.toContain('Evento Privado A');
    expect(getB.text).not.toContain('Painel do Evento');
    expect(getB.text).not.toContain('R$ 200,00');

    const postB = await orgB
      .post(`${manageUrl}/checkin`)
      .type('form')
      .send({ code: ticket.code });
    expect(postB.status).toBe(403);
    expect(postB.text).not.toContain('Evento Privado A');
    expect(postB.text).not.toContain('Entrada liberada');

    // Participante: GET e POST check-in retornam 403 sem vazamento
    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );
    const getPart = await participant.get(manageUrl);
    expect(getPart.status).toBe(403);
    expect(getPart.text).not.toContain('Evento Privado A');
    expect(getPart.text).not.toContain('Painel do Evento');

    const postPart = await participant
      .post(`${manageUrl}/checkin`)
      .type('form')
      .send({ code: ticket.code });
    expect(postPart.status).toBe(403);
    expect(postPart.text).not.toContain('Evento Privado A');
    expect(postPart.text).not.toContain('Entrada liberada');

    // Visitante: GET e POST check-in redirecionam para /login sem vazamento
    const getGuest = await request(app).get(manageUrl);
    expect(getGuest.status).toBe(302);
    expect(getGuest.headers.location).toBe('/login');
    expect(getGuest.text).not.toContain('Evento Privado A');

    const postGuest = await request(app)
      .post(`${manageUrl}/checkin`)
      .type('form')
      .send({ code: ticket.code });
    expect(postGuest.status).toBe(302);
    expect(postGuest.headers.location).toBe('/login');
    expect(postGuest.text).not.toContain('Evento Privado A');

    // Verifica que checked_in permanece FALSE no banco
    const checkDb = await getPool().query<{ checked_in: boolean }>(
      'SELECT checked_in FROM tickets WHERE id = $1',
      [ticket.id],
    );
    expect(checkDb.rows[0]?.checked_in).toBe(false);
  });
});
