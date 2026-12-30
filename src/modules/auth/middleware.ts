import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getConfig } from '../../config.js';
import { renderLayout } from '../../views/layout.js';
import { AuthUser, getUserBySessionToken } from './service.js';

export const SESSION_COOKIE_NAME = 'catraca_session';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export async function attachCurrentUser(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token === 'string' && token.length > 0) {
      const user = await getUserBySessionToken(token);
      if (user) {
        req.user = user;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.redirect('/login');
    return;
  }
  next();
}

export function requireParticipant(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.redirect('/login');
    return;
  }
  if (req.user.role !== 'participant') {
    res
      .status(403)
      .send(
        renderLayout({
          title: 'Acesso negado',
          user: req.user,
          body: '<h1>Acesso negado</h1><p>Esta área é exclusiva para participantes.</p>',
        }),
      );
    return;
  }
  next();
}

export function requireOrganizer(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.redirect('/login');
    return;
  }
  if (req.user.role !== 'organizer') {
    res
      .status(403)
      .send(
        renderLayout({
          title: 'Acesso negado',
          user: req.user,
          body: '<h1>Acesso negado</h1><p>Você não tem permissão para acessar a área de organizador.</p>',
        }),
      );
    return;
  }
  next();
}

export function requirePartnerApiKey(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const provided = req.header('X-Api-Key');
  const expected = getConfig().partnerApiKey;

  if (!provided) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  next();
}
