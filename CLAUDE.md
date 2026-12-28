# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
bun run dev                    # Start web server with hot reload
bun run cli generate           # Generate shorts from configured channels/URLs
bun run cli generate:top       # Send top unposted video (full) to Telegram/YouTube
bun run cli generate:comic --demo         # Narrate the built-in comic smoke-test book (Flashpoint)
bun run cli generate:movie --demo         # Narrate the built-in movie-recap smoke-test book (Shrek)
bun run cli generate:series --demo        # Narrate the built-in series-recap smoke-test book (The Flash 1x01)
bun run cli generate:bio --demo           # Narrate the built-in biography smoke-test book (Ada Lovelace)
bun run cli generate:news --demo          # Narrate the built-in news-digest smoke-test book (example headlines)
bun run cli generate:book --demo          # Narrate the built-in book-recap smoke-test book (Dom Casmurro)
bun run cli generate:<kind> --book <path.json>  # Any kind: narrate a custom ComicBook definition
bun run cli generate:faceless --topic "assunto"  # Faceless short: LLM script + Pexels stock footage + edge-tts narration
bun run cli generate:achados --demo         # Shopping-find short for an affiliate link (fictional demo product, offline)
bun run cli generate:achados --product <produto.json> [--template]  # Your product: LLM script held to your facts
bun run cli publish:tiktok-studio <pasta> --dry-run  # Batch upload of local .mp4 through the TikTok Studio page (drop --dry-run to publish)
bun run cli generate:trending              # Weekly short from the GitHub repo trending this week (never repeats; see docs/TRENDING_SHORTS.md)

bun run cli generate:channel --flow dev|achados|game (--managed-channel <id> | --dry-run)  # Generated channels, approved in Telegram
bun run cli approval:redo                  # Another take of the videos marked "Refazer"
bun run cli compare:scripts 10             # Same requests to LiteLLM and opencode, to judge blind

# Testing
bun run test                   # Run all tests once
bun run test:watch             # Watch mode
bun run test:coverage          # Generate coverage report

# Type checking
bun run build                  # TypeScript type-check (no emit)

# Web UI
bun run web:dev                # Start React frontend (Vite, separate from API)
```

To run a single test file: `bun run test tests/core/pipeline.test.ts`

## Architecture

This project is an automated YouTube Shorts generator with several entry points sharing a common pipeline:

1. **CLI** (`src/cli.ts`) — `generate` and `generate:top` commands
2. **Web Server** (`src/server/`) — Hono REST API on port 3001, async jobs via `POST /api/generate` + polling `GET /api/jobs/:id`
3. **Queue / Kubernetes** (`src/core/queue*.ts`, `k8s/`) — BullMQ queue (`queue:process`), quiz generation (`generate:quiz`), CronJobs and manifests under `k8s/`
4. **GitHub Actions** (`.github/workflows/`) — `validate.yml` (secrets scan, typecheck, tests with 100% coverage gate), `deploy.yml` (Docker image), `security.yml` (gitleaks), `update-yt-dlp.yml` (daily yt-dlp lock bump), `sast.yml`, `comments-scan.yml`, `central-validate.yml`, `release-drafter.yml`

### Pipeline Flow

All processing routes through `src/core/pipeline.ts`:

```
YouTube Channel/URL
  → youtube.ts       — fetch metadata, download via yt-dlp
  → transcriber.ts   — audio transcription via the faster-whisper HTTP service (`WHISPER_BASE_URL`)
  → analyzer.ts      — LiteLLM (OpenAI-compatible) identifies viral moments, returns ShortClip[]
  → clip-boundary.ts — aligns cut points to sentence/word boundaries
  → video-processor.ts — FFmpeg cuts vertical clips, adds watermark
  → subtitle.ts      — generates ASS captions synced to clip timing
  → youtube.service.ts — uploads clips to YouTube
  → telegram.ts      — sends clips + metadata to Telegram
  → state.ts         — persists posted video IDs to avoid duplicates
