import { describe, expect, it } from "vitest";
import { createSecretStore } from "../../src/core/secret-store.js";

const baseConfig = {
  adminToken: "admin-token",
  allowedOrigins: ["http://localhost:5173"],
  databaseUrl: "postgres://example",
  encryptionKey: Buffer.alloc(32, 7),
  encryptionKeyVersion: "v1",
} as const;

describe("SecretStore", () => {
  it("encrypts and decrypts a token roundtrip", () => {
    const store = createSecretStore(baseConfig);

    const secret = store.encryptToken("channel-1", "account-1", "refresh-token");
    const decrypted = store.decryptToken("channel-1", "account-1", secret);

    expect(decrypted).toBe("refresh-token");
    expect(secret.keyVersion).toBe("v1");
    expect(secret.ciphertext).not.toBe("refresh-token");
  });

  it("rejects decryption with a different channel context", () => {
    const store = createSecretStore(baseConfig);
    const secret = store.encryptToken("channel-1", "account-1", "refresh-token");

    expect(() =>
      store.decryptToken("channel-2", "account-1", secret),
    ).toThrow("Failed to decrypt publishing account token");
  });
});
describe("SecretStore key rotation", () => {
  const v1Key = Buffer.alloc(32, 1);
  const v2Key = Buffer.alloc(32, 2);
  const v1Store = createSecretStore({ ...baseConfig, encryptionKey: v1Key, encryptionKeyVersion: "v1" });
  const rotated = createSecretStore({
    ...baseConfig,
    encryptionKey: v2Key,
    encryptionKeyVersion: "v2",
    encryptionKeys: new Map([["v1", v1Key], ["v2", v2Key]]),
  });

  it("decrypts a v1 secret after v2 becomes the active key", () => {
    const old = v1Store.encryptToken("channel-1", "account-1", "old-token");
    expect(rotated.decryptToken("channel-1", "account-1", old)).toBe("old-token");
  });

  it("writes new secrets with the active version", () => {
    const fresh = rotated.encryptToken("channel-1", "account-1", "new-token");
    expect(fresh.keyVersion).toBe("v2");
    expect(rotated.decryptToken("channel-1", "account-1", fresh)).toBe("new-token");
    expect(() => v1Store.decryptToken("channel-1", "account-1", fresh)).toThrow();
  });

  it("names the missing version when the keyring lacks it", () => {
    const old = v1Store.encryptToken("channel-1", "account-1", "old-token");
    expect(() =>
      rotated.decryptToken("channel-1", "account-1", { ...old, keyVersion: "v9" }),
    ).toThrow("key v9 is missing from CONTROL_PLANE_ENCRYPTION_KEYS");
  });

  it("keeps failing on a wrong AAD with a known version", () => {
    const old = v1Store.encryptToken("channel-1", "account-1", "old-token");
    expect(() => rotated.decryptToken("channel-2", "account-1", old)).toThrow(
      /^Failed to decrypt publishing account token$/,
    );
  });

  it("falls back to the active key for an unknown label, as before the keyring", () => {
    const relabeled = { ...v1Store.encryptToken("channel-1", "account-1", "tok"), keyVersion: "legacy" };
    expect(v1Store.decryptToken("channel-1", "account-1", relabeled)).toBe("tok");
    const keyringOnly = createSecretStore({ ...baseConfig, encryptionKey: v1Key, encryptionKeys: new Map([["v1", v1Key]]) });
    expect(keyringOnly.decryptToken("channel-1", "account-1", relabeled)).toBe("tok");
  });
});
