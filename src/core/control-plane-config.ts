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
