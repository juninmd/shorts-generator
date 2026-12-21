import { describe, it, expect, vi } from "vitest";
import { withTransaction } from "../../src/core/control-plane-db.js";

describe("withTransaction", () => {
  it("delegates to the handle when it runs transactions itself (SQLite proxy)", async () => {
    const inner = vi.fn(async (work: (c: unknown) => Promise<string>) => work({}));
    const db = { query: vi.fn(), withTransaction: inner };
    await expect(withTransaction(db as never, async () => "done")).resolves.toBe("done");
    expect(inner).toHaveBeenCalledTimes(1);
  });

  it("commits on success and releases the client", async () => {
    const client = { query: vi.fn(async () => ({ rows: [] })), release: vi.fn() };
    const db = { query: vi.fn(), connect: vi.fn(async () => client) };
    await withTransaction(db as never, async () => 1);
    expect(client.query.mock.calls.map((c) => c[0])).toEqual(["BEGIN", "COMMIT"]);
    expect(client.release).toHaveBeenCalled();
  });

  it("rejects a handle that can neither open a client nor run a transaction", async () => {
    const db = { query: vi.fn() };
    await expect(withTransaction(db as never, async () => 1)).rejects.toThrow("cannot open a transaction");
  });
});
