import { describe, expect, it, vi } from "vitest";
import { addMissingOrigin } from "../dev-proxy";

describe("addMissingOrigin", () => {
  it("tells the API which address the page was opened on", () => {
    const setHeader = vi.fn();
    addMissingOrigin({ setHeader }, { headers: { host: "localhost:5173" } });
    expect(setHeader).toHaveBeenCalledWith("origin", "http://localhost:5173");
  });

  it("never replaces the origin the browser sent", () => {
    const setHeader = vi.fn();
    addMissingOrigin({ setHeader }, { headers: { host: "localhost:5173", origin: "http://evil.example" } });
    expect(setHeader).not.toHaveBeenCalled();
  });
});
