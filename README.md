# Shorts Generator

Gerador automatizado de YouTube Shorts: baixa vídeos de canais/URLs, transcreve com faster-whisper, escolhe os momentos virais via LLM (gateway LiteLLM), corta clipes verticais com FFmpeg (legendas karaokê, enquadramento no falante) e entrega no Telegram/YouTube. Inclui um painel admin (Hono + React/Vite) para gerenciar canais, fontes e runs, com persistência em PostgreSQL e tokens criptografados por canal.

## O painel

![Edição de um canal no painel: identidade, fontes, temas e as execuções recentes ao lado](docs/screenshots/panel-channel.png)

| Métricas por canal | Criação de canal com prévia |
| --- | --- |
| ![Gráfico de visualizações por dia e os vídeos mais vistos em 24 h e 72 h](docs/screenshots/panel-metrics.png) | ![Assistente de criação de canal, com a escolha entre Cortes e Quiz e a prévia vertical](docs/screenshots/panel-new-channel.png) |

Painel real rodando com PostgreSQL local. O canal e os números são fictícios.

## Requisitos

- Bun >= 1.4 (`packageManager` no `package.json`)
- FFmpeg e yt-dlp no `PATH`
- Serviço faster-whisper acessível via HTTP (`WHISPER_BASE_URL`)
- Gateway LiteLLM compatível com OpenAI (`LITELLM_BASE_URL`)
- PostgreSQL (control plane) e Redis (fila BullMQ)
- Python 3 opcional: `opencv-python` (<5) para enquadramento no falante e `edge-tts` para os modos narrados

## Instalação

```bash
bun install --frozen-lockfile
cp .env.example .env   # preencha os valores localmente; nunca commite o .env
```

## Configuração

Toda a configuração vem de variáveis de ambiente (`src/core/config.ts`). O `.env.example` lista todas; as principais:

- Pipeline: `YOUTUBE_CHANNELS`, `VIDEO_LIMIT`, `MAX_CLIPS_PER_VIDEO`, `CLIP_CONCURRENCY`, `MIN_VIRAL_SCORE`, `MAX_SHORT_DURATION`, `MIN_SHORT_DURATION`, `OUTPUT_DIR`, `WATERMARK_TEXT`
- IA e transcrição: `AI_MODEL`, `AI_TIMEOUT_MS`, `LITELLM_BASE_URL`, `LITELLM_KEY`, `WHISPER_BASE_URL`, `WHISPER_REQUEST_TIMEOUT_MS`
- Entrega: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `MAX_DAILY_UPLOADS`
- Qualidade de entrega: `DELIVERY_PLATFORM` (`shorts` padrão, `reels`, `tiktok`), `LOUDNESS_NORMALIZE=false` para desligar o loudnorm, `FFMPEG_TIMEOUT_MS` (padrão 30 min)
- Enquadramento: `SPEAKER_FOCUS`, `SPEAKER_TRACKING`
- Control plane (obrigatórias para o painel): `PORT`, `DATABASE_URL`, `ADMIN_API_TOKEN`, `ADMIN_ALLOWED_ORIGINS`, `CONTROL_PLANE_ENCRYPTION_KEY` (base64 de 32 bytes), `CONTROL_PLANE_ENCRYPTION_KEY_VERSION`; opcional `CONTROL_PLANE_ENCRYPTION_KEYS` (`v1:<base64>,v2:<base64>`) com as chaves antigas para rotação
- Fluxo do canal: `CHANNEL_FLOW_MODE=cuts` e `VITE_CHANNEL_FLOW_MODE=cuts` bloqueiam runs/criação de `quiz` (modo do cluster); fora do cluster, `quiz` segue disponível
- Segurança de rede: `POST /api/generate` só aceita URLs http(s) que resolvem para endereços públicos; `ALLOW_PRIVATE_URLS=true` desliga a checagem apenas em deploys internos confiáveis

O control plane roda as migrations de `db/migrations/` automaticamente quando `ADMIN_API_TOKEN`, `DATABASE_URL` e `CONTROL_PLANE_ENCRYPTION_KEY` estão definidos. Se `ADMIN_API_TOKEN` ou `CONTROL_PLANE_ENCRYPTION_KEY` estiver definido mas a configuração não fechar (chave que não tem 32 bytes, variável faltando), o servidor não sobe e diz qual variável está errada, sem mostrar o valor. Sem nenhuma das duas, ele sobe sem o painel e registra "Control plane disabled". Um `ADMIN_API_TOKEN` com menos de 32 caracteres gera um aviso.

