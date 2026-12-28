import type { ReactNode } from "react";
import { Field, FieldArea, FieldSelect, Ico } from "../components/form-kit";
import { HowToGuide } from "../components/console-panels";
import { ch } from "./admin-channel-draft";
import { parseFocuses, parseSources, stringifyFocuses, stringifySources } from "../utils";
import { CHANNEL_TYPES, TYPE_LABELS } from "./channel-types";
import type { AdminChannelBundle, ApprovalMode, ChannelType } from "../types";

export const IS_CUTS_ONLY_MODE = import.meta.env.VITE_CHANNEL_FLOW_MODE === "cuts";
export const WIZARD_LABELS = IS_CUTS_ONLY_MODE ? ["Identidade", "Pipeline", "Publicação"] : ["Tipo de fluxo", "Identidade", "Pipeline", "Publicação"];
export const EDITOR_TABS = ["identity", "pipeline", "publishing"] as const;
export const STEP_OFFSET = IS_CUTS_ONLY_MODE ? 0 : 1;

/* v8 ignore stop */

const TYPE_CARDS: Record<ChannelType, { active: string; accent: string; background: string; color: string; icon: ReactNode; text: string }> = {
  cuts: { active: "active-cuts", accent: "#6366f1", background: "rgba(99,102,241,.15)", color: "#a5b4fc", icon: <Ico.Scissors />, text: "Baixa vídeos de canais do YouTube, a IA identifica os melhores momentos e gera shorts automaticamente." },
  quiz: { active: "active-quiz", accent: "#f59e0b", background: "rgba(245,158,11,.15)", color: "#fcd34d", icon: <Ico.Sparkles />, text: "A IA gera perguntas e respostas sobre temas definidos, monta o vídeo com TTS e animações." },
  generated: { active: "active-generated", accent: "#10b981", background: "rgba(16,185,129,.15)", color: "#6ee7b7", icon: <Ico.Book />, text: "Cria o vídeo do zero (programação, achadinhos, histórias de jogos) e pede sua aprovação no Telegram." },
};

export function Step0FlowType({ draft, setDraft }: { draft: AdminChannelBundle; setDraft: (d: AdminChannelBundle) => void }) {
  return (
    <div>
      <p className="section-title">Qual tipo de conteúdo este canal vai gerar?</p>
      <p className="section-sub">Cortes e Quiz publicam sozinhos; Gerado espera a sua aprovação, a menos que você mude isso no próximo passo.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginBottom: 28 }}>
        {CHANNEL_TYPES.map((type) => {
          const card = TYPE_CARDS[type];
          const selected = draft.channel.channelType === type;
          return (
            <button key={type} aria-pressed={selected} className={`flow-card ${selected ? card.active : ""}`} onClick={() => setDraft(ch(draft, { channelType: type }))}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: card.background, display: "flex", alignItems: "center", justifyContent: "center", color: card.color }}>{card.icon}</div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: ".9rem", color: "#e2e8f0" }}>{TYPE_LABELS[type]}</div>
                  {selected && <div style={{ fontSize: ".68rem", color: card.accent, fontWeight: 700 }}>✓ Selecionado</div>}
                </div>
              </div>
              <p style={{ margin: 0, fontSize: ".75rem", color: "#64748b", lineHeight: 1.6 }}>{card.text}</p>
            </button>
          );
        })}
      </div>
      <HowToGuide flowType={draft.channel.channelType} />
    </div>
  );
}

export function Step1Identity({ draft, setDraft }: { draft: AdminChannelBundle; setDraft: (d: AdminChannelBundle) => void }) {
  const { channelType } = draft.channel;
  const types = CHANNEL_TYPES.filter((type) => !IS_CUTS_ONLY_MODE || type !== "quiz" || channelType === "quiz");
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
        <FieldSelect label="Tipo de conteúdo" tip="Gerado cria o vídeo do zero e não usa canais de origem." value={channelType} onChange={e => setDraft(ch(draft, { channelType: e.target.value as ChannelType }))}>
          {types.map((type) => <option key={type} value={type}>{TYPE_LABELS[type]}</option>)}
        </FieldSelect>
        <FieldSelect label="Aprovação no Telegram" tip="Manual: nada é publicado sem o seu toque em Publicar." value={draft.channel.approvalMode ?? "default"} onChange={e => setDraft(ch(draft, { approvalMode: e.target.value as ApprovalMode }))}>
          <option value="default">Padrão ({channelType === "generated" ? "pede aprovação" : "publica sozinho"})</option>
          <option value="manual">Manual: eu aprovo cada vídeo</option>
          <option value="auto">Automática: publica sozinho</option>
        </FieldSelect>
        <Field label="Watermark" hint="texto sobreposto" tip="Texto exibido no canto do vídeo como marca d'água." value={draft.channel.watermarkText} onChange={e => setDraft(ch(draft, { watermarkText: e.target.value }))} placeholder="@MeuCanal" />
        <Field label="Logo (caminho)" hint="opcional" tip="Caminho absoluto para um arquivo de imagem .png usado como logo." value={draft.channel.logoPath ?? ""} onChange={e => setDraft(ch(draft, { logoPath: e.target.value || null }))} placeholder="/app/assets/logo.png" />
      </div>

      <FieldArea label="Descrição" hint="aparece no painel" value={draft.channel.description} onChange={e => setDraft(ch(draft, { description: e.target.value }))} placeholder="Shorts católicos gerados automaticamente a partir de homilias e reflexões…" />

      <div style={{ marginTop: 20, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {channelType !== "cuts" ? (
          <div className="info-box">
            <div style={{ fontWeight: 700, fontSize: ".8rem", color: "#a5b4fc", marginBottom: 6 }}>💡 Modo {TYPE_LABELS[channelType]} — Fontes não são necessárias</div>
            <p style={{ margin: 0, fontSize: ".74rem", color: "#64748b", lineHeight: 1.6 }}>{channelType === "quiz" ? "A IA gera o conteúdo a partir dos Focos abaixo." : "O formato vem do agendamento deste canal."} Não é preciso vincular canais de origem.</p>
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
