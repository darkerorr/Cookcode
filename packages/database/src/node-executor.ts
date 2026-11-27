/**
 * `node:sqlite` implementation of SqlExecutor — test-only (not exported from
 * the package entry so it never ends up in a browser bundle).
 */
import { DatabaseSync } from 'node:sqlite';
import type { ExecuteResult, SqlExecutor, SqlStatement, SqlValue } from './executor';
import { DatabaseError } from './executor';

export class NodeSqliteExecutor implements SqlExecutor {
  readonly db: DatabaseSync;

  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  async execute(sql: string, params: SqlValue[] = []): Promise<ExecuteResult> {
    try {
      const r = this.db.prepare(sql).run(...params);
      return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
    } catch (err) {
      throw new DatabaseError(String((err as Error).message), { cause: err });
    }
  }

  async select<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    try {
      return this.db.prepare(sql).all(...params) as T[];
    } catch (err) {
      throw new DatabaseError(String((err as Error).message), { cause: err });
    }
  }

  private tx(fn: () => void) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      fn();
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw new DatabaseError(String((err as Error).message), { cause: err });
    }
  }

  async batch(statements: SqlStatement[]): Promise<void> {
    this.tx(() => {
      for (const s of statements) this.db.prepare(s.sql).run(...(s.params ?? []));
    });
  }

  async script(sql: string): Promise<void> {
    this.tx(() => this.db.exec(sql));
  }
}