- API de jobs (`POST /api/generate`, `GET/DELETE /api/jobs*`, `GET /api/shorts`) exige `Authorization: Bearer $ADMIN_API_TOKEN`; sem a variável ela responde 503. `GET /api/shorts/:videoId/:clipId` continua público para links de download.

## Qualidade de entrega (FFmpeg)

Todo short passa por um acabamento antes de ser publicado, inspirado no contrato do [`ffmpeg-skill`](https://github.com/kajisho5/ffmpeg-skill) (ver [`docs/FFMPEG_SKILL_IMPROVEMENTS.md`](docs/FFMPEG_SKILL_IMPROVEMENTS.md)):

- **Loudness EBU R128 em duas passadas** (`src/core/loudness.ts`): a fala é medida, normalizada para −14 LUFS / −1 dBTP e medida de novo; só o áudio é re-encodado (`-c:v copy`), e o teto de true peak é corrigido quando o AAC estoura.
- **Gate de entrega** (`src/core/delivery-check.ts` + `src/core/delivery-spec.ts`): 1080×1920, 30 fps, H.264 High, AAC 48 kHz estéreo, duração dentro da plataforma (`shorts` 180 s, `reels` 90 s, `tiktok` 600 s). Falha bloqueia a publicação; formato de pixel e tags de cor fora do padrão viram aviso.
- **Codificação de entrega** (`src/core/encode-settings.ts`): GOP fixo de 2 s, teto de bitrate, `+faststart`, tags BT.709, conversão BT.601→BT.709 e tone map HDR→SDR quando o build tem `zscale`/`tonemap`.
- **Robustez** (`src/core/ffmpeg-run.ts`): `-nostdin`, timeout configurável e remoção do arquivo parcial; o renderer do quiz também é encerrado por timeout e loga progresso com ETA.

## Uso

```bash
bun run start                       # API Hono em http://localhost:3001 (health: /api/health)
bun run dev                         # API com hot reload
bun run web:dev                     # painel admin (Vite) em http://localhost:5173, proxy /api -> :3001
bun run bootstrap:control-plane     # cria canal inicial de dev, sem gravar token em texto puro

bun run generate --url "<url1>,<url2>"                       # shorts a partir de URLs
bun run generate --channel "@Handle" --limit 1 --clips 1     # shorts a partir de canais
bun run generate:top --clips 3                               # vídeo mais popular ainda não postado
bun run generate:quiz --prompt "Curiosidades sobre o Espaço" # quiz
bun run generate:metrics-digest
bun run generate:achados --demo                              # short de achados (produto fictício, offline)
bun run generate:achados --product produto.json              # short de achados do seu produto + link de afiliado
bun run cli generate:channel --flow dev --dry-run            # canal gerado (dev | achados | game), com aprovação no Telegram: docs/CANAIS_GERADOS.md
bun run publish:tiktok-studio "<pasta>" --dry-run             # publica .mp4 pelo TikTok Studio (sem --dry-run, publica de verdade): docs/TIKTOK_STUDIO.md
bun run queue:process               # drena a fila BullMQ (CronJob no cluster)
bun run smoke-test                  # valida FFmpeg e o provedor de IA
bun run diagnose:cluster
```

Depois do bootstrap, abra o painel, salve as credenciais de publicação do canal e dispare o run por lá. A saída de `bun run cli --help` está em [`docs/terminal.txt`](docs/terminal.txt). Os modos narrados (`generate:comic|movie|series|bio|news|book --demo`, `generate:faceless --topic`, `generate:achados`) e o detalhamento da arquitetura estão em [`CLAUDE.md`](CLAUDE.md). Publicação em lote no TikTok pelo navegador: [`docs/TIKTOK_STUDIO.md`](docs/TIKTOK_STUDIO.md). Setup auxiliar: [`QUICKSTART.md`](QUICKSTART.md), [`WHISPER_SETUP.md`](WHISPER_SETUP.md), [`docs/`](docs/). Renovação de tokens do YouTube: [`AGENTS.md`](AGENTS.md).

### Canal de achados (`generate:achados`)

Um JSON por produto, com fotos/vídeos seus e só fatos reais (o roteiro nunca inventa preço, desconto, avaliação ou urgência):

```json
{
  "name": "Clipe magnético de cabos",
  "category": "Organização",
  "affiliateUrl": "https://exemplo.com/produto-demo",
  "media": ["fotos/frente.jpg", "fotos/na-mesa.jpg", "video/uso.mp4"],
  "features": ["segura até 3 cabos de uma vez", "cola na mesa e sai sem deixar marca"],
  "price": { "text": "R$ 29,90", "seenAt": "loja X", "seenOn": "22/12/2026" },
  "audience": "quem vive caçando o carregador atrás da mesa",
  "hook": "Seu carregador some atrás da mesa todo dia?"
}
```

`price`, `audience` e `hook` são opcionais; as mídias são relativas ao JSON. Saída local (nada é publicado): o MP4 em `OUTPUT_DIR/comics/<id>/` com o selo "Publicidade · link de afiliado" o vídeo todo, e o `<id>.publish.json` com título, descrição (aviso de publicidade e link no topo) e comentário fixado. `--template` dispensa o LLM; voz local sem internet: `TTS_ENGINE=kokoro` (ver `.claude/skills/shorts-video-director`); trilha: `BGM_FILE`.

## Testes, lint e build

```bash
bun run test                   # vitest (run único)
bun run test:coverage          # exige 100% de lines/functions/branches/statements
bun run build                  # typecheck (tsc --noEmit); não há bundle
bun run --cwd web test     # testes do painel
bun run --cwd web build    # tsc -b + vite build
bun run web:build          # atalho para o build do painel
```

Não há linter dedicado; o gate estático é o typecheck TypeScript.

## Evidência visual

![Guardrails juninmd/base-actions@main](docs/evidence/base-actions-guardrails.png)

A imagem acima registra a verificação real dos guardrails de CI. O painel aparece em [O painel](#o-painel).

## Gates de CI (`.github/workflows`)

Os gates usam os workflows reutilizáveis de `juninmd/base-actions@main` (`validate`, `security-scan`, `sast`, `comments-scan` e `release-drafter`). Higiene aplicada em todos os workflows: `permissions:` explícito no topo (menor privilégio), `timeout-minutes` nos jobs com runner, `concurrency` com `cancel-in-progress` nos fluxos de PR e actions de terceiros fixadas por SHA completo de 40 caracteres com a tag comentada. O `comments-scan.yml` roda apenas por eventos de texto (issues, PRs, reviews e comentários) e `workflow_dispatch`, sem cron próprio.

| Workflow | O que checa |
|---|---|
| `validate.yml` | PRs e push em main/master: bloqueia arquivos de segredo versionados, gitleaks, `bun install --frozen-lockfile`, `bun run build` (typecheck), `bun run test` (Bun) e `bun run test:coverage` (Node, 100%) |
| `central-validate.yml` | PRs: validação central via `reusable-validate.yml@main` (inclui FFmpeg para os testes de render) |
| `security.yml` | Gitleaks/TruffleHog via `reusable-security-scan.yml@main` (push em main/master e manual) |
| `sast.yml` | SAST via `reusable-sast.yml@main` (push em main/master e manual; Semgrep ainda não bloqueante) |
| `comments-scan.yml` | Varredura de segredos em issues, PRs, reviews e comentários via `reusable-comments-scan.yml@main`; sem cron, só eventos + dispatch |
| `deploy.yml` | Build e push da imagem Docker no GHCR a cada push em main/master via `reusable-docker-build.yml@main` |
| `update-yt-dlp.yml` | Diário: atualiza a versão do yt-dlp em `tests/yt-download` |
| `release-drafter.yml` | Mantém o rascunho de release e labels em PRs via `reusable-release-drafter.yml@main` |

## Deploy

Imagem Docker (`Dockerfile`, `docker-compose.yml`) e manifestos Kubernetes em `k8s/` (CronJobs de `queue:process` e `generate:quiz`, PVC de saída).
