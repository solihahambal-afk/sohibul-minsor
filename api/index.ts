import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './_server/apiApp.js';

let cachedApp: ReturnType<typeof createApiApp> | null = null;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!cachedApp) {
      cachedApp = createApiApp();
    }
    return cachedApp(req as any, res as any);
  } catch (err) {
    console.error('API handler initialization error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'API server initialization failed.' }));
    }
  }
}
