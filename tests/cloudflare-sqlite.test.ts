import { expect, it, vi } from "vitest";
import { DurableSqlDatabase } from "../cloudflare/sqlite";

it("reports logical row changes for an indexed update and zero for a missing row", () => {
  const query = "UPDATE jobs SET status='FUNDED' WHERE id=?";
  const exec = vi.fn()
    .mockReturnValueOnce({ rowsWritten: 3, toArray: () => [] })
    .mockReturnValueOnce({ one: () => ({ count: 1 }) })
    .mockReturnValueOnce({ rowsWritten: 0, toArray: () => [] });
  const db = new DurableSqlDatabase({ exec } as unknown as ConstructorParameters<typeof DurableSqlDatabase>[0]);
  const update = db.prepare(query);

  expect(update.run("existing")).toEqual({ changes: 1 });
  expect(update.run("missing")).toEqual({ changes: 0 });
  expect(exec.mock.calls).toEqual([
    [query, "existing"],
    ["SELECT changes() AS count"],
    [query, "missing"],
  ]);
});
