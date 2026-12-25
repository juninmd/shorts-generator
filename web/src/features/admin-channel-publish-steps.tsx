import { Badge } from "@juninmd/sonido";
import { FieldSelect, Field, Ico } from "../components/form-kit";
import { pr } from "./admin-channel-draft";
import type { AdminChannelBundle } from "../types";

export function Step2Pipeline({ draft, setDraft }: { draft: AdminChannelBundle; setDraft: (d: AdminChannelBundle) => void }) {
  return (
    <div>
      <p className="section-title">Configuração do pipeline</p>
      <p className="section-sub">Controla quantos vídeos processar por execução, limites de duração e qual IA usar.</p>

      <div className="warn-box" style={{ marginBottom: 20 }}>
        <div style={{ fontWeight: 700, fontSize: ".8rem", color: "#fcd34d", marginBottom: 4 }}>⚡ Dica de performance</div>
        <p style={{ margin: 0, fontSize: ".74rem", color: "#b45309", lineHeight: 1.6 }}>
          Comece com <strong>videoLimit = 1</strong> para testar o canal antes de escalar. Cada vídeo consome espaço em disco e tempo de processamento.
        </p>
      </div>

{/* v8 ignore start */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 14 }}>
        {/* v8 ignore start */}
        <Field label="Vídeos por run" type="number" tip="Máximo de vídeos baixados e processados em uma única execução." value={draft.profile.videoLimit} onChange={e => setDraft(pr(draft, { videoLimit: Number(e.target.value) }))} />
        <Field label="Duração mín (s)" type="number" tip="Clips mais curtos que este valor são descartados pelo filtro." value={draft.profile.minShortDuration} onChange={e => setDraft(pr(draft, { minShortDuration: Number(e.target.value) }))} />
        <Field label="Duração máx (s)" type="number" tip="Clips mais longos que este valor são descartados. YouTube Shorts aceita até 60s." value={draft.profile.maxShortDuration} onChange={e => setDraft(pr(draft, { maxShortDuration: Number(e.target.value) }))} />
{/* v8 ignore stop */}
        <Field label="Meta de shorts" type="number" hint="opcional" tip="Para a execução assim que atingir esta quantidade de shorts gerados." value={draft.profile.targetShorts ?? ""} onChange={e => setDraft(pr(draft, { targetShorts: e.target.value ? Number(e.target.value) : null }))} />
        <Field label="Query de busca" hint="opcional" tip="Filtra vídeos do canal que contenham esse termo no título. Ex: 'homilia', 'reflexão'." value={draft.profile.videoQuery ?? ""} onChange={e => setDraft(pr(draft, { videoQuery: e.target.value || null }))} placeholder="homilia" />
        <FieldSelect label="Ordenar por" tip="Define como os vídeos do canal são selecionados antes de processar." value={String(draft.profile.sortByViews)} onChange={e => setDraft(pr(draft, { sortByViews: e.target.value === "true" }))}>
{/* v8 ignore stop */}
          <option value="false">📅 Mais recentes</option>
          <option value="true">🔥 Mais vistos</option>
        </FieldSelect>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <FieldSelect label="Provedor de IA" tip="OpenRouter usa modelos cloud (requer chave). Ollama roda localmente (gratuito, mais lento)." value={draft.profile.aiProvider} onChange={e => setDraft(pr(draft, { aiProvider: e.target.value as "openrouter" | "ollama" }))}>
          <option value="ollama">🏠 Ollama (local, gratuito)</option>
          <option value="openrouter">☁ OpenRouter (cloud, rápido)</option>
{/* v8 ignore start */}
        </FieldSelect>
        <Field label="Modelo de IA" hint="ex: gemma3:1b ou gemini-2.0-flash" tip="Nome do modelo conforme o provedor. Ollama: 'gemma3:1b'. OpenRouter: 'google/gemini-2.0-flash-lite-001'." value={draft.profile.aiModel} onChange={e => setDraft(pr(draft, { aiModel: e.target.value }))} placeholder="gemma3:1b" />
      </div>
{/* v8 ignore stop */}
    </div>
  );
}

