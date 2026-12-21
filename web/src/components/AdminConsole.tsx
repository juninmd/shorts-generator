import { useMemo, useState } from "react";
import { Alert, Button, EmptyState, Tabs, useToast } from "@juninmd/sonido";
import { useAdminConsole } from "../hooks/useAdminConsole";
import type { AdminChannelBundle } from "../types";
import { Ico, WizardBar } from "./form-kit";
import { AdminSidebar } from "./AdminSidebar";
import { SetupChecklist, HowToGuide, RunCard } from "./console-panels";
import { createEmptyBundle } from "../features/admin-channel-draft";
import { IS_CUTS_ONLY_MODE, WIZARD_LABELS, EDITOR_TABS, STEP_OFFSET, Step0FlowType, Step1Identity } from "../features/admin-channel-editor";
import { Step2Pipeline, Step3Publishing } from "../features/admin-channel-publish-steps";
import { DashboardPage } from "./DashboardPage";
import { ToolPage } from "../features/ToolPage";

export function AdminConsole() {
  const { adminToken, setAdminToken, channels, runs, selectedChannelId, setSelectedChannelId, error, isPending, save, remove, test, run, refreshNow } = useAdminConsole();
  const toast = useToast();

  const [draft, setDraft] = useState<AdminChannelBundle>(createEmptyBundle);
  const [wizardStep, setWizardStep] = useState(0);
  const [isNew, setIsNew] = useState(true);
  const [view, setView] = useState<"console" | "dashboard" | "tools">("console");
  const activeRuns = useMemo(() => runs.slice(0, 10), [runs]);

  function toast$(msg: string, type: "ok" | "err") { toast({ title: msg, tone: type === "ok" ? "success" : "danger" }); }
  async function handleSave() {
    try { await save(draft); toast$("Canal salvo!", "ok"); }
    catch (e) { toast$(String(e), "err"); }
  }
  async function handleRun() {
    try { await run(draft.channel.id); toast$("Pipeline iniciado!", "ok"); }
    catch (e) { toast$(String(e), "err"); }
  }
  async function handleRemove() {
    if (!confirm(`Excluir o canal "${draft.channel.name}"?`)) return;
    try { await remove(draft.channel.id); setDraft(createEmptyBundle()); setIsNew(true); setWizardStep(0); toast$("Canal excluído.", "ok"); }
    catch (e) { toast$(String(e), "err"); }
  }
  function selectChannel(bundle: AdminChannelBundle) {
    setDraft(bundle); setSelectedChannelId(bundle.channel.id); setIsNew(false); setWizardStep(0);
  }
  function newChannel() {
    setDraft(createEmptyBundle()); setSelectedChannelId(""); setIsNew(true); setWizardStep(0);
  }

  const hasToken = !!adminToken;
  const hasChannel = channels.length > 0;
  const editorStep = isNew ? wizardStep : wizardStep + STEP_OFFSET;

  if (view === "dashboard") {
    return <DashboardPage adminToken={adminToken} onBack={() => setView("console")} />;
  }

  if (view === "tools") {
    return (
      <ToolPage
        adminToken={adminToken}
        channelId={selectedChannelId || draft.channel.id}
        onBack={() => setView("console")}
        onSaveChannel={async (bundle) => { await save(bundle); }}
      />
    );
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#050914" }}>

      <AdminSidebar adminToken={adminToken} setAdminToken={setAdminToken} hasToken={hasToken} channels={channels} selectedChannelId={selectedChannelId} selectChannel={selectChannel} newChannel={newChannel} refreshNow={refreshNow} setView={setView} />

      {/* ── Main area ── */}
      <main style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: "100vh" }}>

        {/* Top bar */}
        <header style={{ borderBottom: "1px solid rgba(255,255,255,.06)", padding: "14px 32px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "1rem", fontWeight: 800, color: "#e2e8f0" }}>
              {isNew ? <span style={{ color: "#94a3b8" }}>Novo canal</span> : (draft.channel.name || <span style={{ color: "#94a3b8" }}>Canal sem nome</span>)}
            </h1>
            {!isNew && draft.channel.id && <p style={{ margin: "1px 0 0", fontSize: ".72rem", color: "#94a3b8" }}>ID: {draft.channel.id}</p>}
          </div>
          {!isNew && (
            <div style={{ display: "flex", gap: 8 }}>
              <Button variant="ghost" iconStart={<Ico.Wifi />} disabled={isPending || !draft.channel.id} onClick={() => void test(draft.channel.id)}>
                Testar conexão
              </Button>
              <Button variant="secondary" iconStart={<Ico.Play />} disabled={isPending || !draft.channel.id} onClick={() => void handleRun()}>
                Rodar pipeline
              </Button>
              <Button variant="primary" iconStart={<Ico.Save />} disabled={isPending} onClick={() => void handleSave()}>
                Salvar
              </Button>
              <Button variant="danger" size="icon" aria-label="Excluir canal" disabled={isPending || !draft.channel.id} onClick={() => void handleRemove()}>
                <Ico.Trash />
              </Button>
            </div>
          )}
          {isNew && (
            <div style={{ display: "flex", gap: 8 }}>
              {wizardStep > 0 && <Button variant="secondary" onClick={() => setWizardStep(s => s - 1)}>← Anterior</Button>}
              {wizardStep < WIZARD_LABELS.length - 1
                ? <Button onClick={() => setWizardStep(s => s + 1)}>Próximo →</Button>
                : <Button disabled={isPending} iconStart={<Ico.Save />} onClick={() => void handleSave()}>Salvar canal</Button>
              }
            </div>
          )}
        </header>

        <div style={{ flex: 1, overflowY: "auto", padding: "28px 32px", display: "grid", gridTemplateColumns: "1fr 320px", gap: 24, alignItems: "start" }}>
          {/* ── Editor ── */}
          <div>
            {error && <Alert tone="danger" title="Falha no painel" className="mb-5">{error}</Alert>}

            {isNew && <WizardBar step={wizardStep} labels={WIZARD_LABELS} />}

            {!isNew && (
              <Tabs
                idPrefix="editor"
                label="Seções do canal"
                variant="pill"
                className="mb-6 w-fit"
                items={EDITOR_TABS.map((key, index) => ({ key, label: WIZARD_LABELS[index + STEP_OFFSET] }))}
                value={EDITOR_TABS[wizardStep] ?? "identity"}
                onChange={(key) => setWizardStep(EDITOR_TABS.indexOf(key))}
              />
            )}

            {!IS_CUTS_ONLY_MODE && isNew && editorStep === 0 && <Step0FlowType draft={draft} setDraft={setDraft} />}
            {editorStep === STEP_OFFSET && <Step1Identity draft={draft} setDraft={setDraft} />}
            {editorStep === STEP_OFFSET + 1 && <Step2Pipeline draft={draft} setDraft={setDraft} />}
            {editorStep === STEP_OFFSET + 2 && <Step3Publishing draft={draft} setDraft={setDraft} />}
          </div>

          {/* ── Right panel ── */}
          <aside style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Setup checklist when relevant */}
            {(!hasToken || !hasChannel) && <SetupChecklist hasToken={hasToken} hasChannel={hasChannel} />}

            {/* How-to for the current channel type */}
            {(!isNew || IS_CUTS_ONLY_MODE || wizardStep > 0) && <HowToGuide flowType={draft.channel.channelType} />}

            {/* Runs */}
            <div className="glass" style={{ padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <Ico.Activity />
                  <span style={{ fontWeight: 700, fontSize: ".875rem", color: "#e2e8f0" }}>Runs recentes</span>
                </div>
                <select className="field" aria-label="Filtrar runs por canal" style={{ maxWidth: 130, padding: "4px 8px", fontSize: ".72rem" }} value={selectedChannelId} onChange={e => setSelectedChannelId(e.target.value)}>
                  <option value="">Todos</option>
                  {channels.map(c => <option key={c.channel.id} value={c.channel.id}>{c.channel.name}</option>)}
                </select>
              </div>
              {activeRuns.length === 0 ? (
                <EmptyState icon={<Ico.Activity />} title="Nenhuma execução ainda." description="Configure e rode um canal para começar." />
              ) : (
                activeRuns.map(r => <RunCard key={r.id} r={r} />)
              )}
            </div>
          </aside>
        </div>
      </main>

    </div>
  );
}
