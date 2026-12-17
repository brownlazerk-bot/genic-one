import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import assistantRouter from './routes/assistant.ts';
import memoriesRouter from './routes/memories.ts';
import memoryPreferencesRouter from './routes/memoryPreferences.ts';
import profileRouter from './routes/profile.ts';
import systemRouter from './routes/system.ts';

export function createApiApp(): Express {
  const app = express();

  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '100kb' }));

  app.use('/api', systemRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/memories', memoriesRouter);
  app.use('/api/memory-preferences', memoryPreferencesRouter);
  app.use('/api/assistant', assistantRouter);

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (err: unknown, req: Request, res: Response, _next: NextFunction) => {
      if (res.headersSent) {
        return;
      }

      if (
        err &&
        typeof err === 'object' &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.parse.failed'
      ) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }

      if (req.path.startsWith('/api')) {
        res.status(500).json({ error: 'Internal server error.' });
        return;
      }

      res.status(500).send('Internal server error.');
    }
  );

  return app;
}
