# TikTok Studio pelo navegador (`publish:tiktok-studio`)

Publica em lote os `.mp4` de uma pasta pela página do TikTok Studio, num Chrome visível e com a sua sessão já logada, sem reenviar o que já foi publicado. Veio do repositório `juninmd/tiktok-uploader`.

É um caminho separado do publisher `tiktok` da fila `social-posts`, que usa a API oficial (`TIKTOK_ACCESS_TOKEN`). Este comando só roda quando alguém o chama: não está ligado à fila, ao cron nem ao painel.

## Leia antes de usar

- **Isto viola os Termos de Serviço do TikTok.** A conta pode ser limitada ou banida. Quando der, prefira a API oficial.
- **Publica de verdade, na hora.** Rode com `--dry-run` antes.
- **O `cookies.json` é a sua sessão.** Quem tiver o arquivo age como você. A pasta `tiktok-studio/` está no `.gitignore` e no `.dockerignore`; se mudar `TIKTOK_STUDIO_DIR`, mantenha a nova pasta fora do git.
- **Precisa de tela.** Rode no seu computador, não no cluster.

## Preparar

1. Tenha o Google Chrome instalado, ou aponte `TIKTOK_CHROME_PATH` para outro Chrome/Chromium.
2. Faça login no TikTok no navegador e exporte os cookies em JSON (por exemplo, com a extensão EditThisCookie V3). O arquivo precisa ser um array.
3. Salve como `tiktok-studio/cookies.json`, na raiz deste projeto.

Vindo do `tiktok-uploader`: copie `cookies.json`, `uploaded_videos.json` e, se existir, `failed_videos.json` para `tiktok-studio/`. O formato é o mesmo. **Sem o `uploaded_videos.json`, os vídeos já publicados são enviados de novo.**

## Usar

```bash
bun run publish:tiktok-studio "C:/videos" --dry-run   # mostra a ordem e as legendas; não abre o navegador nem grava nada
bun run publish:tiktok-studio "C:/videos"             # publica
```

| Variável | Padrão | Uso |
|---|---|---|
| `TIKTOK_VIDEO_FOLDER` | — | Pasta dos vídeos quando nenhuma é passada |
| `TIKTOK_STUDIO_DIR` | `./tiktok-studio` | Sessão e histórico; use uma pasta por conta |
| `TIKTOK_CHROME_PATH` | Chrome instalado | Binário do navegador |

Qualquer outra opção com `--` encerra com erro, para um `--dryrun` digitado errado não publicar. O código de saída é 1 quando algum vídeo precisa de atenção.

## Legenda por vídeo

Um `.json` com o mesmo nome, ao lado do vídeo (`video-01.mp4` e `video-01.json`):

```json
{ "caption": "Pão caseiro em 3 passos", "hashtags": ["receita", "pão"] }
```

Sem o arquivo, o TikTok usa o nome do vídeo. Com JSON inválido ou outro campo (por exemplo `scheduleAt`, que não é suportado), aquele vídeo não é enviado e os outros seguem. Depois de digitar, o texto é lido de volta; se não ficou igual, o vídeo não é publicado.

## Histórico e falhas

`uploaded_videos.json` guarda os nomes já confirmados pelo TikTok. A comparação é só pelo nome do arquivo: renomear um vídeo faz ele ser enviado de novo. Arquivo corrompido para a execução, em vez de contar como vazio.

`failed_videos.json` guarda o motivo de cada falha:

| `status` | O que aconteceu | Na próxima execução |
|---|---|---|
| `failed` | Falhou antes de publicar | Tenta de novo |
| `unconfirmed` | Clicou em publicar, mas o TikTok recusou ou não confirmou, ou o processo foi interrompido | Não reenvia: pode estar no ar |

Confira os `unconfirmed` no TikTok Studio. Se o vídeo está no ar, acrescente o nome em `uploaded_videos.json`; se não está, apague a entrada em `failed_videos.json`.

O lote para antes do fim com sessão expirada ou 3 falhas seguidas, sinal de que o TikTok mudou a página. Os seletores ficam em `src/core/tiktok-studio/studio-publisher.ts` e os textos de confirmação em `studio-verdict.ts`. O fluxo foi testado contra uma página local, não contra o TikTok real: comece com um vídeo só.
