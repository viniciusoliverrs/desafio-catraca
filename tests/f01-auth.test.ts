import express from 'express';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runSeed, SEED_USERS } from '../src/db/seed.js';
import { requirePartnerApiKey } from '../src/modules/auth/middleware.js';
import { resetDatabase, teardownDatabase } from './helpers/db.js';

describe('F01 - Autenticação, Controle de Acesso e Harness', () => {
  const app = createApp();

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await teardownDatabase();
  });

  it('health endpoint responde 200 ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('seed é idempotente e cria 2 organizadores e 1 participante', async () => {
    await expect(runSeed()).resolves.toBeUndefined();
    await expect(runSeed()).resolves.toBeUndefined();

    for (const user of SEED_USERS) {
      const loginRes = await request(app)
        .post('/login')
        .type('form')
        .send({ email: user.email, password: user.password });
      expect(loginRes.status).toBe(302);
    }
  });

  it('participante consegue criar conta, entrar e sair', async () => {
    const agent = request.agent(app);
    const registerRes = await agent
      .post('/register')
      .type('form')
      .send({
        name: 'Maria Teste',
        email: 'maria@example.com',
        password: 'password123',
      });
    expect(registerRes.status).toBe(302);
    expect(registerRes.headers.location).toBe('/');

    const homeRes = await agent.get('/');
    expect(homeRes.status).toBe(200);
    expect(homeRes.text).toContain('Maria Teste');
    expect(homeRes.text).toContain('Meus ingressos');

    const logoutRes = await agent.post('/logout');
    expect(logoutRes.status).toBe(302);

    const afterLogout = await agent.get('/');
    expect(afterLogout.text).not.toContain('Maria Teste');
    expect(afterLogout.text).toContain('Entrar');
  });

  it('visitante e participante não acessam área de organizador (R13)', async () => {
    // Visitante -> redirect para /login
    const guestRes = await request(app).get('/organizer');
    expect(guestRes.status).toBe(302);
    expect(guestRes.headers.location).toBe('/login');

    // Participante -> 403
    const partAgent = request.agent(app);
    await partAgent
      .post('/login')
      .type('form')
      .send({ email: 'participante@catraca.local', password: 'Part123!' });
    const partRes = await partAgent.get('/organizer');
    expect(partRes.status).toBe(403);
    expect(partRes.text).toContain('Acesso negado');

    // Organizador A -> 200
    const orgAgent = request.agent(app);
    await orgAgent
      .post('/login')
      .type('form')
      .send({ email: 'org-a@catraca.local', password: 'OrgA123!' });
    const orgRes = await orgAgent.get('/organizer');
    expect(orgRes.status).toBe(200);
    expect(orgRes.text).toContain('Organizador A');
  });

  it('middleware requirePartnerApiKey exige X-Api-Key válido', async () => {
    const testApp = express();
    testApp.get('/partner-probe', requirePartnerApiKey, (_req, res) => {
      res.json({ ok: true });
    });

    const noKey = await request(testApp).get('/partner-probe');
    expect(noKey.status).toBe(401);
    expect(noKey.body).toEqual({ error: 'unauthorized' });

    const wrongKey = await request(testApp)
      .get('/partner-probe')
      .set('X-Api-Key', 'wrong-key');
    expect(wrongKey.status).toBe(401);
    expect(wrongKey.body).toEqual({ error: 'unauthorized' });

    const validKey = await request(testApp)
      .get('/partner-probe')
      .set('X-Api-Key', 'catraca-partner-key-2026');
    expect(validKey.status).toBe(200);
    expect(validKey.body).toEqual({ ok: true });
  });
});
