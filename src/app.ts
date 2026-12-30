import cookieParser from 'cookie-parser';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  attachCurrentUser,
  requirePartnerApiKey,
} from './modules/auth/middleware.js';
import { createAuthRouter } from './modules/auth/routes.js';
import { createCancellationRouter } from './modules/cancellation/routes.js';
import { createCheckinRouter } from './modules/checkin/routes.js';
import { createEventsRouter } from './modules/events/routes.js';
import { createPartnerRouter } from './modules/partner/routes.js';
import { createPurchasesRouter } from './modules/purchases/routes.js';
import { renderLayout } from './views/layout.js';

export function createApp(): Express {
  const app = express();

  app.use('/api/partner', requirePartnerApiKey);
  app.use(cookieParser());
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(attachCurrentUser);

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.use(createAuthRouter());
  app.use(createEventsRouter());
  app.use(createPurchasesRouter());
  app.use('/api/partner', createPartnerRouter());
  app.use(createCheckinRouter());
  app.use(createCancellationRouter());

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
