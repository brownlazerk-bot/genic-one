import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import accountRouter from './routes/account.ts';
import activityRouter from './routes/activity.ts';
import assistantRouter from './routes/assistant.ts';
import browserRouter from './routes/browser.ts';
import calendarRouter from './routes/calendar.ts';
import cronRouter from './routes/cron.ts';
import financeRouter from './routes/finance.ts';
import goalsRouter from './routes/goals.ts';
import memoriesRouter from './routes/memories.ts';
import memoryPreferencesRouter from './routes/memoryPreferences.ts';
import musicRouter from './routes/music.ts';
import notificationsRouter from './routes/notifications.ts';
import profileRouter from './routes/profile.ts';
import pushRouter from './routes/push.ts';
import remindersRouter from './routes/reminders.ts';
import systemRouter from './routes/system.ts';
import { attachModuleActivityLogger } from './middleware/activityLogger.ts';
import tasksRouter from './routes/tasks.ts';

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
  app.use('/api/memories', attachModuleActivityLogger('memory'), memoriesRouter);
  app.use('/api/memory-preferences', attachModuleActivityLogger('memory'), memoryPreferencesRouter);
  app.use('/api/assistant', attachModuleActivityLogger('assistant'), assistantRouter);
  app.use('/api/tasks', attachModuleActivityLogger('tasks'), tasksRouter);
  app.use('/api/calendar', attachModuleActivityLogger('calendar'), calendarRouter);
  app.use('/api/reminders', attachModuleActivityLogger('reminders'), remindersRouter);
  app.use('/api/notifications', attachModuleActivityLogger('notifications'), notificationsRouter);
  app.use('/api/finance', attachModuleActivityLogger('finance'), financeRouter);
  app.use('/api/music', attachModuleActivityLogger('music'), musicRouter);
  app.use('/api/browser', attachModuleActivityLogger('browser'), browserRouter);
  app.use('/api/goals', goalsRouter);
  app.use('/api/activity', activityRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/cron', cronRouter);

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
