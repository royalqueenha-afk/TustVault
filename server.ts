import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { requestIdMiddleware } from './src/server/middleware/requestId.ts';
import authRouter from './src/server/routes/auth.ts';
import documentsRouter from './src/server/routes/documents.ts';
import sharingRouter from './src/server/routes/sharing.ts';
import auditRouter from './src/server/routes/audit.ts';
import profileRouter from './src/server/routes/profile.ts';

const PORT = 3000;

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Ensure private vault directory exists outside web root
  const vaultDir = path.resolve(process.cwd(), 'storage', 'vault');
  if (!fs.existsSync(vaultDir)) {
    fs.mkdirSync(vaultDir, { recursive: true });
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestIdMiddleware);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'TrustVault' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/documents', sharingRouter);
  app.use('/api/documents', documentsRouter);
  app.use('/api/audit-logs', auditRouter);
  app.use('/api/profile', profileRouter);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TrustVault server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TrustVault server:', err);
  process.exit(1);
});
