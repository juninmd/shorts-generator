import { EmptyState } from "@juninmd/sonido";
import type { AdminChannelBundle, AdminRunRecord } from "../types";
import { Ico } from "./form-kit";
import { RunCard } from "./console-panels";

interface RecentRunsPanelProps {
  runs: AdminRunRecord[];
  channels: AdminChannelBundle[];
  selectedChannelId: string;
  onSelectChannel: (channelId: string) => void;
}

/** "Runs recentes" na coluna direita do console: filtro por canal e os cartões das últimas execuções. */
export function RecentRunsPanel({ runs, channels, selectedChannelId, onSelectChannel }: RecentRunsPanelProps) {
  return (
    <div className="glass" style={{ padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Ico.Activity />
          <span style={{ fontWeight: 700, fontSize: ".875rem", color: "#e2e8f0" }}>Runs recentes</span>
        </div>
        <select className="field" aria-label="Filtrar runs por canal" style={{ maxWidth: 130, padding: "4px 8px", fontSize: ".72rem" }} value={selectedChannelId} onChange={e => onSelectChannel(e.target.value)}>
          <option value="">Todos</option>
          {channels.map(c => <option key={c.channel.id} value={c.channel.id}>{c.channel.name}</option>)}
        </select>
      </div>
      {runs.length === 0 ? (
        <EmptyState icon={<Ico.Activity />} title="Nenhuma execução ainda." description="Configure e rode um canal para começar." />
      ) : (
        runs.map(r => <RunCard key={r.id} r={r} />)
      )}
    </div>
  );
}
