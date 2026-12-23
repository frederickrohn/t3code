/* oxlint-disable effecttsgo/node-builtin-import effecttsgo/global-date -- manages a standalone local SQLite trace-history database via node:sqlite */
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";

import type { FileTraceAction, FileTraceRecordInput } from "@t3tools/contracts";

export const MAX_TRACE_ENTRIES_PER_THREAD = 100;
const STALE_TRACE_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const DUPLICATE_WINDOW_MS = 1000;

export interface FileTraceEvent {
  readonly id: number;
  readonly threadId: string;
  readonly cwd: string;
  readonly action: FileTraceAction;
  readonly fromFile: string | null;
  readonly fromLine: number | null;
  readonly symbol: string | null;
  readonly toFile: string;
  readonly toLine: number | null;
  readonly preview: string | null;
  readonly createdAt: string;
}

export class FileTraceStore {
  readonly #dbPath: string;
  #db: NodeSqlite.DatabaseSync | null = null;
  #writeCount = 0;

  constructor(dbPath: string) {
    this.#dbPath = dbPath;
  }

  #open(): NodeSqlite.DatabaseSync {
    if (this.#db) return this.#db;
    NodeFS.mkdirSync(NodePath.dirname(this.#dbPath), { recursive: true });
    const db = new NodeSqlite.DatabaseSync(this.#dbPath);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS file_trace_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        thread_id TEXT NOT NULL,
        cwd TEXT NOT NULL,
        action TEXT NOT NULL,
        from_file TEXT,
        from_line INTEGER,
        symbol TEXT,
        to_file TEXT NOT NULL,
        to_line INTEGER,
        preview TEXT,
        created_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_file_trace_thread_id
        ON file_trace_events (thread_id, id DESC);
    `);
    this.#db = db;
    return db;
  }

  record(input: FileTraceRecordInput): boolean {
    try {
      const db = this.#open();
      const nowMs = Date.now();

      // Skip exact back-to-back duplicates fired within 1 second.
      const last = db
        .prepare(
          `SELECT action, to_file, to_line, created_at_ms
           FROM file_trace_events
           WHERE thread_id = ?
           ORDER BY id DESC
           LIMIT 1`,
        )
        .get(input.threadId) as
        | { action: string; to_file: string; to_line: number | null; created_at_ms: number }
        | undefined;

      if (
        last &&
        last.action === input.action &&
        last.to_file === input.toFile &&
        (last.to_line ?? null) === (input.toLine ?? null) &&
        nowMs - last.created_at_ms < DUPLICATE_WINDOW_MS
      ) {
        return false;
      }

      db.prepare(
        `INSERT INTO file_trace_events (
          thread_id, cwd, action, from_file, from_line, symbol, to_file, to_line, preview, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        input.threadId,
        input.cwd,
        input.action,
        input.fromFile ?? null,
        input.fromLine ?? null,
        input.symbol ?? null,
        input.toFile,
        input.toLine ?? null,
        input.preview ?? null,
        nowMs,
      );

      // Keep only the most recent MAX_TRACE_ENTRIES_PER_THREAD rows for this thread.
      db.prepare(
        `DELETE FROM file_trace_events
         WHERE thread_id = ?
           AND id NOT IN (
             SELECT id FROM file_trace_events
             WHERE thread_id = ?
             ORDER BY id DESC
             LIMIT ?
           )`,
      ).run(input.threadId, input.threadId, MAX_TRACE_ENTRIES_PER_THREAD);

      // Periodically prune stale threads settled outside this fork.
      this.#writeCount += 1;
      if (this.#writeCount % 50 === 0) {
        db.prepare(`DELETE FROM file_trace_events WHERE created_at_ms < ?`).run(
          nowMs - STALE_TRACE_AGE_MS,
        );
      }

      return true;
    } catch {
      return false;
    }
  }

  list(threadId: string, limit = MAX_TRACE_ENTRIES_PER_THREAD): FileTraceEvent[] {
    try {
      const db = this.#open();
      const clampedLimit = Math.max(1, Math.min(MAX_TRACE_ENTRIES_PER_THREAD, Math.floor(limit)));
      const rows = db
        .prepare(
          `SELECT id, thread_id, cwd, action, from_file, from_line, symbol, to_file, to_line, preview, created_at_ms
           FROM file_trace_events
           WHERE thread_id = ?
           ORDER BY id DESC
           LIMIT ?`,
        )
        .all(threadId, clampedLimit) as Array<{
        id: number;
        thread_id: string;
        cwd: string;
        action: FileTraceAction;
        from_file: string | null;
        from_line: number | null;
        symbol: string | null;
        to_file: string;
        to_line: number | null;
        preview: string | null;
        created_at_ms: number;
      }>;

      // Return oldest -> newest so the agent reads the trace chronologically.
      return rows.reverse().map((row) => ({
        id: row.id,
        threadId: row.thread_id,
        cwd: row.cwd,
        action: row.action,
        fromFile: row.from_file,
        fromLine: row.from_line,
        symbol: row.symbol,
        toFile: row.to_file,
        toLine: row.to_line,
        preview: row.preview,
        createdAt: new Date(row.created_at_ms).toISOString(),
      }));
    } catch {
      return [];
    }
  }

  clearThread(threadId: string): void {
    try {
      const db = this.#open();
      db.prepare(`DELETE FROM file_trace_events WHERE thread_id = ?`).run(threadId);
    } catch {
      // Ignore cleanup errors
    }
  }

  close(): void {
    if (!this.#db) return;
    try {
      this.#db.close();
    } catch {
      // ignore
    }
    this.#db = null;
  }
}

const storesByStateDir = new Map<string, FileTraceStore>();
let activeStateDir: string | undefined;

export function setActiveFileTraceStateDir(stateDir: string): void {
  activeStateDir = stateDir;
}

export function getFileTraceStore(stateDir?: string): FileTraceStore {
  const resolvedStateDir =
    stateDir ??
    activeStateDir ??
    NodePath.join(process.env.T3CODE_HOME ?? NodePath.join(NodeOS.homedir(), ".t3"), "userdata");
  const existing = storesByStateDir.get(resolvedStateDir);
  if (existing) return existing;
  const store = new FileTraceStore(NodePath.join(resolvedStateDir, "trace-history.sqlite"));
  storesByStateDir.set(resolvedStateDir, store);
  return store;
}
