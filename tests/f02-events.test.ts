import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetDatabase, teardownDatabase } from './helpers/db.js';

function futureIso(daysAhead = 30): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

function pastIso(daysAgo = 1): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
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

describe('F02 - Gestão de Eventos e Vitrine Pública', () => {
  const app = createApp();

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await teardownDatabase();
  });

  it('rejeita evento com data no passado, lotação < 1 ou preço <= 0 (R01)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');

    const pastRes = await orgA
      .post('/organizer/events')
      .type('form')
      .send({
        name: 'Show Passado',
        startsAt: pastIso(1),
        location: 'Bar Central',
        capacity: '10',
        price: '50,00',
      });
    expect(pastRes.status).toBe(422);
    expect(pastRes.text).toContain('futuro');

    const zeroCapRes = await orgA
      .post('/organizer/events')
      .type('form')
      .send({
        name: 'Show Zero',
        startsAt: futureIso(10),
        location: 'Bar Central',
        capacity: '0',
        price: '50,00',
      });
    expect(zeroCapRes.status).toBe(422);

    const zeroPriceRes = await orgA
      .post('/organizer/events')
      .type('form')
      .send({
        name: 'Show Grátis',
        startsAt: futureIso(10),
        location: 'Bar Central',
        capacity: '10',
        price: '0',
      });
    expect(zeroPriceRes.status).toBe(422);
  });

  it('nasce como rascunho fora da vitrine e aparece após publicação (R02, R04, R05)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');

    const createRes = await orgA
      .post('/organizer/events')
      .type('form')
      .send({
        name: 'Jazz no Porão',
        startsAt: futureIso(30),
        location: 'Porão da Augusta',
        capacity: '2',
        price: '100,00',
      });
    expect(createRes.status).toBe(302);
    const manageUrl = createRes.headers.location!;
    expect(manageUrl).toMatch(/^\/organizer\/events\/evt_/);

    // Rascunho não aparece na vitrine
    const vitrineBefore = await request(app).get('/');
    expect(vitrineBefore.status).toBe(200);
    expect(vitrineBefore.text).not.toContain('Jazz no Porão');

    // Publica o evento
    const pubRes = await orgA.post(`${manageUrl}/publish`);
    expect(pubRes.status).toBe(302);

    // Agora aparece na vitrine com preço e vagas disponíveis
    const vitrineAfter = await request(app).get('/');
    expect(vitrineAfter.status).toBe(200);
    expect(vitrineAfter.text).toContain('Jazz no Porão');
    expect(vitrineAfter.text).toContain('R$ 100,00');
    expect(vitrineAfter.text).toContain('Vagas disponíveis:</strong> 2');
  });

  it('permite editar preço e aumentar lotação e rejeita data passada na edição (R01, R03)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');

    const createRes = await orgA
      .post('/organizer/events')
      .type('form')
      .send({
        name: 'Workshop Node',
        startsAt: futureIso(20),
        location: 'Sala 1',
        capacity: '5',
        price: '100,00',
      });
    const manageUrl = createRes.headers.location!;

    // Edição com data passada falha
    const badEdit = await orgA
      .post(`${manageUrl}/edit`)
      .type('form')
      .send({
        name: 'Workshop Node',
        startsAt: pastIso(2),
        location: 'Sala 1',
        capacity: '5',
        price: '100,00',
      });
    expect(badEdit.status).toBe(422);

    // Edição válida aumenta lotação e muda preço
    const goodEdit = await orgA
      .post(`${manageUrl}/edit`)
      .type('form')
      .send({
        name: 'Workshop Node Pro',
        startsAt: futureIso(25),
        location: 'Sala 2',
        capacity: '8',
        price: '150,00',
      });
    expect(goodEdit.status).toBe(302);

    const managePage = await orgA.get(manageUrl);
    expect(managePage.status).toBe(200);
    expect(managePage.text).toContain('Workshop Node Pro');
    expect(managePage.text).toContain('R$ 150,00');
    expect(managePage.text).toContain('Lotação:</strong> 8');
  });

  it('isola eventos entre Organizador A, Organizador B, Participante e Visitante (R13, XF-01)', async () => {
    const orgA = await loginAs(app, 'org-a@catraca.local', 'OrgA123!');
    const createRes = await orgA
      .post('/organizer/events')
      .type('form')
      .send({
        name: 'Evento Secreto A',
        startsAt: futureIso(30),
        location: 'Local Secreto A',
        capacity: '15',
        price: '123,45',
      });
    const manageUrl = createRes.headers.location!;

    // Organizador B não vê na lista nem na URL direta
    const orgB = await loginAs(app, 'org-b@catraca.local', 'OrgB123!');
    const listB = await orgB.get('/organizer');
    expect(listB.status).toBe(200);
    expect(listB.text).not.toContain('Evento Secreto A');

    const directB = await orgB.get(manageUrl);
    expect(directB.status).toBe(403);
    expect(directB.text).not.toContain('Evento Secreto A');
    expect(directB.text).not.toContain('Local Secreto A');
    expect(directB.text).not.toContain('123,45');

    // Participante recebe 403 sem vazamento
    const part = await loginAs(app, 'participante@catraca.local', 'Part123!');
    const directPart = await part.get(manageUrl);
    expect(directPart.status).toBe(403);
    expect(directPart.text).not.toContain('Evento Secreto A');

    // Visitante é redirecionado para /login sem vazamento
    const directGuest = await request(app).get(manageUrl);
    expect(directGuest.status).toBe(302);
    expect(directGuest.headers.location).toBe('/login');
    expect(directGuest.text).not.toContain('Evento Secreto A');
  });
});
