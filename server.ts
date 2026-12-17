import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getServerConfig } from './server/config/env.ts';
import assistantRouter from './server/routes/assistant.ts';
import memoriesRouter from './server/routes/memories.ts';
import memoryPreferencesRouter from './server/routes/memoryPreferences.ts';
import profileRouter from './server/routes/profile.ts';
import systemRouter from './server/routes/system.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function injectPublicConfigIntoHtml(html: string): string {
  const { supabaseUrl, supabaseAnonKey } = getServerConfig();
  const payload = JSON.stringify({
    supabaseUrl,
    supabaseAnonKey,
    configured: Boolean(supabaseUrl && supabaseAnonKey),
  }).replace(/</g, '\\u003c');

  const tag = `<script id="genic-public-config" type="application/json">${payload}</script>`;
  if (html.includes('</head>')) {
    return html.replace('</head>', `  ${tag}\n  </head>`);
  }
  return `${tag}\n${html}`;
}

async function startServer() {
  const config = getServerConfig();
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

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const rawHtml = fs.readFileSync(indexFile, 'utf8');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        res.send(injectPublicConfigIntoHtml(rawHtml));
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`GENIC server listening on http://0.0.0.0:${config.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GENIC server:', err);
  process.exit(1);
});
