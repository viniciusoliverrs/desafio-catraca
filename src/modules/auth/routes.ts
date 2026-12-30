import { Router, type Response } from 'express';
import { escapeHtml, renderLayout } from '../../views/layout.js';
import {
  AuthenticatedRequest,
  SESSION_COOKIE_NAME,
} from './middleware.js';
import {
  AuthError,
  authenticateUser,
  createSession,
  deleteSession,
  registerParticipant,
} from './service.js';

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/register', (req: AuthenticatedRequest, res: Response) => {
    if (req.user) {
      res.redirect(req.user.role === 'organizer' ? '/organizer' : '/');
      return;
    }
    res.send(renderRegisterPage());
  });

  router.post('/register', async (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    try {
      const user = await registerParticipant({ name, email, password });
      const token = await createSession(user.id);
      res.cookie(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      });
      res.redirect('/');
    } catch (err) {
      if (err instanceof AuthError) {
        res
          .status(err.statusCode)
          .send(renderRegisterPage({ name, email, error: err.message }));
        return;
      }
      throw err;
    }
  });

  router.get('/login', (req: AuthenticatedRequest, res: Response) => {
    if (req.user) {
      res.redirect(req.user.role === 'organizer' ? '/organizer' : '/');
      return;
    }
    res.send(renderLoginPage());
  });

  router.post('/login', async (req: AuthenticatedRequest, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    try {
      const user = await authenticateUser({ email, password });
      const token = await createSession(user.id);
      res.cookie(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      });
      res.redirect(user.role === 'organizer' ? '/organizer' : '/');
    } catch (err) {
      if (err instanceof AuthError) {
        res
          .status(err.statusCode)
          .send(renderLoginPage({ email, error: err.message }));
        return;
      }
      throw err;
    }
  });

  router.post('/logout', async (req: AuthenticatedRequest, res: Response) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token === 'string' && token.length > 0) {
      await deleteSession(token);
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.redirect('/');
  });

  return router;
}

function renderRegisterPage(opts?: {
  name?: string;
  email?: string;
  error?: string;
}): string {
  return renderLayout({
    title: 'Criar conta',
    flashError: opts?.error,
    body: `
      <div class="card">
        <h1>Criar conta de participante</h1>
        <form method="POST" action="/register">
          <div class="field">
            <label for="name">Nome</label>
            <input id="name" name="name" type="text" required value="${escapeHtml(opts?.name ?? '')}" />
          </div>
          <div class="field">
            <label for="email">E-mail</label>
            <input id="email" name="email" type="email" required value="${escapeHtml(opts?.email ?? '')}" />
          </div>
          <div class="field">
            <label for="password">Senha</label>
            <input id="password" name="password" type="password" required minlength="4" />
          </div>
          <button type="submit" class="btn">Criar conta</button>
        </form>
        <p>Já tem conta? <a href="/login">Entrar</a></p>
      </div>
    `,
  });
}

function renderLoginPage(opts?: { email?: string; error?: string }): string {
  return renderLayout({
    title: 'Entrar',
    flashError: opts?.error,
    body: `
      <div class="card">
        <h1>Entrar</h1>
        <form method="POST" action="/login">
          <div class="field">
            <label for="email">E-mail</label>
            <input id="email" name="email" type="email" required value="${escapeHtml(opts?.email ?? '')}" />
          </div>
          <div class="field">
            <label for="password">Senha</label>
            <input id="password" name="password" type="password" required />
          </div>
          <button type="submit" class="btn">Entrar</button>
        </form>
        <p>Novo por aqui? <a href="/register">Criar conta de participante</a></p>
      </div>
    `,
  });
}
