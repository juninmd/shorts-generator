import { Field, FieldArea, FieldSelect, Ico } from "../components/form-kit";
import { HowToGuide } from "../components/console-panels";
import { ch } from "./admin-channel-draft";
import { parseFocuses, parseSources, stringifyFocuses, stringifySources } from "../utils";
import type { AdminChannelBundle } from "../types";

export const IS_CUTS_ONLY_MODE = import.meta.env.VITE_CHANNEL_FLOW_MODE === "cuts";
export const WIZARD_LABELS = IS_CUTS_ONLY_MODE ? ["Identidade", "Pipeline", "Publicação"] : ["Tipo de fluxo", "Identidade", "Pipeline", "Publicação"];
export const EDITOR_TABS = ["identity", "pipeline", "publishing"] as const;
export const STEP_OFFSET = IS_CUTS_ONLY_MODE ? 0 : 1;

/* v8 ignore stop */

export function Step0FlowType({ draft, setDraft }: { draft: AdminChannelBundle; setDraft: (d: AdminChannelBundle) => void }) {
  const isQuiz = draft.channel.channelType === "quiz";
  return (
    <div>
      <p className="section-title">Qual tipo de conteúdo este canal vai gerar?</p>
      <p className="section-sub">No cluster de produção use Cortes; Quiz segue disponível fora do modo cluster.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 28 }}>
        <button className={`flow-card ${!isQuiz ? "active-cuts" : ""}`} onClick={() => setDraft(ch(draft, { channelType: "cuts" }))}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(99,102,241,.15)", display: "flex", alignItems: "center", justifyContent: "center", color: "#a5b4fc" }}><Ico.Scissors /></div>
            <div>
              <div style={{ fontWeight: 800, fontSize: ".9rem", color: "#e2e8f0" }}>Cortes</div>
              {!isQuiz && <div style={{ fontSize: ".68rem", color: "#6366f1", fontWeight: 700 }}>✓ Selecionado</div>}
            </div>
          </div>
          <p style={{ margin: 0, fontSize: ".75rem", color: "#64748b", lineHeight: 1.6 }}>Baixa vídeos de canais do YouTube, a IA identifica os melhores momentos e gera shorts automaticamente.</p>
        </button>
        <button className={`flow-card ${isQuiz ? "active-quiz" : ""}`} onClick={() => setDraft(ch(draft, { channelType: "quiz" }))}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(245,158,11,.15)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fcd34d" }}><Ico.Sparkles /></div>
            <div>
              <div style={{ fontWeight: 800, fontSize: ".9rem", color: "#e2e8f0" }}>Quiz</div>
              {isQuiz && <div style={{ fontSize: ".68rem", color: "#f59e0b", fontWeight: 700 }}>✓ Selecionado</div>}
            </div>
          </div>
          <p style={{ margin: 0, fontSize: ".75rem", color: "#64748b", lineHeight: 1.6 }}>A IA gera perguntas e respostas sobre temas definidos, monta o vídeo com TTS e animações.</p>
        </button>
      </div>
      <HowToGuide flowType={draft.channel.channelType} />
    </div>
  );
}

export function Step1Identity({ draft, setDraft }: { draft: AdminChannelBundle; setDraft: (d: AdminChannelBundle) => void }) {
  const isQuiz = draft.channel.channelType === "quiz";
  return (
    <div>
      <p className="section-title">Identidade do canal</p>
      <p className="section-sub">Estes dados identificam o canal no painel e podem aparecer como marca d'água nos vídeos.</p>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 20 }}>
{/* v8 ignore start */}
        <Field label="ID único" hint="ex: canal-catolico-01" tip="Identificador interno único. Use letras minúsculas e hífens." value={draft.channel.id} onChange={e => setDraft(ch(draft, { id: e.target.value }))} placeholder="meu-canal-01" />
        <Field label="Slug" hint="URL amigável" tip="Versão curta do nome para URLs. Gerada automaticamente se vazia." value={draft.channel.slug} onChange={e => setDraft(ch(draft, { slug: e.target.value }))} placeholder="meu-canal" />
        <Field label="Nome do canal" value={draft.channel.name} onChange={e => setDraft(ch(draft, { name: e.target.value }))} placeholder="Canal Católico Shorts" />
{/* v8 ignore stop */}
        <FieldSelect label="Status" tip="Somente canais ativos aparecem nas execuções automáticas." value={draft.channel.status} onChange={e => setDraft(ch(draft, { status: e.target.value as "active" | "inactive" }))}>
          <option value="active">✓ Ativo</option>
          <option value="inactive">✗ Inativo</option>
        </FieldSelect>
        <Field label="Watermark" hint="texto sobreposto" tip="Texto exibido no canto do vídeo como marca d'água." value={draft.channel.watermarkText} onChange={e => setDraft(ch(draft, { watermarkText: e.target.value }))} placeholder="@MeuCanal" />
        <Field label="Logo (caminho)" hint="opcional" tip="Caminho absoluto para um arquivo de imagem .png usado como logo." value={draft.channel.logoPath ?? ""} onChange={e => setDraft(ch(draft, { logoPath: e.target.value || null }))} placeholder="/app/assets/logo.png" />
      </div>

      <FieldArea label="Descrição" hint="aparece no painel" value={draft.channel.description} onChange={e => setDraft(ch(draft, { description: e.target.value }))} placeholder="Shorts católicos gerados automaticamente a partir de homilias e reflexões…" />

      <div style={{ marginTop: 20, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {isQuiz ? (
          <div className="info-box">
            <div style={{ fontWeight: 700, fontSize: ".8rem", color: "#a5b4fc", marginBottom: 6 }}>💡 Modo Quiz — Fontes não são necessárias</div>
            <p style={{ margin: 0, fontSize: ".74rem", color: "#64748b", lineHeight: 1.6 }}>A IA gera o conteúdo a partir dos Focos abaixo. Não é preciso vincular canais de origem.</p>
          </div>
        ) : (
          <FieldArea
            label="Fontes de vídeos" hint="um por linha"
            tip="Cada linha: kind|Label|Valor. Ex: youtube_channel|Pe. João|UCxxxx"
/* v8 ignore start */
            value={stringifySources(draft)}
            onChange={e => setDraft({ ...draft, sources: parseSources(e.target.value) })}
            placeholder={"youtube_channel|Padre João|UCxxxxxxxxxxxxxx\nyoutube_handle|Frei Gil|@FreiGilson"}
/* v8 ignore stop */
          />
        )}
        <FieldArea
          label="Focos / Temas" hint="um por linha"
          tip="Cada linha: chave|Rótulo. As chaves devem ser: politica, catolicos, musica, filmes, series, jogos, tecnologia."
          value={stringifyFocuses(draft)}
          onChange={e => setDraft({ ...draft, focuses: parseFocuses(e.target.value) })}
          placeholder={"catolicos|Católicos\ncristandade|Cristandade"}
        />
      </div>
    </div>
  );
}
