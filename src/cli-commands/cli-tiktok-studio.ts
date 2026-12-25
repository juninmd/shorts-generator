import { uploadFolder } from "../core/tiktok-studio/studio-upload.js";

export const TIKTOK_STUDIO_USAGE = "Usage: bun run cli publish:tiktok-studio <pasta> [--dry-run]";

/**
 * `publish:tiktok-studio <folder>` — publishes the folder's `.mp4` through the TikTok Studio page in
 * a visible Chrome with a saved session, never resending what is already up. Publishes for real, so
 * it only runs when called by hand; `--dry-run` lists what would go. See docs/TIKTOK_STUDIO.md.
 */
export async function runTikTokStudioCommand(args: string[]): Promise<void> {
  const rest = args.slice(1);
  const flags = rest.filter((arg) => arg.startsWith("--"));
  const folders = rest.filter((arg) => !arg.startsWith("--"));
  const folder = folders[0] ?? process.env.TIKTOK_VIDEO_FOLDER;
  // A mistyped "--dryrun" must not turn into a real publish.
  const unknown = flags.filter((flag) => flag !== "--dry-run");
  if (!folder || folders.length > 1 || unknown.length > 0) {
    if (unknown.length > 0) console.error(`Opção desconhecida: ${unknown.join(", ")}`);
    console.error(TIKTOK_STUDIO_USAGE);
    process.exitCode = 1;
    return;
  }
  if (!await uploadFolder(folder, { dryRun: flags.length > 0 })) process.exitCode = 1;
}
