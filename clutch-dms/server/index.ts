import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.ts';
import { api } from './routes.ts';
import { ensureSeed } from './seed.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = process.env.CLUTCH_DB ?? join(root, 'data', 'clutch.db');
const port = Number(process.env.PORT ?? 4400);

const db = openDb(dbPath);
ensureSeed(db);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200mb' }));
app.use('/api', api(db, join(root, 'samples')));
// Body-parser errors (bad JSON, too large) happen before the API router; answer them as JSON too.
app.use('/api', (err: { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === 'entity.too.large') { res.status(413).json({ error: 'That file is too large to upload in one piece (limit 200 MB).' }); return; }
  if (err?.type === 'entity.parse.failed') { res.status(400).json({ error: 'The request was not valid JSON.' }); return; }
  next(err);
});

const dist = join(root, 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(dist, 'index.html')));
}

app.listen(port, () => {
  console.log(`Clutch is running on http://localhost:${port}  (database: ${dbPath})`);
});
