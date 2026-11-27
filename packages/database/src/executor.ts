/**
 * Minimal SQL execution contract. Implemented by the Tauri/rusqlite bridge in
 * the desktop app and by `node:sqlite` in tests, so repositories are tested
 * against a real SQLite engine.
 */
export type SqlValue = string | number | null;

export interface SqlStatement {
  sql: string;
  params?: SqlValue[];
}

export interface ExecuteResult {
  rowsAffected: number;
  lastInsertId: number;
}

export interface SqlExecutor {
  execute(sql: string, params?: SqlValue[]): Promise<ExecuteResult>;
  select<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs all statements in one transaction: all succeed or none is applied. */
  batch(statements: SqlStatement[]): Promise<void>;
  /** Runs a multi-statement script in one transaction (migrations). */
  script(sql: string): Promise<void>;
}

export class DatabaseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'DatabaseError';
  }
}