```

### Two Pipeline Modes

- **`runPipeline()`** — standard: fetches multiple videos per channel, generates multiple shorts per video, posts all clips
- **`runTopVideoPipeline()`** — picks one random channel, selects its top unposted non-Music video, sends the **full video** (not clips) to Telegram/YouTube, tracks in `posted_top_videos.json`

### Narrated-Story Pipeline (`src/core/comic/`)

Separate, standalone flow — narrates a "book" (chapter images + narration script) into a vertical short. Shared by six CLI entry points — comics, movie recaps, series-episode recaps, biographies, news digests, book recaps — since the engine only cares about chapters of image+narration, not the content's genre. Not wired into `runPipeline`/YouTube upload; local output only.

```
ComicBook { id, title, chapters: [{ id, title, imagePath, narrationText }] }
  → comic-tts.ts     — edge-tts (Python subprocess, scripts/comic_tts.py) synthesizes narration + word timestamps
  → comic-video.ts   — FFmpeg: image+audio per chapter (Ken Burns), concat, burn ASS subtitles
  → comic-pipeline.ts — orchestrates chapters, offsets word timestamps onto one timeline, reuses subtitle.ts's generateASSSubtitles via a synthetic ShortClip
```

`bun run cli generate:<kind> --demo` (kind: `comic`/`movie`/`series`/`bio`/`news`/`book`) runs the matching built-in smoke-test book from `demo-books.ts` (Flashpoint / Shrek / The Flash 1x01 / Ada Lovelace / example headlines / Dom Casmurro) — plain color chapter cards with an original synopsis, no copyrighted stills/panels/dialogue, since those must be supplied by the user for their own licensed use. `--book <path.json>` narrates a custom `ComicBook`. Requires `pip install edge-tts`; voice via `COMIC_TTS_VOICE` (default `pt-BR-AntonioNeural`), optional watermark via `COMIC_WATERMARK_TEXT` (unset by default).

### Faceless Mode (`src/core/faceless/`)

`bun run cli generate:faceless --topic "..." [--lang pt-BR]` — topic in, finished short out, no source video. It reuses the narrated-story engine: `faceless-script.ts` (LLM → scenes of narration + English stock-footage keywords) → `stock-footage.ts` (Pexels portrait clips via `PEXELS_API_KEY`; plain color cards when there is no key/match) → `faceless-pipeline.ts` builds a `ComicBook` whose chapters carry `videoPath` and hands it to `runComicPipeline`. Narration is edge-tts; captions are karaoke; `BGM_FILE`/`BGM_DIR` adds ducked background music.

### Achados Mode (`src/core/achados/`)

`generate:achados --product <produto.json>` turns one product (name, category, affiliate URL, photos/clips, the owner's real features; optional price as seen, audience, hook) into a 20-35 s short: hook (≤ 9 words, no greeting) → 2-3 benefits each citing a feature index → proof over the media → CTA ("link na descrição / comentário fixado"). `achados-llm.ts` asks LiteLLM under strict honesty rules and `achados-script.ts` validates with zod: wrong scene order, an uncited feature, or any number, price or sales claim (`achados-honesty.ts`: desconto, promoção, estrelas, mais vendido, só hoje…) not present in the owner's text rejects the reply; on failure (or `--demo`/`--template`) `achados-template.ts` builds the script from the owner's sentences only. `achados-media.ts` frames photos on a blurred cover of themselves (no crop) and cycles media so every scene cuts; the comic engine narrates (edge-tts or `TTS_ENGINE=kokoro`), with brand karaoke captions, ducked `BGM_FILE`, an always-on "PUBLICIDADE · LINK DE AFILIADO" badge and per-scene headings (`achados-overlays.ts`, inside the 10%/20% safe zones). `achados-description.ts` writes `<id>.publish.json` (title, description opening with the paid-link disclosure and the link, plus the Amazon Associates sentence for Amazon hosts via `affiliate-links.ts`, pinned comment). Local output only, never uploaded.

### Generated Channels and Approval (`src/core/generated/`, `src/core/approval/`)

`generate:channel` runs one flow for a channel of type `generated`: `dev-channel/` (Antonio Code: practice/repo/tool in rotation), `radar/` (Achadinhos: products from the radar-ofertas `/api/top`, never Amazon, price shown with its date, honest template when the AI fails) and `game-story/` (Game Talk Arena: reviewed scripts in `content/games/*.json`, one episode at a time, then a 16:9 compilation). They share `scene-short.ts` (narrated scenes over pictures/clips through the comic engine), `scene-frame.ts` (cropped pictures fill the whole screen and pan, on 9:16 and 16:9; photos, charts and cards stay whole), `scene-shade.ts` (dark bands behind heading and captions), `scene-script.ts` (word count, invented numbers, links, repeated titles), `safe-media.ts` (SSRF-checked image downloads) and `content-history.ts` (nothing is repeated). Every video goes through `approval/`: state in `video_approvals`, buttons Publicar/Descartar/Refazer handled by the server's bot (one conditional UPDATE decides, so a double tap never publishes twice), files kept in `OUTPUT_DIR/approvals`, interrupted uploads asked about instead of resent, idle-channel alert. A channel's `approvalMode` (`default`/`manual`/`auto`) also applies to cuts and quiz. `SCRIPT_ENGINE=opencode` writes scripts through opencode over ACP (`opencode/`: skill tool only, no shell, files or secrets) and falls back to LiteLLM. Runbook: `docs/CANAIS_GERADOS.md`.

### Captions, Speaker Tracking, Ducking

- **Karaoke captions** (`subtitle-karaoke.ts`): one ASS event per phrase with `\kf` sweeps (white → yellow as each word is spoken). `SUBTITLE_STYLE=highlight` restores the legacy one-word-at-a-time highlight.
- **Speaker tracking** (`scripts/track_speaker.py`, `speaker_faces.py`, `speaker_seats.py`, `face-framing.ts`, `focus-keyframes.ts`): faces come from YuNet (`assets/models/face_detection_yunet_2023mar.onnx`, finds small/side-on faces in wide podcast shots; Haar cascade fallback when the model or `cv2.FaceDetectorYN` is missing) on a 1280px-wide frame, with tiny false positives (logos) dropped. Samples are split into camera shots (colour-histogram jump between samples, or an ffmpeg scene cut passed in by `face-framing.ts`) and faces are clustered into seats per shot (`speaker_shots.py`), seats seen <30% of their shot (screen faces) are dropped, and smoothed mouth-motion (from the YuNet mouth landmarks) picks the active speaker every 0.5s; a challenger must lead 1.5s before the crop moves (the switch is back-dated). Each sample carries the speaker's real face position, the frame is padded half a crop width per side (`edgePadFilter`) so a guest at the far edge still lands centered, no slow zoom is applied (the old breathing punch-in is opt-in via `PUNCH_IN=true` and wins over zoom cuts; `ZOOM_CUTS` hard-cuts the crop between 1.0x and 1.12x at sentence starts), and keyframes (median, dead zone, quick hold-then-pan on abrupt speaker steps, up to 48) become a time-varying ffmpeg `crop` x expression. A shot with nobody to follow (no face, or only a stray detection) is reported as `null` and rendered wide (`wide-spans.ts`, `wide-layout.ts`): the whole 16:9 frame fitted to the width over a blurred, scaled-up copy of itself, switching at the camera cuts. When the tracker finds nobody in the whole clip, the whole clip is shown wide; when tracking is unavailable it falls back to the static `detect_face.py` focus, then to a centered crop. One-sample histogram spikes (flashes) are not cuts and shots under 2 samples join their neighbour. `WIDE_FALLBACK=false` restores the crop everywhere. `SPEAKER_TRACKING=false` disables panning, `SPEAKER_FOCUS=false` disables all face logic. Needs `opencv-python` (<5: OpenCV 5 dropped the Haar cascade API).
- **Ducking** (`audio-ducking.ts`): `BGM_FILE` or a random file in `BGM_DIR` is looped under the speech and sidechain-compressed by it (`BGM_VOLUME`, default 0.18). Used by `short-renderer.ts` (clips) and the narrated-story pipeline (comic/faceless). No music configured = speech only.

### Clip Editing & Analysis (Opus-style)

- **Analysis** (`analyzer-guidance.ts`, `audio-signals.ts`): the LLM also returns `scoreBreakdown` (hook/flow/engagement/trend), `keywords` and `broll` cues. `VIDEO_GENRE` / `--genre` (podcast, qa, vlog, listicle, webinar, sermon, gaming, sports, news, comedy) steers selection; `CLIP_PROMPT` / `--prompt` ("momentos engraçados sobre dinheiro") restricts it to a natural-language request. Per-second audio loudness (ffmpeg `astats`) names the most energetic spans in the prompt and breaks score ties (+0.5 max); the YouTube "Most replayed" heatmap (yt-dlp `heatmap`, `replay-heatmap.ts`) names the most re-watched stretches and adds up to +0.5 more.
- **Captions** (`caption-emphasis.ts`, `subtitle-overlays.ts`, `subtitle-header.ts`): bundled heavy sans `Poppins ExtraBold` (`assets/fonts`, OFL; override with `CAPTION_FONT`), size 6.8% of the height with a proportional outline — `fonts.conf` includes the system config so fallbacks stay sans; keywords/numbers/power words get their own colour, size and pop; `CAPTION_EMOJI=true` appends an emoji (libass draws it monochrome); hook card (first 2.8s: the analysis' `hookLine`, a ≤7-word question or stake drawn from what is said, when it shares a word stem with the clip, else the title; 7% of the height on a solid box, top edge at 13%; `hook-line.ts`), presenter lower third and closing CTA (`CTA_TEXT`).
- **Zoom cuts** (`zoom-cuts.ts`): a pattern interrupt — at sentence starts on the edited timeline (after silence cuts) the framing hard-cuts between 1.0x and 1.12x, centred on the speaker crop, at most one change every 2.5s and none in the first 2.5s or the last second. A sentence that would hold the framing longer than 6s is split at its last comma or pause in reach. `ZOOM_CUTS=false` keeps a fixed framing; `PUNCH_IN=true` replaces them with the breathing zoom.
- **Brand templates** (`brand-template.ts`): `brand-templates/default.json` then `<channel id or name slug>.json` (font, `#RRGGBB` colours, `fontScale`, `captionPosition`, `hook`, `cta`, `lowerThird`, `emoji`, `pop`); env switches `CAPTION_EMOJI`, `HOOK_OVERLAY`, `LOWER_THIRD`, `CTA_TEXT` win. **Brand vocabulary** (`brand-vocabulary.ts`): `BRAND_VOCABULARY` / `BRAND_VOCABULARY_FILE` fix near-miss transcriptions before analysis.
- **Zoom cuts** (`zoom-cuts.ts`): a pattern interrupt — at sentence starts on the edited timeline (after silence cuts) the framing hard-cuts between 1.0x and 1.12x, centred on the speaker crop, at most one change every 2.5s and none in the first 2.5s or the last second. `ZOOM_CUTS=false` keeps a fixed framing; `PUNCH_IN=true` replaces them with the breathing zoom.
- **Brand templates** (`brand-template.ts`): `brand-templates/default.json` then `<channel id or name slug>.json` (font, `#RRGGBB` colours, `fontScale`, `captionPosition`, `hook`, `cta`, `lowerThird`, `emoji`, `pop`, `progressBar`, `loopHook`); env switches `CAPTION_EMOJI`, `HOOK_OVERLAY`, `LOWER_THIRD`, `CTA_TEXT`, `PROGRESS_BAR`, `LOOP_HOOK` win. **Brand vocabulary** (`brand-vocabulary.ts`): `BRAND_VOCABULARY` / `BRAND_VOCABULARY_FILE` fix near-miss transcriptions before analysis.
- **Endings on a full stop** (`sentence-end.ts`): `processClips` moves the end to the nearest sentence end (`.`/`!`/`?`, not abbreviations or `...`) within the allowed length, and `processClip` cuts back to the last full stop (≥ half the clip, 8s min) when a clip still ends mid-sentence, leaving a 0.35s breath.
- **Edits at render time** (`silence-cuts.ts`, `cut-graph.ts`, `broll.ts`, `letterbox.ts`, `scene-changes.ts`, `short-framing.ts`, `short-renderer.ts`): pauses >0.45s and filler words are cut (`SILENCE_CUT=false` disables) by concatenating `trim`/`atrim` pieces, and captions, tracking keyframes and B-roll cues are remapped to the edited timeline; baked-in black bars are cropped (`AUTO_CROP=false`); camera cuts make the speaker-tracking crop jump instead of pan; B-roll (`BROLL_DIR` library named after what it shows, else Pexels) is overlaid under the captions (`BROLL`, `BROLL_SECONDS`, `BROLL_MAX`); speech gets `afftdn` noise reduction (`SPEECH_DENOISE=false`).
- **Delivery quality** (`delivery-spec.ts`, `encode-settings.ts`, `ffmpeg-run.ts`, `loudness.ts`, `delivery-check.ts`, `short-delivery.ts`, `hdr-tonemap.ts`): every render is encoded for a destination (`DELIVERY_PLATFORM`, default `shorts`: 1080x1920/30 fps, 2 s GOP, bitrate cap, `+faststart`, BT.709 tags, AAC 48 kHz stereo), HDR sources are tone-mapped when the build has `zscale`/`tonemap` (without them the source colour tags are kept, never relabelled; a BT.601 source is converted with its own matrix), the audio is normalised in two EBU R128 passes to −14 LUFS/−1 dBTP with the picture stream-copied, and the written file is re-probed against the destination spec. `LOUDNESS_NORMALIZE=false` skips the level pass; `FFMPEG_TIMEOUT_MS` (default 30 min) kills a hung job and removes its partial output, and every ffprobe call carries the same ceiling. Adopted from [`ffmpeg-skill`](https://github.com/kajisho5/ffmpeg-skill) — rationale and file map in `docs/FFMPEG_SKILL_IMPROVEMENTS.md`.
- **Publishing** (`social-copy.ts`, `publishers/`, `social-queue.ts`, `publish-schedule.ts`, `server/social-media-routes.ts`): `TITLE_STYLE` (catchy/curious/serious/question) steers the title prompt; platform-sized copy for Bluesky, Instagram Reels, Threads, TikTok and Pinterest; one BullMQ job per platform in the `social-posts` queue, delayed to the next `PEAK_HOURS` slot (`PUBLISH_TZ`; `SOCIAL_SCHEDULE=false` = next run) and drained by `queue:process`. Instagram/Threads/TikTok pull the video from `SERVER_PUBLIC_URL/public/social/<unguessable>.mp4`. Credentials per platform: `BLUESKY_HANDLE`+`BLUESKY_APP_PASSWORD`, `INSTAGRAM_USER_ID`+`INSTAGRAM_ACCESS_TOKEN`, `THREADS_USER_ID`+`THREADS_ACCESS_TOKEN`, `TIKTOK_ACCESS_TOKEN` (`TIKTOK_PRIVACY`, default `SELF_ONLY`), `PINTEREST_ACCESS_TOKEN`+`PINTEREST_BOARD_ID`; `PUBLISH_PLATFORMS` limits the set. The platform HTTP flows are unit-tested against mocks only — verify against each live API before relying on them.
- **TikTok Studio by browser** (`src/core/tiktok-studio/`, `publish:tiktok-studio <folder> [--dry-run]`): imported from `juninmd/tiktok-uploader`. Publishes a folder's `.mp4` through the TikTok Studio page (`puppeteer-core`, visible Chrome, saved session), separate from the API publisher above and never called by the queue, cron or server. Running it without `--dry-run` publishes to the real account: only on the owner's explicit go-ahead. A video counts as uploaded only after TikTok confirms it; an `unconfirmed` one may be live and is never resent automatically, and a corrupt state file stops the run. `TIKTOK_STUDIO_DIR` (default `./tiktok-studio`, git-ignored) holds `cookies.json` (a login session: never commit or print it) and the history. See `docs/TIKTOK_STUDIO.md`.

### Clip Selection Review (bridgeclip-inspired)

- **Review** (`clip-quality*.ts`, `sponsor-policy.ts`): the editor pass also answers five independent yes/no checks (`selfContained`, `completeEnding`, `logicalFlow`, `titleSupported`, `notSponsored`), each with its own bar — one failing check rejects the clip. `reviewClipOutcome` returns `approved`/`rejected`/`status`; `unavailable` (reviewer offline) is distinct from rejection, and only then do literal hook+payoff clips pass on structural proof. Ad reads (two sponsor cues in the transcript) are dropped before the call.
- **Anchors** (`clip-anchors.ts`): `hookText`/`payoffText` are resolved to real transcript rows; unmatched quotes are discarded, matched ones widen the cut to contain them.
- **Selection** (`analyzer-select.ts`, `clip-overlap.ts`, `source-gaps.ts`, `clip-repair*.ts`): boundary alternatives survive until after review, then overlaps >5s / repeated hooks are resolved. When some candidates were rejected and room remains, one rediscovery pass searches unexplored gaps (≥30s, max 6) with the reviewer's reasons; repairs citing a quote absent from the transcript are voided. No minimum quota unless `CLIP_QUOTA=strict`.
- **Context & audit** (`source-brief.ts`, `run-audit.ts`, `llm-usage.ts`, `video-analysis.ts`, `disk-cache.ts`): reviewer gets a source brief (title, channel, date, description); each video writes `OUTPUT_DIR/audit/<id>/edit_audit.json` (transcript, selection trail with rejection reasons, LLM tokens/estimated cost, memory); transcripts (30d) and non-empty clip plans (7d) are cached under `OUTPUT_DIR/cache` (`ANALYSIS_CACHE=false` disables).
- **Edit** (`reaction-tail.ts`, `silence-cuts.ts`, `video-speed.ts`): a laugh/applause answering the last line stays in the clip; pauses after a question or next to a reaction are not cut; `VIDEO_SPEED` (1–2x) speeds the finished short up with `atempo`.
- **Safety** (`network-policy.ts`, `run-context.ts`, `memory-monitor.ts`, `server/job-runner.ts`): `POST /api/generate` only accepts URLs resolving to public addresses (`ALLOW_PRIVATE_URLS=true` opts out); `DELETE /api/jobs/:id` aborts the job, killing a running ffmpeg.

### Quiz Pipeline (`src/core/quiz/`)

`bun run generate:quiz` (or `runQuizPipeline`) turns a topic into a vertical quiz video:

```
topic → quiz-content.service  → generate (zod: lengths, option distinctness, no repeated question)
                              → repairQuizContent (duplicate/placeholder options, repeated questions)
                              → blind audit (quiz-audit.ts: the model solves the quiz WITHOUT the key)
                                  · wrong key + high confidence → key corrected
                                  · "incorreta"/"ambígua" + high confidence → question dropped
                                  · dropped slots → one replacement request (capped at 4)
                              → balanceAnswerKey (deterministic shuffle; the right letter rotates)
      → quiz-tts.service      → edge-tts narration per question/reveal + outro
      → quiz-video.service    → prepareBackground (drifting gradient, vignette, CRF 18)
                              → prepareTextFiles (one file per wrapped line: each line can be centred)
                              → quiz-filters/quiz-frames (text panel, shadows, countdown chip,
                                 green reveal chip, beep volume, limiter, 48 kHz; still art drifts,
                                 outro parts enter as spoken in quiz-outro.ts, text is never expanded)
                              → runFFmpeg (timeout, stderr tail on failure) + finishDelivery
      → Telegram / YouTube    → queue on daily limit, retry on failure
```

`QUIZ_AUDIT=false` skips the second-opinion call (offline gateways); the deterministic checks always run. Font is the bundled `assets/fonts/Poppins-ExtraBold.ttf` when present, Arial otherwise.


### Video skills, open-source voice and QA

Repo skills in `.claude/skills/`: `shorts-video-director` (storyboard → engine → voice → gates) and `shorts-frame-critic` (design + pt-BR copy rubric). `TTS_ENGINE=kokoro` / `ANIMATED_VOICE=kokoro` narrate with Kokoro-82M on CPU (`scripts/kokoro_tts.py`, `KOKORO_MODEL_DIR`, `KOKORO_VOICE`). `scripts/video_qa.py <mp4>` gates idle stretches (≤2.5s), final hold (≤1.4s) and loudness. Measured eases: `scripts/stickman/eases.py`. HTML/GSAP/three.js PoC: `prototypes/html-motion`. Sources and licences: `docs/VIDEO_SKILLS_RESEARCH.md`.

### Configuration

All config is environment-driven via `src/core/config.ts`. Copy `.env.example` to `.env`. Key variables:

| Variable | Default | Purpose |
|---|---|---|
| `YOUTUBE_CHANNELS` | — | Comma-separated channel IDs/handles |
| `VIDEO_URLS` | — | Direct video URLs to process |
| `AI_MODEL` | `cloud/gemma3` | LiteLLM model for transcript analysis |
| `LITELLM_BASE_URL` | `http://localhost:4000/v1` | LiteLLM OpenAI-compatible gateway URL |
| `LITELLM_KEY` | — | LiteLLM gateway API key |
| `WHISPER_BASE_URL` | — | Cluster faster-whisper ASR service URL |
| `WHISPER_CHUNK_DURATION_SEC` | `120` | Sequential audio chunk size sent to faster-whisper |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | — | Telegram delivery |
| `MAX_VIDEO_SIZE_MB` | `500` | Skip videos larger than this |
| `VIDEO_ENCODER` | `libx264` | FFmpeg codec |
| `SUBTITLE_STYLE` | `karaoke` | `karaoke` (`\kf` sweep) or `highlight` (legacy) |
| `SPEAKER_TRACKING` | `true` | Pan the crop between speakers (`false` = static focus) |
| `ZOOM_CUTS` | `true` | Hard-cut 1.0x/1.12x zoom at sentence starts (`false` = fixed framing) |
| `WIDE_FALLBACK` | `true` | Show the whole frame over a blurred copy where no face can be followed (`false` = always crop) |
| `BGM_FILE` / `BGM_DIR` / `BGM_VOLUME` | — / — / `0.18` | Background music with speech ducking |
| `DELIVERY_PLATFORM` | `shorts` | Destination spec the render is verified against (`shorts`, `reels`, `tiktok`) |
| `LOUDNESS_NORMALIZE` | `true` | Two-pass EBU R128 pass after the render (`false` keeps mixed levels) |
| `FFMPEG_TIMEOUT_MS` | `1800000` | Ceiling for one ffmpeg job; a hung encoder is killed and its partial output removed |
| `QUIZ_AUDIT` | `true` | Second-opinion audit of quiz questions/answers (`false` skips the extra LLM call) |
| `PEXELS_API_KEY` | — | Stock footage for `generate:faceless` |

### External Tool Dependencies

The pipeline requires these system tools at runtime:
- **FFmpeg** — video cutting and composition
- **yt-dlp** — YouTube video download
- **faster-whisper** (HTTP service at `WHISPER_BASE_URL`) — audio transcription; there is no local fallback
- **LiteLLM** — OpenAI-compatible LLM gateway (must be reachable at `LITELLM_BASE_URL`)
- **opencv-python** (Python, optional) — speaker-centered framing (`scripts/detect_face.py`); when absent the crop falls back to centered (toggled by `SPEAKER_FOCUS`)

### Code Constraints (Antigravity Protocol)

- **150-line maximum per file** — keep files small and focused
- Strict TypeScript typing — all types defined in `src/types.ts`
- Sequential video processing to avoid resource conflicts (no parallelism across videos)

### Dependency Updates

- `update-yt-dlp.yml` bumps yt-dlp in `tests/yt-download` every day; the repo has no Dependabot config, so everything else is bumped by hand
- `minimumReleaseAge` (`bunfig.toml`, seconds) — bun refuses versions published <24h ago (supply-chain guard)
- Bun version is pinned via `packageManager` in `package.json`; keep CI/Dockerfile in sync

### State Persistence

`src/core/state.ts` records which videos `generate:top` already sent: in the `posted_source_videos` table when a database is configured, otherwise in `posted_top_videos.json` (gitignored). Nothing commits this file, so without a database it lives only on that machine.
