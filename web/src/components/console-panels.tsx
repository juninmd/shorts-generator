import { Badge } from "@juninmd/sonido";
import { Ico } from "./form-kit";
import { TYPE_LABELS } from "../features/channel-types";
import type { AdminChannelBundle, ChannelType } from "../types";
import { badgeTone, dotClass, timeAgo } from "../utils";

export function SetupChecklist({ hasToken, hasChannel }: { hasToken: boolean; hasChannel: boolean }) {
  const items = [
    { done: hasToken, current: !hasToken, label: "Configure o token de admin", desc: "Insira o Bearer token na barra lateral para autenticar." },
    { done: hasChannel, current: hasToken && !hasChannel, label: "Crie seu primeiro canal", desc: "Clique em '+ Novo canal' e siga o wizard de cortes." },
    { done: false, current: hasToken && hasChannel, label: "Rode o pipeline", desc: "Clique em '▶ Rodar' no canal configurado e acompanhe a execução." },
  ];
  return (
    <div className="glass" style={{ padding: 24, maxWidth: 480 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
        <div style={{ width: 32, height: 32, borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#818cf8)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}><Ico.Zap /></div>
        <div>
          <div style={{ fontWeight: 800, fontSize: ".9375rem", color: "#e2e8f0" }}>Primeiros passos</div>
          <div style={{ fontSize: ".72rem", color: "#94a3b8" }}>Complete os 3 itens para começar a gerar shorts</div>
        </div>
      </div>
      {items.map((item, i) => (
        <div key={i} className="check-row">
          <div className={`check-icon ${item.done ? "check-done" : item.current ? "check-current" : "check-idle"}`}>
            {item.done ? <Ico.Check /> : <span style={{ fontSize: ".7rem", fontWeight: 800 }}>{i + 1}</span>}
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: ".8125rem", color: item.done ? "#6ee7b7" : item.current ? "#a5b4fc" : "#94a3b8" }}>{item.label}</div>
            <div style={{ fontSize: ".73rem", color: "#94a3b8", marginTop: 3, lineHeight: 1.5 }}>{item.desc}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── How-to guide ─────────────────────────────────────────────────────────────
export function HowToGuide({ flowType }: { flowType: ChannelType }) {
  const cutSteps = [
    { title: "Fontes", desc: "Informe os canais do YouTube de onde o sistema vai buscar vídeos." },
    { title: "IA analisa", desc: "O LLM lê a transcrição de cada vídeo e seleciona os melhores momentos virais." },
    { title: "Geração de shorts", desc: "FFmpeg corta, coloca legendas e marca d'água automaticamente." },
    { title: "Publicação", desc: "Os vídeos são enviados para o YouTube e/ou Telegram configurados." },
  ];
  const quizSteps = [
    { title: "Focos (temas)", desc: "Defina os temas. A IA vai gerar as perguntas baseadas neles." },
    { title: "Geração por IA", desc: "O LLM cria perguntas, respostas e roteiro completo do quiz." },
    { title: "TTS + vídeo", desc: "O áudio é sintetizado via TTS e o vídeo é montado com animações." },
    { title: "Publicação", desc: "O short de quiz vai automaticamente para o canal configurado." },
  ];
  const generatedSteps = [
    { title: "Assunto", desc: "O sistema escolhe um assunto que o canal ainda não usou: repositório, produto ou episódio." },
    { title: "Roteiro", desc: "A IA escreve com base nos fatos da fonte; número inventado ou título repetido é recusado." },
    { title: "Vídeo", desc: "Narração, legendas, imagens e trilha própria, em até um minuto." },
    { title: "Sua aprovação", desc: "O vídeo chega no Telegram com os botões Publicar, Refazer e Descartar." },
  ];
  const steps = { cuts: cutSteps, quiz: quizSteps, generated: generatedSteps }[flowType];
  return (
    <div className="glass-sm" style={{ padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <Ico.Book />
        <span style={{ fontWeight: 700, fontSize: ".875rem", color: "#e2e8f0" }}>Como funciona — {TYPE_LABELS[flowType]}</span>
      </div>
      {steps.map((s, i) => (
        <div key={i} className="howto-step">
          <div className="howto-num">{i + 1}</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: ".8125rem", color: "#cbd5e1", marginBottom: 3 }}>{s.title}</div>
            <div style={{ fontSize: ".74rem", color: "#64748b", lineHeight: 1.6 }}>{s.desc}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Channel card ─────────────────────────────────────────────────────────────
export function ChannelCard({ bundle, selected, onClick }: { bundle: AdminChannelBundle; selected: boolean; onClick: () => void }) {
  const isQuiz = bundle.channel.channelType === "quiz";
  return (
    <button onClick={onClick} style={{
      width: "100%", display: "block", padding: "13px 14px", marginBottom: 8,
      borderRadius: 13, cursor: "pointer", textAlign: "left",
      border: selected ? "1.5px solid rgba(99,102,241,.5)" : "1.5px solid rgba(255,255,255,.06)",
      background: selected ? "rgba(99,102,241,.1)" : "transparent",
      transition: "all .15s",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 5 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: isQuiz ? "rgba(245,158,11,.15)" : "rgba(99,102,241,.15)", display: "flex", alignItems: "center", justifyContent: "center", color: isQuiz ? "#fcd34d" : "#a5b4fc", flexShrink: 0 }}>
          {isQuiz ? <Ico.Sparkles /> : <Ico.Scissors />}
        </div>
        <div style={{ flex: 1, overflow: "hidden" }}>
          <div style={{ fontSize: ".875rem", fontWeight: 700, color: "#e2e8f0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{bundle.channel.name || <span style={{ color: "#94a3b8" }}>Sem nome</span>}</div>
          <div style={{ fontSize: ".68rem", color: "#94a3b8" }}>{bundle.channel.slug || bundle.channel.id}</div>
        </div>
        <Badge tone={bundle.channel.status === "active" ? "success" : "neutral"}>{bundle.channel.status === "active" ? "ativo" : "inativo"}</Badge>
      </div>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
        <Badge tone={isQuiz ? "warning" : "accent"}>{TYPE_LABELS[bundle.channel.channelType]}</Badge>
{/* v8 ignore start */}
        {bundle.sources.length > 0 && <Badge>{bundle.sources.length} fonte{bundle.sources.length !== 1 ? "s" : ""}</Badge>}
        {bundle.focuses.map(f => <Badge key={f.key}>{f.label}</Badge>)}
{/* v8 ignore stop */}
      </div>
    </button>
  );
}

// ─── Run card ─────────────────────────────────────────────────────────────────

export function RunCard({ r }: { r: { id: string; channelId: string; status: string; progress: { message?: string } | null; errorMessage: string | null; createdAt: string } }) {
  return (
    <div className="glass-inset" style={{ padding: "13px 15px", marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
        <span className={dotClass(r.status)} />
        <span style={{ flex: 1, fontSize: ".8125rem", fontWeight: 700, color: "#e2e8f0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.channelId}</span>
        <Badge tone={badgeTone(r.status)} dot live={r.status === "processing"}>{r.status}</Badge>
      </div>
      <p style={{ margin: 0, fontSize: ".73rem", color: "#64748b", lineHeight: 1.5 }}>{r.progress?.message ?? r.errorMessage ?? "Aguardando progresso…"}</p>
      <p style={{ margin: "4px 0 0", fontSize: ".68rem", color: "#94a3b8" }}>{timeAgo(r.createdAt)}</p>
    </div>
  );
}

// ─── Toast ───────────────────────────────────────────────────────────────────
// O toast agora é o do Sonido: `ToastProvider` no topo e `useToast()` em quem dispara.

// ─── Wizard steps ─────────────────────────────────────────────────────────────
/* v8 ignore start */
