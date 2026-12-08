export type SqlValue = string | number | null;
export interface SqlDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...values: SqlValue[]): unknown;
    all(...values: SqlValue[]): unknown[];
    run(...values: SqlValue[]): { changes: number | bigint };
  };
  close(): void;
}
export class RecordStore {
  constructor(
    readonly db: SqlDatabase,
    private transaction?: <T>(fn: () => T) => T,
  ) {}
  atomic<T>(fn: () => T): T {
    if (this.transaction) return this.transaction(fn);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  close() {
    this.db.close();
  }
}
