import { execFile, type ExecFileOptions } from "node:child_process";
import { promisify } from "node:util";
import { ffmpegTimeoutMs } from "./ffmpeg-timeout.js";
import { currentSignal } from "./run-context.js";

const execFileAsync = promisify(execFile);

/**
 * The one place external binaries are spawned. Argv is always an array (no
 * shell), a hung process is SIGKILLed at the ffmpeg ceiling unless the caller
 * sets its own `timeout` (0 = none), and the current job's cancel signal stops
 * it, so `DELETE /api/jobs/:id` reaches every child, not only ffmpeg.
 */
export function runBinary(
  bin: string,
  args: readonly string[],
  options: ExecFileOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(bin, [...args], {
    timeout: ffmpegTimeoutMs(),
    killSignal: "SIGKILL",
    ...options,
    signal: options.signal ?? currentSignal(),
  }) as Promise<{ stdout: string; stderr: string }>;
}
