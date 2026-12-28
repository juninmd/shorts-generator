# Canais gerados e aprovação no Telegram

Um canal **Gerado** não corta vídeos de outros: ele cria o vídeo do zero e, por padrão, espera a sua aprovação.

| Fluxo (`--flow`) | Canal | Formatos | O que não repete |
|---|---|---|---|
| `dev` | Antonio Code | `practice` (boas práticas), `repo` (repositório), `tool` (ferramenta de IA); revezam pelo que está há mais tempo sem sair | repositório e título |
| `achados` | Achadinhos pra comprar | `day` (achado do dia), `top3` (uma vez por semana) | produto |
| `game` | Game Talk Arena | episódios em ordem; depois do último, a compilação longa em 16:9 | episódio |

## Ligar um canal

1. No painel, crie o canal com o tipo **Gerado** e os IDs `antonio-code`, `achadinhos-pra-comprar` e `game-talk-arena`.
2. Autorize o YouTube dele na aba Publicação.
3. Em "Aprovação no Telegram" deixe **Padrão** (pede aprovação) ou escolha Manual/Automática. A escolha também vale para canais de Cortes e Quiz.
4. No `app-charts`, mude `suspend: true` para `false` no CronJob do canal. No primeiro canal ligado, ative também `approval-redo` (é ele que atende o "Refazer"). Ao ligar `antoniocode-channel`, suspenda `antoniocode-animated-daily`.

## Comandos

```bash
bun run cli generate:channel --flow dev --dry-run                      # só gera o arquivo, sem banco, Telegram ou upload
bun run cli generate:channel --flow game --managed-channel game-talk-arena
bun run cli generate:channel --flow achados --managed-channel achadinhos-pra-comprar --format top3
bun run cli approval:redo                                              # refaz o que foi marcado com "Refazer"
bun run cli compare:scripts 10                                         # LiteLLM x opencode, para escolher às cegas
```

## Aprovação

O vídeo chega com **Publicar**, **Descartar** e, quando dá para refazer, **Refazer**. O estado fica na tabela `video_approvals`.

- Quem decide: em conversa privada com o bot, você. Se o chat for um grupo ou canal, preencha `TELEGRAM_APPROVER_IDS` com os ids de quem pode apertar (o próprio botão mostra o seu id); sem isso, os botões novos recusam (o vídeo bíblico e o `generate:animated --daily` continuam aceitando o chat, como hoje).
- O cartão mostra os links da descrição. Confira o repositório antes de publicar.
- Só um toque vale: toque duplo, reinício do servidor ou outro chat não publicam de novo.
- Envio interrompido ou sem resposta do YouTube vira a pergunta "já está no ar?"; nunca há segundo upload automático.
- **Refazer** mantém a versão atual até a nova ficar pronta. Se não der para refazer, ela volta para aprovação.
- Ao mudar um canal para **Manual**, os vídeos que já estavam na fila também passam a pedir aprovação. Posts em outras redes já agendados não são cancelados.
- Se o vídeo sair mas o histórico não gravar, chega um aviso no Telegram: o próximo pode repetir o assunto.
- Vídeo gerado sem `--managed-channel` não tem conta do YouTube: Publicar explica isso em vez de tentar.
- `generate:top` não tem aprovação, por isso se recusa a rodar num canal manual.
- O arquivo fica em `OUTPUT_DIR/approvals` até a decisão. Sem decisão em 7 dias, o pedido vence e o arquivo sai. Para refazer um episódio vencido: `generate:channel --flow game --managed-channel <id> --topic half-life/<episódio>`.
- Mesmo num canal automático, um vídeo com aviso (sem voz, sem imagem, mais de 60 s) pede aprovação.
- Canal gerado parado além do esperado (26 h; 74 h em jogos) gera um alerta no Telegram.

## Regras de conteúdo

- **Repetição**: títulos parecidos com os 40 últimos são recusados; música, imagens e formato variam.
- **Fatos**: número, preço ou link que não esteja nos fatos recebidos reprova o roteiro.
- **Roteiro recusado**: a tentativa seguinte recebe a resposta anterior e o motivo da recusa. O log `LLM reply refused` mostra o motivo; se ele se repetir em todas as tentativas, a regra ou o modelo precisa de ajuste.
- **Duração**: mais de 60 s vira aviso, porque uma reivindicação de Content ID bloqueia o Short nessa faixa.
- **Achadinhos**: produtos da Amazon ficam fora (o programa proíbe exibir preço e foto coletados). O preço aparece com a data. Loja listada em `RADAR_PAID_SOURCES` marca o vídeo como promoção paga. Sem IA, um roteiro de modelo é usado e avisado.
- **Jogos**: os roteiros ficam em `content/games/<jogo>.json`, revisados antes de virar vídeo; a IA não inventa a história.

## Uso da tela vertical

- Imagem recortada (jogo, close de produto, print de README) ocupa os 1080x1920 e desliza para o lado que ainda não apareceu.
- Foto de produto ocupa a largura toda; o cartão do GitHub e o gráfico de preço nunca viram close, porque o texto seria cortado. No vídeo de repositório o cartão vem com um print embaixo, até o fim da tela. GIF fica sozinho, para continuar se mexendo.
- Uma sombra suave atrás do título e da legenda mantém o texto legível sobre céu claro ou fundo branco. Nenhum texto fica nos 10% de cima nem nos 20% de baixo.
- O boneco do Antonio Code usa o desenho maior (`tall`): no centro enquanto está sozinho, dá lugar quando entra um objeto. O `generate:animated --daily` usa o mesmo desenho; o antigo continua valendo para os versículos, `--demo` e `--book`.
- A compilação longa (16:9) também ocupa a tela toda, com a imagem um pouco ampliada para poder deslizar.
- Gravação sua de jogo em 16:9 é recortada pelo centro. Deixe a ação no meio da tela.

## Gravações do jogo

Ponha seus vídeos e imagens em `GAME_MEDIA_DIR/<jogo>/`, com o nome da etiqueta da cena (`trem.mp4`, `trem-2.mp4`). Eles têm prioridade sobre as capturas oficiais. As etiquetas estão no campo `media` de cada cena.

## opencode (piloto)

`SCRIPT_ENGINE=opencode` faz o roteiro passar pelo opencode via ACP, com as skills de `content/skills`. Só a ferramenta de skills é liberada: sem terminal, sem arquivos, e o processo recebe apenas a chave do LiteLLM. Falha ou demora volta para o LiteLLM.

O binário **não** está na imagem Docker (206 MB). Rode `compare:scripts`, escolha os melhores sem abrir `gabarito.md` e só inclua o opencode na imagem se ele ganhar.

## Variáveis

| Variável | Padrão | Uso |
|---|---|---|
| `SCRIPT_ENGINE` | `litellm` | `opencode` liga o piloto |
| `OPENCODE_BIN` | `opencode` | caminho do binário |
| `OPENCODE_TIMEOUT_MS` | `300000` | limite por roteiro |
| `TELEGRAM_APPROVER_IDS` | vazio | ids que podem aprovar; obrigatório se o chat for grupo ou canal |
| `RADAR_BASE_URL` | radar público | API do radar-ofertas |
| `RADAR_PAID_SOURCES` | vazio | lojas que pagam comissão, separadas por vírgula |
| `RADAR_TELEGRAM_URL` | `https://t.me/o_radar_ofertas` | canal citado na descrição |
| `GAME_MEDIA_DIR` | `./game-media` | suas gravações |

## Desfazer

Suspenda o CronJob do canal. A migração `015_video_approvals.sql` só acrescenta tabelas e uma coluna, então a versão anterior roda com ela aplicada.
