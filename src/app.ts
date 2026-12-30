import cookieParser from 'cookie-parser';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  AuthenticatedRequest,
  attachCurrentUser,
  requireOrganizer,
} from './modules/auth/middleware.js';
import { createAuthRouter } from './modules/auth/routes.js';
import { renderLayout } from './views/layout.js';

export function createApp(): Express {
  const app = express();

  app.use(cookieParser());
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(attachCurrentUser);

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.use(createAuthRouter());

  // Temporary placeholders replaced by F02
  app.get('/', (req: AuthenticatedRequest, res: Response) => {
    res.send(
      renderLayout({
        title: 'Vitrine',
        user: req.user,
        body: '<h1>Eventos disponíveis</h1><p>Nenhum evento publicado no momento.</p>',
      }),
    );
  });

  app.get(
    '/organizer',
    requireOrganizer,
    (req: AuthenticatedRequest, res: Response) => {
      res.send(
        renderLayout({
          title: 'Área do Organizador',
          user: req.user,
          body: '<h1>Área do Organizador</h1><p>Gerencie seus eventos.</p>',
        }),
      );
    },
  );

  // Error handler
  app.use(
    (
      err: unknown,
      req: Request,
      res: Response,
      _next: NextFunction,
    ): void => {
      if (
        err instanceof SyntaxError &&
        'status' in err &&
        (err as { status?: number }).status === 400 &&
        req.path.startsWith('/api/partner')
      ) {
        res.status(422).json({ error: 'invalid_request' });
        return;
      }
      console.error('Unhandled error:', err);
      if (req.path.startsWith('/api/')) {
        res.status(500).json({ error: 'internal_error' });
        return;
      }
      res.status(500).send(
        renderLayout({
          title: 'Erro interno',
          body: '<h1>Erro interno</h1><p>Ocorreu um erro inesperado.</p>',
        }),
      );
    },
  );

  return app;
}
