/** Help text for `bun run cli --help` and for unknown commands. */
export const USAGE = `
Usage:
  bun run generate [options]
  bun run generate:top [options]
  bun run generate:quiz [options]
  bun run generate:metrics-digest
  bun run generate:faceless --topic "assunto"
  bun run generate:achados --demo | --product <produto.json> [--template]
  bun run generate:bible --managed-channel <id> --passage "Livro 1,1-10" [--visual stick]
  bun run cli generate:channel --flow dev|achados|game --managed-channel <id> [--format <f>] [--topic <t>]
  bun run cli generate:channel --flow dev|achados|game --dry-run   # só gera o arquivo local
  bun run cli approval:redo                  # refaz os vídeos marcados com "Refazer" no Telegram
  bun run cli compare:scripts [n]            # mesmos pedidos ao LiteLLM e ao opencode, para escolher às cegas
  bun run generate:trending                  # repositório trending da semana (sem repetir)
  bun run publish:tiktok-studio <pasta> [--dry-run]   # publica os .mp4 pelo TikTok Studio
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
`;
