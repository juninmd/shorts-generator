import { Button, EmptyState } from "@juninmd/sonido";
import { Ico, Label, Tooltip } from "./form-kit";
import { ChannelCard } from "./console-panels";
import type { AdminChannelBundle } from "../types";

type View = "console" | "dashboard" | "tools";

export interface AdminSidebarProps {
  adminToken: string;
  setAdminToken: (token: string) => void;
  hasToken: boolean;
  channels: AdminChannelBundle[];
  selectedChannelId: string;
  selectChannel: (bundle: AdminChannelBundle) => void;
  newChannel: () => void;
  refreshNow: () => unknown;
  setView: (view: View) => void;
}

export function AdminSidebar({ adminToken, setAdminToken, hasToken, channels, selectedChannelId, selectChannel, newChannel, refreshNow, setView }: AdminSidebarProps) {
  return (
    <aside style={{ width: 256, flexShrink: 0, borderRight: "1px solid rgba(255,255,255,.06)", padding: "24px 14px", display: "flex", flexDirection: "column", gap: 6, position: "sticky", top: 0, height: "100vh", overflowY: "auto" }}>
      {/* Logo */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 4px 20px" }}>
        <div style={{ width: 34, height: 34, borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#818cf8)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round"><polygon points="5,3 19,12 5,21" fill="white"/></svg>
        </div>
        <div>
          <div style={{ fontSize: ".9rem", fontWeight: 900, color: "#e2e8f0", letterSpacing: "-.02em" }}>Shorts <span className="grad">Generator</span></div>
          <div style={{ fontSize: ".65rem", color: "#94a3b8" }}>Painel de controle</div>
        </div>
      </div>

      <Button variant="secondary" iconStart={<Ico.Activity />} style={{ justifyContent: "flex-start", marginBottom: 8 }} onClick={() => setView("dashboard")}>
        Dashboard de métricas
      </Button>

      <Button variant="secondary" iconStart={<Ico.Scissors />} style={{ justifyContent: "flex-start", marginBottom: 8 }} onClick={() => setView("tools")}>
        Cortes, agenda e Radar
      </Button>

      {/* Token */}
      <div style={{ marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 5 }}>
          <Label>Token admin</Label>
          <Tooltip tip="Bearer token definido em ADMIN_API_TOKEN no .env do servidor."><span style={{ color: "#94a3b8", cursor: "help", display: "flex" }}><Ico.Info /></span></Tooltip>
        </div>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}><Ico.Key /></span>
          <input className="field" type="password" aria-label="Token admin" value={adminToken} onChange={e => setAdminToken(e.target.value)} placeholder="Bearer …" style={{ paddingLeft: 28, fontSize: ".8rem" }} />
        </div>
        {!hasToken && <div style={{ fontSize: ".68rem", color: "#6366f1", marginTop: 5 }}>👆 Configure o token para começar</div>}
      </div>

      <div className="divider" />

      {/* Channels */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 4px", marginBottom: 2 }}>
        <span style={{ fontSize: ".68rem", color: "#94a3b8", fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase" }}>Canais {channels.length > 0 && `(${channels.length})`}</span>
        <Button variant="ghost" size="icon" onClick={() => void refreshNow()} aria-label="Atualizar canais" title="Atualizar canais"><Ico.Refresh /></Button>
      </div>

      {!hasToken && (
        <div style={{ padding: "12px 8px", textAlign: "center", color: "#1e293b", fontSize: ".75rem" }}>
          Configure o token para ver os canais
        </div>
      )}

      {hasToken && channels.length === 0 && (
        <EmptyState icon={<Ico.Channel />} title="Nenhum canal ainda." description="Crie o primeiro abaixo!" />
      )}

      {channels.map(c => <ChannelCard key={c.channel.id} bundle={c} selected={selectedChannelId === c.channel.id} onClick={() => selectChannel(c)} />)}

      <div style={{ marginTop: "auto", paddingTop: 12 }}>
        <Button className="w-full" iconStart={<Ico.Plus />} onClick={newChannel}>
          Novo canal
        </Button>
      </div>
    </aside>
  );
}
