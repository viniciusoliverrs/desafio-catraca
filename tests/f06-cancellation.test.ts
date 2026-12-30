import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getPool } from '../src/db/pool.js';
import { getOrganizerEvent } from '../src/modules/events/service.js';
import {
  applyGatewayResult,
  clearPendingGatewayTimers,
} from '../src/modules/purchases/gateway.js';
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

async function createEventAsOrgA(
  app: ReturnType<typeof createApp>,
  opts: {
    name: string;
    location?: string;
    capacity: string;
    price: string;
    publish?: boolean;
  },
): Promise<{
  orgA: ReturnType<typeof request.agent>;
  eventId: string;
  manageUrl: string;
}> {
  const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
  const createRes = await orgA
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

  if (opts.publish !== false) {
    const pubRes = await orgA.post(`${manageUrl}/publish`);
    expect(pubRes.status).toBe(302);
  }

  return { orgA, eventId, manageUrl };
}

describe('F06 - Cancelamento Irreversível de Eventos', () => {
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

  it('cancela evento publicado, remove da vitrine e bloqueia compras, edição e republicação (C-F06-01, R02, R04, R11, XF-11)', async () => {
    const { orgA, eventId, manageUrl } = await createEventAsOrgA(app, {
      name: 'Festival de Rock',
      capacity: '10',
      price: '80,00',
    });

    // Antes do cancelamento: evento está na vitrine e botão Cancelar evento aparece na gestão
    const storefrontBefore = await request(app).get('/');
    expect(storefrontBefore.status).toBe(200);
    expect(storefrontBefore.text).toContain('Festival de Rock');

    const manageBefore = await orgA.get(manageUrl);
    expect(manageBefore.status).toBe(200);
    expect(manageBefore.text).toContain('Cancelar evento');
    expect(manageBefore.text).toContain(
      `action="/organizer/events/${eventId}/cancel"`,
    );

    // Organizador A cancela o evento
    const cancelRes = await orgA.post(`${manageUrl}/cancel`);
    expect(cancelRes.status).toBe(302);
    expect(cancelRes.headers.location).toContain(
      `/organizer/events/${eventId}?success=`,
    );

    // Desaparece imediatamente da vitrine pública
    const storefrontAfter = await request(app).get('/');
    expect(storefrontAfter.status).toBe(200);
    expect(storefrontAfter.text).not.toContain('Festival de Rock');

    // Novas compras são bloqueadas com 404
    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );
    const buyRes = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000001' });
    expect(buyRes.status).toBe(404);

    // Página de gestão não exibe formulário de edição nem botões de cancelar/publicar
    const manageAfter = await orgA.get(manageUrl);
    expect(manageAfter.status).toBe(200);
    expect(manageAfter.text).toContain('Cancelado');
    expect(manageAfter.text).toContain('Edição bloqueada');
    expect(manageAfter.text).toContain('Vagas disponíveis:</strong> 0');
    expect(manageAfter.text).not.toContain(
      `action="/organizer/events/${eventId}/edit"`,
    );
    expect(manageAfter.text).not.toContain(
      `action="/organizer/events/${eventId}/publish"`,
    );
    expect(manageAfter.text).not.toContain(
      `action="/organizer/events/${eventId}/cancel"`,
    );
    expect(manageAfter.text).not.toContain('Cancelar evento');

    // Tentativas diretas de editar e republicar retornam 409
    const editRes = await orgA
      .post(`${manageUrl}/edit`)
      .type('form')
      .send({
        name: 'Festival Alterado',
        startsAt: futureIso(45),
        location: 'Novo Local',
        capacity: '20',
        price: '120,00',
      });
    expect(editRes.status).toBe(409);

    const publishRes = await orgA.post(`${manageUrl}/publish`);
    expect(publishRes.status).toBe(409);
  });

  it('estorna confirmados, cancela pendentes em <1s, zera vagas e ignora resposta tardia do gateway 0003 (C-F06-02, R05, R08, R11, XF-12)', async () => {
    const { orgA, eventId, manageUrl } = await createEventAsOrgA(app, {
      name: 'Noite do Jazz',
      capacity: '5',
      price: '100,00',
    });

    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );

    // 1) Compra com cartão 0001 (aprovação rápida: 30-60ms em teste)
    const buyFast = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000001' });
    expect(buyFast.status).toBe(302);

    await sleep(150);

    const fastTicketRes = await getPool().query<{ id: string; status: string }>(
      `SELECT id, status FROM tickets WHERE event_id = $1`,
      [eventId],
    );
    expect(fastTicketRes.rows).toHaveLength(1);
    const confirmedTicketId = fastTicketRes.rows[0]!.id;
    expect(fastTicketRes.rows[0]!.status).toBe('confirmed');

    // 2) Compra com cartão 0003 (aprovação lenta: 350-450ms em teste)
    const buySlow = await participant
      .post(`/events/${eventId}/purchase`)
      .type('form')
      .send({ cardNumber: '4000000000000003' });
    expect(buySlow.status).toBe(302);

    const slowTicketRes = await getPool().query<{ id: string; status: string }>(
      `SELECT id, status FROM tickets WHERE event_id = $1 AND id <> $2`,
      [eventId, confirmedTicketId],
    );
    expect(slowTicketRes.rows).toHaveLength(1);
    const pendingTicketId = slowTicketRes.rows[0]!.id;
    expect(slowTicketRes.rows[0]!.status).toBe('pending');

    // 3) Cancela o evento ANTES do gateway 0003 responder
    const startedAt = Date.now();
    const cancelRes = await orgA.post(`${manageUrl}/cancel`);
    const elapsedMs = Date.now() - startedAt;

    expect(cancelRes.status).toBe(302);
    expect(elapsedMs).toBeLessThan(1000);

    // 4) Verifica conversão atômica imediata: confirmed -> refunded, pending -> cancelled, availableSeats -> 0
    const statusesImmediately = await getPool().query<{
      id: string;
      status: string;
    }>(`SELECT id, status FROM tickets WHERE event_id = $1`, [eventId]);
    const statusMapImmediate = new Map(
      statusesImmediately.rows.map((r) => [r.id, r.status]),
    );
    expect(statusMapImmediate.get(confirmedTicketId)).toBe('refunded');
    expect(statusMapImmediate.get(pendingTicketId)).toBe('cancelled');

    const myTicketsImmediate = await participant.get('/my-tickets');
    expect(myTicketsImmediate.status).toBe(200);
    expect(myTicketsImmediate.text).toContain('estornado');
    expect(myTicketsImmediate.text).toContain('cancelado');

    const orgRow = await getPool().query<{ organizer_id: string }>(
      `SELECT organizer_id FROM events WHERE id = $1`,
      [eventId],
    );
    const eventAfterCancel = await getOrganizerEvent(
      orgRow.rows[0]!.organizer_id,
      eventId,
    );
    expect(eventAfterCancel).not.toBeNull();
    expect(eventAfterCancel!.status).toBe('cancelled');
    expect(eventAfterCancel!.availableSeats).toBe(0);
    expect(eventAfterCancel!.occupiedSeats).toBe(0);

    // 5) Aguarda além do atraso lento do gateway 0003 (350-450ms -> aguardamos 600ms)
    await sleep(600);

    // Resposta tardia do gateway NÃO altera o ingresso cancelado nem o estornado
    const statusesAfterGateway = await getPool().query<{
      id: string;
      status: string;
    }>(`SELECT id, status FROM tickets WHERE event_id = $1`, [eventId]);
    const statusMapAfter = new Map(
      statusesAfterGateway.rows.map((r) => [r.id, r.status]),
    );
    expect(statusMapAfter.get(pendingTicketId)).toBe('cancelled');
    expect(statusMapAfter.get(confirmedTicketId)).toBe('refunded');

    // Garantia adicional: mesmo se applyGatewayResult for invocado tardiamente, 0 linhas são alteradas
    const lateApplied = await applyGatewayResult(pendingTicketId, 'confirmed');
    expect(lateApplied).toBe(false);

    const finalTicket = await getPool().query<{ status: string }>(
      `SELECT status FROM tickets WHERE id = $1`,
      [pendingTicketId],
    );
    expect(finalTicket.rows[0]!.status).toBe('cancelled');
  });

  it('bloqueia cancelamento por Organizador B, participante e visitante sem alterar evento (C-F06-03, R11, R13, XF-10)', async () => {
    const { eventId, manageUrl } = await createEventAsOrgA(app, {
      name: 'Evento Privado Org A',
      location: 'Sala Confidencial 42',
      capacity: '10',
      price: '90,00',
    });

    // Visitante deslogado -> redirect 302 para /login
    const guestRes = await request(app).post(`${manageUrl}/cancel`);
    expect(guestRes.status).toBe(302);
    expect(guestRes.headers.location).toBe('/login');

    // Participante -> 403 sem vazamento de dados do evento
    const participant = await loginAs(
      app,
      'participante@catraca.local',
      'Part123!',
    );
    const participantRes = await participant.post(`${manageUrl}/cancel`);
    expect(participantRes.status).toBe(403);
    expect(participantRes.text).not.toContain('Evento Privado Org A');
    expect(participantRes.text).not.toContain('Sala Confidencial 42');

    // Organizador B -> 403 sem vazamento de dados do evento
    const orgB = await loginAs(app, 'org-b@catraca.local', 'OrgB123!');
    const orgBRes = await orgB.post(`${manageUrl}/cancel`);
    expect(orgBRes.status).toBe(403);
    expect(orgBRes.text).not.toContain('Evento Privado Org A');
    expect(orgBRes.text).not.toContain('Sala Confidencial 42');

    // Evento inexistente também retorna 403 genérico
    const nonexistentRes = await orgB.post(
      '/organizer/events/evt_nao_existe/cancel',
    );
    expect(nonexistentRes.status).toBe(403);

    // Evento do Organizador A permanece publicado
    const eventRow = await getPool().query<{ status: string }>(
      `SELECT status FROM events WHERE id = $1`,
      [eventId],
    );
    expect(eventRow.rows[0]!.status).toBe('published');
  });

  it('rejeita cancelamento de evento em rascunho ou já cancelado com 409 (R11)', async () => {
    const { orgA, eventId, manageUrl } = await createEventAsOrgA(app, {
      name: 'Workshop Rascunho',
      capacity: '15',
      price: '60,00',
      publish: false,
    });

    // Página de gestão de rascunho não exibe botão Cancelar evento
    const draftPage = await orgA.get(manageUrl);
    expect(draftPage.status).toBe(200);
    expect(draftPage.text).not.toContain('Cancelar evento');

    // Tentar cancelar rascunho retorna 409 e mantém status draft
    const cancelDraftRes = await orgA.post(`${manageUrl}/cancel`);
    expect(cancelDraftRes.status).toBe(409);
    expect(cancelDraftRes.text).toContain(
      'Apenas eventos publicados podem ser cancelados.',
    );

    const statusAfterDraftCancel = await getPool().query<{ status: string }>(
      `SELECT status FROM events WHERE id = $1`,
      [eventId],
    );
    expect(statusAfterDraftCancel.rows[0]!.status).toBe('draft');

    // Publica e cancela com sucesso
    const pubRes = await orgA.post(`${manageUrl}/publish`);
    expect(pubRes.status).toBe(302);

    const firstCancelRes = await orgA.post(`${manageUrl}/cancel`);
    expect(firstCancelRes.status).toBe(302);

    // Tentar cancelar novamente evento já cancelado retorna 409
    const secondCancelRes = await orgA.post(`${manageUrl}/cancel`);
    expect(secondCancelRes.status).toBe(409);
    expect(secondCancelRes.text).toContain('Este evento já foi cancelado.');

    const finalStatus = await getPool().query<{ status: string }>(
      `SELECT status FROM events WHERE id = $1`,
      [eventId],
    );
    expect(finalStatus.rows[0]!.status).toBe('cancelled');
  });
});
