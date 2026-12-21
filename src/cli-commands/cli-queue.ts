/** queue:process and queue:retry: drain the BullMQ queues from the CLI. */
export async function runQueueProcessCommand(): Promise<void> {
  const { processQueueUntilEmpty } = await import("../core/queue.js");
  const { processSocialQueue } = await import("../core/social-queue.js");
  const { loadConfig } = await import("../core/config.js");
  await processQueueUntilEmpty();
  await processSocialQueue(loadConfig());
}

export async function runQueueRetryCommand(): Promise<void> {
  const { retryFailedWithExistingFiles } = await import("../core/queue.js");
  await retryFailedWithExistingFiles();
}
