import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function findRepoRoot(startDir: string): string {
  let current = startDir;
  while (true) {
    const candidateSchema = path.join(current, 'backend', 'db', 'schema.sql');
    if (fs.existsSync(candidateSchema)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return path.resolve(startDir, '..', '..');
    }
    current = parent;
  }
}

export const REPO_ROOT = findRepoRoot(__dirname);
export const SCHEMA_PATH = path.resolve(REPO_ROOT, 'backend', 'db', 'schema.sql');

export function resolveDbPath(configuredPath?: string): string {
  const rawPath = configuredPath?.trim() || process.env['DB_PATH']?.trim() || './data/onboarding.db';
  return path.isAbsolute(rawPath) ? rawPath : path.resolve(REPO_ROOT, rawPath);
}

export function openDatabase(configuredPath?: string): Database.Database {
  const dbPath = resolveDbPath(configuredPath);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  return db;
}

export function initializeDatabase(db: Database.Database): void {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schemaSql);
}
