import type { SqlStorage } from "@cloudflare/workers-types";
import type { SqlDatabase, SqlValue } from "../server/records";
export class DurableSqlDatabase implements SqlDatabase {
  constructor(private sql: SqlStorage) {}
  exec(query: string) {
    this.sql.exec(query);
  }
  prepare(query: string) {
    return {
      get: (...values: SqlValue[]) =>
        this.sql.exec(query, ...values).toArray()[0],
      all: (...values: SqlValue[]) => this.sql.exec(query, ...values).toArray(),
      run: (...values: SqlValue[]) => {
        const cursor = this.sql.exec(query, ...values);
        cursor.toArray();
        // Cloudflare counts index writes in rowsWritten. Repositories need
        // SQLite's count of table rows affected by the statement.
        if (cursor.rowsWritten === 0) return { changes: 0 };
        return { changes: this.sql.exec<{ count: number }>("SELECT changes() AS count").one().count };
      },
    };
  }
  close() {
    /* Storage lifecycle belongs to the Durable Object. */
  }
}
