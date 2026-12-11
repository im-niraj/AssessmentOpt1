import path from 'node:path';
import dotenv from 'dotenv';
import { initializeDatabase, openDatabase, REPO_ROOT } from '../db/database.js';
import { createApp } from './app.js';
import { createLLMProvider } from './llm/provider.js';

dotenv.config({ path: path.resolve(REPO_ROOT, '.env') });

const port = Number(process.env['PORT'] ?? 3001);
const db = openDatabase();
initializeDatabase(db);

const llm = createLLMProvider();
const app = createApp({ db, llm });

const server = app.listen(port, () => {
  console.log(
    `Multi-Agent Onboarding Reviewer API listening on http://localhost:${port} (AI_PROVIDER=${llm.name})`,
  );
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
