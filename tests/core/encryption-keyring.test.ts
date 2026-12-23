import { describe, expect, it } from "vitest";
import { loadControlPlaneConfig } from "../../src/core/control-plane-config.js";
import { buildKeyring, decodeEncryptionKey } from "../../src/core/encryption-keyring.js";

const k1 = Buffer.alloc(32, 1);
const k2 = Buffer.alloc(32, 2);
const b64 = (key: Buffer) => key.toString("base64");

describe("buildKeyring", () => {
  it("holds only the active key when no previous keys are set", () => {
    const keyring = buildKeyring("v1", k1, undefined);
    expect([...keyring.keys()]).toEqual(["v1"]);
    expect(keyring.get("v1")?.equals(k1)).toBe(true);
  });

  it("adds previous keys by version and ignores blank entries", () => {
    const keyring = buildKeyring("v2", k2, ` v1:${b64(k1)} , ,v2:${b64(k2)}`);
    expect(keyring.get("v1")?.equals(k1)).toBe(true);
    expect(keyring.get("v2")?.equals(k2)).toBe(true);
  });

  it("rejects a different key for the active version", () => {
    expect(() => buildKeyring("v2", k2, `v2:${b64(k1)}`)).toThrow(
      "different key for active version v2",
    );
  });

  it("rejects malformed entries", () => {
    for (const raw of ["v1", `:${b64(k1)}`, "v1:"]) {
      expect(() => buildKeyring("v2", k2, raw)).toThrow("<version>:<base64 key>");
    }
  });

  it("names the version, not the value, for a wrong-size key", () => {
    const short = Buffer.alloc(16, 3).toString("base64");
    let message = "";
    try {
      buildKeyring("v2", k2, `v1:${short}`);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe("CONTROL_PLANE_ENCRYPTION_KEYS v1 must be a base64-encoded 32-byte key");
    expect(message).not.toContain(short);
  });
});

describe("decodeEncryptionKey", () => {
  it("decodes a 32-byte key", () => {
    expect(decodeEncryptionKey(b64(k1), "X").equals(k1)).toBe(true);
  });
});

describe("loadControlPlaneConfig keyring", () => {
  it("loads previous keys from CONTROL_PLANE_ENCRYPTION_KEYS", () => {
    const config = loadControlPlaneConfig({
      ADMIN_API_TOKEN: "tok",
      DATABASE_URL: "postgres://x",
      CONTROL_PLANE_ENCRYPTION_KEY: b64(k2),
      CONTROL_PLANE_ENCRYPTION_KEY_VERSION: "v2",
      CONTROL_PLANE_ENCRYPTION_KEYS: `v1:${b64(k1)}`,
    });
    expect([...(config.encryptionKeys?.keys() ?? [])].sort()).toEqual(["v1", "v2"]);
  });
});
