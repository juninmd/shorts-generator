import { Buffer } from "node:buffer";
import { buildKeyring, decodeEncryptionKey } from "./encryption-keyring.js";

export interface ControlPlaneConfig {
  readonly adminToken: string;
  readonly allowedOrigins: readonly string[];
  readonly databaseUrl: string;
  readonly encryptionKey: Buffer;
  readonly encryptionKeyVersion: string;
  /** Every key that can decrypt a stored secret, by version (active one included). */
  readonly encryptionKeys?: ReadonlyMap<string, Buffer>;
}

export function loadControlPlaneConfig(
  env: NodeJS.ProcessEnv = process.env,
): ControlPlaneConfig {
  const adminToken = readRequired(env, "ADMIN_API_TOKEN");
  const databaseUrl = readRequired(env, "DATABASE_URL");
  const encryptionKey = decodeEncryptionKey(
    readRequired(env, "CONTROL_PLANE_ENCRYPTION_KEY"),
    "CONTROL_PLANE_ENCRYPTION_KEY",
  );
  const encryptionKeyVersion = env.CONTROL_PLANE_ENCRYPTION_KEY_VERSION?.trim() || "v1";
  const encryptionKeys = buildKeyring(
    encryptionKeyVersion,
    encryptionKey,
    env.CONTROL_PLANE_ENCRYPTION_KEYS,
  );

  return {
    adminToken,
    databaseUrl,
    encryptionKey,
    encryptionKeyVersion,
    encryptionKeys,
    allowedOrigins: parseOrigins(env.ADMIN_ALLOWED_ORIGINS),
  };
}

/** Variables that only the control plane uses: any of them set means the operator meant to turn it on. */
const CONTROL_PLANE_ONLY_VARS = ["ADMIN_API_TOKEN", "CONTROL_PLANE_ENCRYPTION_KEY"] as const;
const ALL_VARS = ["ADMIN_API_TOKEN", "DATABASE_URL", "CONTROL_PLANE_ENCRYPTION_KEY"] as const;
const SHORT_TOKEN = 32;

export interface ControlPlaneStatus {
  readonly state: "enabled" | "disabled" | "misconfigured";
  /** Why it is misconfigured. Names variables only, never their values. */
  readonly problem?: string;
  /** Variables missing for a full control plane (names only). */
  readonly missing: readonly string[];
  /** Non-fatal hints, e.g. a short admin token. */
  readonly warnings: readonly string[];
}

/**
 * Tells "not configured" (none of the control-plane-only variables set) from "misconfigured" (some set, but the
 * config does not load). Misconfigured used to be silently treated as off: the server came up without
 * /api/admin, the dashboard or the OAuth callback, and the real error was thrown away.
 */
export function controlPlaneStatus(env: NodeJS.ProcessEnv = process.env): ControlPlaneStatus {
  const missing = ALL_VARS.filter((key) => !env[key]?.trim());
  const intended = CONTROL_PLANE_ONLY_VARS.some((key) => env[key]?.trim());
  try {
    const config = loadControlPlaneConfig(env);
    const warnings = config.adminToken.length < SHORT_TOKEN
      ? [`ADMIN_API_TOKEN has ${config.adminToken.length} characters; use at least ${SHORT_TOKEN} random characters`]
      : [];
    return { state: "enabled", missing: [], warnings };
  } catch (error) {
    if (!intended) return { state: "disabled", missing, warnings: [] };
    return { state: "misconfigured", problem: (error as Error).message, missing, warnings: [] };
  }
}

export function tryLoadControlPlaneConfig(
  env: NodeJS.ProcessEnv = process.env,
): ControlPlaneConfig | null {
  try {
    return loadControlPlaneConfig(env);
  } catch {
    return null;
  }
}

function readRequired(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function parseOrigins(raw: string | undefined): readonly string[] {
  return (raw ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}
