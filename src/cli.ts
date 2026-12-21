#!/usr/bin/env node
import { config as dotenvConfig } from "dotenv";
// Sem override (#330): variáveis já definidas no ambiente (CronJob/K8s/Docker)
// vencem o .env — o orquestrador injeta segredo/config e não pode ser ignorado.
dotenvConfig();

import { logger } from "./core/logger.js";
import { startServer } from "./server/index.js";
import { runInteractive } from "./cli-interactive.js";
import { runGenerateCommand } from "./cli-commands/cli-generate.js";
import { runQuizCommand } from "./cli-commands/cli-quiz.js";
import { runMetricsDigestCommand } from "./cli-commands/cli-metrics-digest.js";

// Remove só o PRIMEIRO '--' separador que pnpm/npm passa adiante (#330):
// um segundo '--' pode ser valor legítimo (ex.: --query "--").
const rawArgs = process.argv.slice(2);
const sepIndex = rawArgs.indexOf("--");
const args = sepIndex === -1 ? rawArgs : [...rawArgs.slice(0, sepIndex), ...rawArgs.slice(sepIndex + 1)];
const command = args[0];
const HELP_FLAGS = new Set(["--help", "-h"]);

/** PORT válido ou erro claro (#330): NaN/faixa inválida não vira servidor. */
export function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw === "") return 3000;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT "${raw}": expected an integer between 1 and 65535`);
  }
  return port;
}

async function main() {
  switch (command) {
    case "generate":
    case "generate:top": {
      await runGenerateCommand(command, args);
      break;
    }

    case "generate:quiz": {
      await runQuizCommand(args);
      break;
    }

    case "generate:metrics-digest": {
      await runMetricsDigestCommand();
      break;
    }

    case "generate:comic":
    case "generate:movie":
    case "generate:series":
    case "generate:bio":
    case "generate:news":
    case "generate:book": {
      const { runComicCommand } = await import("./cli-commands/cli-comic.js");
      const kind = command.split(":")[1] as import("./cli-commands/cli-comic.js").StoryKind;
      await runComicCommand(kind, args);
      break;
    }

    case "generate:animated": {
      const { runAnimatedCommand } = await import("./cli-commands/cli-animated.js");
      await runAnimatedCommand(args);
      break;
    }

    case "generate:trending": {
      const { runTrendingCommand } = await import("./cli-commands/cli-trending.js");
      await runTrendingCommand();
      break;
    }

    case "generate:faceless": {
      const { runFacelessCommand } = await import("./cli-commands/cli-faceless.js");
      await runFacelessCommand(args);
      break;
    }

    case "generate:bible": {
      const { runBibleCommand } = await import("./cli-commands/cli-bible.js");
      await runBibleCommand(args);
      break;
    }

    case "queue:process": {
      const { processQueueUntilEmpty } = await import("./core/queue.js");
      const { processSocialQueue } = await import("./core/social-queue.js");
      const { loadConfig } = await import("./core/config.js");
      await processQueueUntilEmpty();
      await processSocialQueue(loadConfig());
      break;
    }

    case "queue:retry": {
      const { retryFailedWithExistingFiles } = await import("./core/queue.js");
      await retryFailedWithExistingFiles();
      break;
    }

    case "server": {
      startServer(String(parsePort(process.env.PORT)));
      break;
    }

    case "interactive": {
      await runInteractive();
      break;
    }

    default: {
      console.log(`
Usage:
  bun run generate [options]
  bun run generate:top [options]
  bun run generate:quiz [options]
  bun run generate:metrics-digest
  bun run generate:faceless --topic "assunto"
  bun run generate:bible --managed-channel <id> --passage "Livro 1,1-10" [--visual stick]
  bun run generate:trending                  # repositório trending da semana (sem repetir)
  bun run queue:process
  bun run queue:retry
  bun run server
  bun run interactive

Options (generate):
  --url            Comma-separated list of YouTube URLs to process
  --channel        Comma-separated list of YouTube channel handles to scan
  --limit          Number of recent videos to check per channel (default: 3)
  --clips          Force exactly N cuts per video (overrides LLM judgment)
  --target-shorts  Stop pipeline after processing this many total shorts
  --query          Filter videos by title (case-insensitive substring match)
  --full           For generate:top, number of full videos to post (ex: 5)

Options (generate:quiz):
  --prompt         The topic or specific question for the quiz (ex: "História do Brasil")

Examples:
  bun run generate --url "https://youtube.com/watch?v=abc,https://youtube.com/watch?v=def"
  bun run generate --channel "@Handle1,@Handle2" --limit 1 --clips 1
  bun run generate:top --clips 3
  bun run generate:quiz --prompt "Curiosidades sobre o Espaço"

Environment Variables:
  See .env.example for all configuration options.
`);
      // Comando inválido é erro (#330): CronJob/CI não podem ler ajuda como sucesso.
      // Ajuda pedida explicitamente (--help/-h) é sucesso; qualquer outro comando é erro.
      if (command !== undefined && !HELP_FLAGS.has(command)) process.exitCode = 1;
      break;
    }
  }
}

// "server" and "interactive" are long-running: they must keep the Redis connection
// open for their own lifetime. Every other command is one-shot and may have enqueued
// a BullMQ upload (queue-client.ts), which opens a persistent ioredis connection that
// Node never exits on its own while alive — leaving it open hangs the CronJob pod
// until activeDeadlineSeconds kills it. closeQueueConnections() is a no-op when no
// connection was ever opened, so it's safe to call unconditionally here.
const LONG_RUNNING_COMMANDS = new Set(["server", "interactive"]);

main()
  .catch((err) => {
    logger.fatal({ error: err }, "Unhandled error");
    process.exitCode = 1;
  })
  .finally(async () => {
    if (LONG_RUNNING_COMMANDS.has(command)) return;
    try {
      const { closeQueueConnections } = await import("./core/queue-client.js");
      await closeQueueConnections();
    } catch (err) {
      // Fechar a fila é limpeza: falha aqui não pode virar unhandled rejection
      // nem mascarar o exit code já definido (#330).
      logger.warn({ error: err }, "Failed to close queue connections");
    }
  });

