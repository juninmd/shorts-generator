import { Buffer } from "node:buffer";

const KEY_BYTES = 32;

/**
 * Builds the keyring used to decrypt stored secrets by their `keyVersion`.
 *
 * The active key (`CONTROL_PLANE_ENCRYPTION_KEY`, tagged with
 * `CONTROL_PLANE_ENCRYPTION_KEY_VERSION`) is always present. Older keys stay
 * readable through `CONTROL_PLANE_ENCRYPTION_KEYS`, e.g. `v1:<base64>,v2:<base64>`.
 * Errors name the version, never the key material.
 */
export function buildKeyring(
  activeVersion: string,
  activeKey: Buffer,
  rawPreviousKeys: string | undefined,
): ReadonlyMap<string, Buffer> {
  const keyring = new Map<string, Buffer>([[activeVersion, activeKey]]);
  for (const entry of splitEntries(rawPreviousKeys)) {
    const [version, key] = parseEntry(entry);
    const existing = keyring.get(version);
    if (existing && !existing.equals(key)) {
      throw new Error(
        `CONTROL_PLANE_ENCRYPTION_KEYS has a different key for active version ${version}`,
      );
    }
    keyring.set(version, key);
  }
  return keyring;
}

export function decodeEncryptionKey(raw: string, label: string): Buffer {
  const decoded = Buffer.from(raw, "base64");
  if (decoded.byteLength !== KEY_BYTES) {
    throw new Error(`${label} must be a base64-encoded 32-byte key`);
  }
  return decoded;
}

function splitEntries(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function parseEntry(entry: string): [string, Buffer] {
  const separator = entry.indexOf(":");
  const version = separator > 0 ? entry.slice(0, separator).trim() : "";
  const rawKey = separator > 0 ? entry.slice(separator + 1).trim() : "";
  if (!version || !rawKey) {
    throw new Error("CONTROL_PLANE_ENCRYPTION_KEYS entries must look like <version>:<base64 key>");
  }
  return [version, decodeEncryptionKey(rawKey, `CONTROL_PLANE_ENCRYPTION_KEYS ${version}`)];
}
