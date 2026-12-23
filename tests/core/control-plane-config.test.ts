import { describe, it, expect } from "vitest";
import { controlPlaneStatus, loadControlPlaneConfig, tryLoadControlPlaneConfig } from "../../src/core/control-plane-config.js";

const validKey = Buffer.alloc(32).toString("base64");

describe("loadControlPlaneConfig", () => {
  it("loads config from env vars", () => {
    const env = {
      ADMIN_API_TOKEN: "tok",
      DATABASE_URL: "postgres://x",
      CONTROL_PLANE_ENCRYPTION_KEY: validKey,
      ADMIN_ALLOWED_ORIGINS: "http://localhost:5173,http://localhost:3000",
    };
    const config = loadControlPlaneConfig(env);
    expect(config.adminToken).toBe("tok");
    expect(config.allowedOrigins).toEqual(["http://localhost:5173", "http://localhost:3000"]);
    expect(config.encryptionKey).toHaveLength(32);
    expect(config.encryptionKeyVersion).toBe("v1");
  });

  it("uses custom key version when set", () => {
    const env = {
      ADMIN_API_TOKEN: "tok",
      DATABASE_URL: "postgres://x",
      CONTROL_PLANE_ENCRYPTION_KEY: validKey,
      CONTROL_PLANE_ENCRYPTION_KEY_VERSION: "v2",
    };
    expect(loadControlPlaneConfig(env).encryptionKeyVersion).toBe("v2");
  });

  it("throws when encryption key is wrong size", () => {
    const shortKey = Buffer.alloc(16).toString("base64"); // 16 bytes, not 32
    const env = {
      ADMIN_API_TOKEN: "tok",
      DATABASE_URL: "postgres://x",
      CONTROL_PLANE_ENCRYPTION_KEY: shortKey,
    };
    expect(() => loadControlPlaneConfig(env)).toThrow("32-byte");
  });

  it("throws when required env var is missing", () => {
    expect(() => loadControlPlaneConfig({})).toThrow("Missing required");
  });
});

describe("tryLoadControlPlaneConfig", () => {
  it("returns null when config is invalid", () => {
    expect(tryLoadControlPlaneConfig({})).toBeNull();
  });

  it("returns config when env is valid", () => {
    const env = {
      ADMIN_API_TOKEN: "tok",
      DATABASE_URL: "postgres://x",
      CONTROL_PLANE_ENCRYPTION_KEY: validKey,
    };
    expect(tryLoadControlPlaneConfig(env)).not.toBeNull();
  });
});

describe("controlPlaneStatus", () => {
  const longToken = "t".repeat(40);

  it("is disabled when no control-plane variable is set, even with DATABASE_URL", () => {
    expect(controlPlaneStatus({}).state).toBe("disabled");
    const status = controlPlaneStatus({ DATABASE_URL: "postgres://x" });
    expect(status.state).toBe("disabled");
    expect(status.missing).toEqual(["ADMIN_API_TOKEN", "CONTROL_PLANE_ENCRYPTION_KEY"]);
  });

  it("is misconfigured, naming the variable but not the value, when the key is the wrong size", () => {
    const status = controlPlaneStatus({
      ADMIN_API_TOKEN: longToken,
      DATABASE_URL: "postgres://x",
      CONTROL_PLANE_ENCRYPTION_KEY: "curta",
    });
    expect(status.state).toBe("misconfigured");
    expect(status.problem).toContain("CONTROL_PLANE_ENCRYPTION_KEY");
    expect(status.problem).not.toContain("curta");
  });

  it("is misconfigured when a token is set but DATABASE_URL is missing", () => {
    const status = controlPlaneStatus({ ADMIN_API_TOKEN: longToken, CONTROL_PLANE_ENCRYPTION_KEY: validKey });
    expect(status.state).toBe("misconfigured");
    expect(status.problem).toContain("DATABASE_URL");
  });

  it("is enabled, warning about a short admin token without blocking", () => {
    const env = { ADMIN_API_TOKEN: "abc", DATABASE_URL: "postgres://x", CONTROL_PLANE_ENCRYPTION_KEY: validKey };
    const status = controlPlaneStatus(env);
    expect(status.state).toBe("enabled");
    expect(status.warnings[0]).toContain("ADMIN_API_TOKEN has 3 characters");
    expect(status.warnings[0]).not.toContain("abc");
    expect(controlPlaneStatus({ ...env, ADMIN_API_TOKEN: longToken }).warnings).toEqual([]);
  });
});