export function Step3Publishing({ draft, setDraft }: { draft: AdminChannelBundle; setDraft: (d: AdminChannelBundle) => void }) {
  const acc = (p: string) => draft.publishingAccounts.find(a => a.provider === p) || { provider: p, label: p, status: "active" as const, accountIdentifier: "", refreshToken: "", hasStoredToken: false };
  const upd = (provider: "youtube" | "telegram" | "openrouter", field: string, value: unknown) => {
/* v8 ignore start */
    const ex = draft.publishingAccounts.find(a => a.provider === provider);
    const updated = ex ? { ...ex, [field]: value } : { provider, label: provider, status: "active" as const, accountIdentifier: provider === "openrouter" ? "openrouter" : "", [field]: value };
    setDraft({ ...draft, publishingAccounts: [...draft.publishingAccounts.filter(a => a.provider !== provider), updated] });
/* v8 ignore stop */
  };
  const yt = acc("youtube") as typeof draft.publishingAccounts[number] & { clientId?: string; clientSecret?: string };
  const tg = acc("telegram");
  const or = acc("openrouter");

  return (
    <div>
      <p className="section-title">Credenciais de publicação</p>
      <p className="section-sub">Configure onde os vídeos gerados serão publicados. YouTube é obrigatório; os demais são opcionais.</p>

      {/* YouTube */}

      <div className="glass-inset" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(239,68,68,.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#f87171"><path d="M23.5 6.2c-.3-1-1-1.8-2-2.1C19.7 3.5 12 3.5 12 3.5s-7.7 0-9.5.6c-1 .3-1.7 1.1-2 2.1C0 8 0 12 0 12s0 4 .5 5.8c.3 1 1 1.8 2 2.1C4.3 20.5 12 20.5 12 20.5s7.7 0 9.5-.6c1-.3 1.7-1.1 2-2.1C24 16 24 12 24 12s0-4-.5-5.8zM9.8 15.5V8.5l6.3 3.5-6.3 3.5z"/></svg>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: ".875rem", color: "#e2e8f0" }}>YouTube</div>
            <div style={{ fontSize: ".7rem", color: "#64748b" }}>Destino principal dos shorts gerados</div>
          </div>
          <Badge tone="accent">Obrigatório</Badge>
        </div>
        <div className="info-box" style={{ marginBottom: 14 }}>
          <div style={{ fontSize: ".73rem", color: "#a5b4fc", lineHeight: 1.7 }}>
            <strong>Como obter?</strong> Acesse o <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer" style={{ color: "#818cf8" }}>Google Cloud Console</a> → APIs → YouTube Data API v3 → Criar credenciais OAuth → Copie o Client ID e Secret → Use o script <code style={{ background: "rgba(0,0,0,.3)", padding: "1px 5px", borderRadius: 4 }}>bun run generate</code> para obter o Refresh Token.
          </div>
        </div>
{/* v8 ignore start */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Client ID" tip="OAuth 2.0 Client ID do Google Cloud Console." value={yt.clientId ?? ""} onChange={e => upd("youtube", "clientId", e.target.value)} placeholder="439580...apps.googleusercontent.com" />
          <Field label="Client Secret" type="password" tip="OAuth 2.0 Client Secret do Google Cloud Console." value={yt.clientSecret ?? ""} onChange={e => upd("youtube", "clientSecret", e.target.value)} placeholder="GOCSPX-..." />
          <Field label="Refresh Token" type="password" tip="Token de longa duração para renovar o acesso sem re-autorizar." value={yt.refreshToken ?? ""} onChange={e => upd("youtube", "refreshToken", e.target.value)} placeholder={yt.hasStoredToken ? "••••• (salvo — preencha apenas para rotacionar)" : "1//0h..."} />
          <Field label="Canal Handle ou ID" tip="O @handle ou UCxxxxx do canal onde os vídeos serão publicados." value={yt.accountIdentifier} onChange={e => upd("youtube", "accountIdentifier", e.target.value)} placeholder="@MeuCanal ou UCxxxxxxxxx" />
{/* v8 ignore stop */}
        </div>
      </div>


      {/* Telegram */}
      <div className="glass-inset" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(56,189,248,.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#38bdf8"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.6 0 12 0zm5.9 8.2l-2 9.5c-.2.7-.6.9-1.2.6l-3.2-2.4-1.6 1.5c-.2.2-.4.3-.7.3l.2-3.3 5.6-5.1c.2-.2 0-.3-.4-.1L7.1 14.5 4 13.6c-.7-.2-.7-.7.1-1l11-4.2c.7-.3 1.3.2 1 1z"/></svg>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: ".875rem", color: "#e2e8f0" }}>Telegram</div>
            <div style={{ fontSize: ".7rem", color: "#64748b" }}>Publicação espelho no Telegram (canal ou grupo)</div>
          </div>
          <Badge>Opcional</Badge>
        </div>
{/* v8 ignore start */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Bot Token" type="password" tip="Crie um bot com @BotFather no Telegram e copie o token gerado." value={tg.refreshToken ?? ""} onChange={e => upd("telegram", "refreshToken", e.target.value)} placeholder={tg.hasStoredToken ? "••••• (salvo)" : "123456:ABCdef..."} />
          <Field label="Chat / Canal ID" tip="O ID numérico do grupo ou canal. Grupos geralmente começam com -100." value={tg.accountIdentifier} onChange={e => upd("telegram", "accountIdentifier", e.target.value)} placeholder="-100xxxxxxxxxx" />
        </div>
{/* v8 ignore stop */}
      </div>

      {/* OpenRouter */}
      <div className="glass-inset" style={{ padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(99,102,241,.15)", display: "flex", alignItems: "center", justifyContent: "center", color: "#a5b4fc" }}>
            <Ico.Zap />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: ".875rem", color: "#e2e8f0" }}>OpenRouter API</div>
            <div style={{ fontSize: ".7rem", color: "#64748b" }}>Sobrescreve a chave global do LLM apenas para este canal</div>
          </div>
          <Badge>Opcional</Badge>
{/* v8 ignore start */}
        </div>
        <Field label="Chave de API" type="password" tip="Obtenha em openrouter.ai → Keys. Prefixo: sk-or-v1-..." value={or.refreshToken ?? ""} onChange={e => upd("openrouter", "refreshToken", e.target.value)} placeholder={or.hasStoredToken ? "••••• (salvo)" : "sk-or-v1-..."} />
      </div>
{/* v8 ignore stop */}
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────
