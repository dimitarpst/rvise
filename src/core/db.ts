import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { demoCourse } from "./course";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  name TEXT NOT NULL,
  role TEXT,
  learner TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
-- Only for accounts made with an email and a password. Kept apart from "users" so a user row never carries it.
CREATE TABLE IF NOT EXISTS passwords (
  user_id TEXT PRIMARY KEY,
  hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS enrollments (
  learner TEXT NOT NULL,
  course_id TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (learner, course_id)
);
CREATE TABLE IF NOT EXISTS slides (
  course_id TEXT NOT NULL,
  file TEXT NOT NULL,
  page INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (course_id, file, page)
);
CREATE VIRTUAL TABLE IF NOT EXISTS slides_search USING fts5 (text, course_id UNINDEXED, file UNINDEXED, page UNINDEXED, tokenize = 'porter unicode61');
CREATE TABLE IF NOT EXISTS learners (
  code TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS exercises (
  id TEXT PRIMARY KEY,
  learner TEXT NOT NULL,
  course_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  spec TEXT NOT NULL,
  planted TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  attempts INTEGER NOT NULL DEFAULT 0,
  misconception TEXT,
  reflection TEXT,
  reflection_feedback TEXT,
  created_at INTEGER NOT NULL,
  solved_at INTEGER
);
CREATE INDEX IF NOT EXISTS exercises_learner ON exercises (learner, created_at);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exercise_id TEXT NOT NULL,
  learner TEXT NOT NULL,
  at INTEGER NOT NULL,
  graph TEXT NOT NULL,
  correct INTEGER NOT NULL,
  step INTEGER,
  misconception TEXT,
  planted_fixed INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_exercise ON attempts (exercise_id);
CREATE TABLE IF NOT EXISTS steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  via TEXT NOT NULL,
  action TEXT NOT NULL,
  learner TEXT,
  exercise_id TEXT,
  input TEXT,
  output TEXT,
  ok INTEGER NOT NULL,
  ms INTEGER NOT NULL
);
-- Sign-in for assistants (OAuth). An assistant's app registers itself as a client, the student allows it
-- on the website, and it gets a token. Codes and tokens are stored hashed, never as issued.
CREATE TABLE IF NOT EXISTS oauth_clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  redirect_uris TEXT NOT NULL,
  secret_hash TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_codes (
  hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  challenge TEXT NOT NULL,
  resource TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_tokens (
  hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  resource TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
`;

// One connection per process. Kept on globalThis so a dev-server reload doesn't open a second one.
const holder = globalThis as { __db?: DatabaseSync; __schema?: number };

// Raise this whenever the schema below changes, so a connection kept across a reload is brought up to date.
const SCHEMA_VERSION = 7;

export function db(): DatabaseSync {
  if (holder.__db && holder.__schema === SCHEMA_VERSION) return holder.__db;
  const dir = process.env.DATA_DIR ?? join(process.cwd(), "data");
  // A fixed file name, so renaming the product never starts an empty database.
  const file = process.env.DATABASE_FILE ?? join(dir, "app.db");
  if (file !== ":memory:") mkdirSync(dir, { recursive: true });
  const d = holder.__db ?? new DatabaseSync(file);
  d.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000;");
  d.exec(SCHEMA);
  // Columns added after the first release. SQLite has no "add column if not exists".
  // owner: the lecturer's user id (none for the open demo course). code: what students type to join.
  for (const [table, column] of [["exercises", "reflection_clear INTEGER"], ["exercises", "reflection_verdict TEXT"], ["courses", "owner TEXT"], ["courses", "code TEXT"], ["courses", "status TEXT NOT NULL DEFAULT 'published'"]]) {
    try {
      d.exec(`ALTER TABLE ${table} ADD COLUMN ${column}`);
    } catch {
      // Already there.
    }
  }
  d.exec("CREATE UNIQUE INDEX IF NOT EXISTS courses_code ON courses (code)");
  d.prepare("INSERT INTO courses (id, title, data) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET title = excluded.title, data = excluded.data")
    .run(demoCourse.id, demoCourse.title, JSON.stringify(demoCourse));
  holder.__db = d;
  holder.__schema = SCHEMA_VERSION;
  return d;
}

/** Closes the connection so the next call opens a fresh one. For tests. */
export function resetDb() {
  holder.__db?.close();
  holder.__db = undefined;
}
