import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { mockAdminConsole, quizChannel } from "./testing/admin-console-mock";

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const next = () => click(/Próximo/);

describe("AdminConsole new channel wizard", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("walks the wizard and saves a quiz channel with the typed name", () => {
    const console$ = mockAdminConsole({ channels: [] });
    render(<App />);
    click(/Novo canal/);

    fireEvent.click(screen.getByText("Quiz").closest("button")!);
    expect(screen.getByText("✓ Selecionado").closest("button")).toHaveClass("active-quiz");

    next();
    expect(screen.getByLabelText(/Nome do canal/)).toBeInTheDocument();
    click(/Anterior/);
    expect(screen.queryByLabelText(/Nome do canal/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Anterior/ })).not.toBeInTheDocument();

    next();
    fireEvent.change(screen.getByLabelText(/Nome do canal/), { target: { value: "Quiz Novo" } });
    next();
    next();
    expect(screen.queryByRole("button", { name: /Próximo/ })).not.toBeInTheDocument();
    click(/Salvar canal/);

    expect(console$.save).toHaveBeenCalledTimes(1);
    expect(console$.save.mock.calls[0][0].channel).toMatchObject({ name: "Quiz Novo", channelType: "quiz" });
  });

  it("refreshes the channel list from the sidebar", () => {
    const console$ = mockAdminConsole({ channels: [] });
    render(<App />);
    click("Atualizar canais");
    expect(console$.refreshNow).toHaveBeenCalledTimes(1);
  });
});

describe("AdminConsole channel actions", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("shows each failure as an error toast and keeps the channel open", async () => {
    const console$ = mockAdminConsole({
      save: vi.fn().mockRejectedValue(new Error("save error")),
      run: vi.fn().mockRejectedValue(new Error("run error")),
      remove: vi.fn().mockRejectedValue(new Error("remove error")),
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    fireEvent.click(screen.getAllByText("C1")[0].closest("button")!);

    click(/Rodar pipeline/);
    expect(await screen.findByText("Error: run error")).toBeInTheDocument();
    click(/^Salvar$/);
    expect(await screen.findByText("Error: save error")).toBeInTheDocument();
    click("Excluir canal");
    expect(await screen.findByText("Error: remove error")).toBeInTheDocument();

    expect(console$.run).toHaveBeenCalledWith("c1");
    expect(console$.remove).toHaveBeenCalledWith("c1");
    expect(screen.getByText("ID: c1")).toBeInTheDocument();
  });

  it("deletes after confirmation and returns to a blank new channel", async () => {
    const console$ = mockAdminConsole();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    fireEvent.click(screen.getAllByText("C1")[0].closest("button")!);
    click("Excluir canal");

    expect(await screen.findByText("Canal excluído.")).toBeInTheDocument();
    expect(console$.remove).toHaveBeenCalledWith("c1");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Novo canal");
  });

  it("labels a channel saved without a name", () => {
    const unnamed = quizChannel();
    mockAdminConsole({ channels: [{ ...unnamed, channel: { ...unnamed.channel, name: "" } }] });
    render(<App />);
    fireEvent.click(screen.getByText("Sem nome").closest("button")!);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Canal sem nome");
  });

  it("does not delete when the confirmation is cancelled", () => {
    const console$ = mockAdminConsole();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);
    fireEvent.click(screen.getAllByText("C1")[0].closest("button")!);
    click("Excluir canal");
    expect(console$.remove).not.toHaveBeenCalled();
  });

  it("filters runs by channel and updates the admin token", () => {
    const console$ = mockAdminConsole();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Filtrar runs por canal"), { target: { value: "c1" } });
    expect(console$.setSelectedChannelId).toHaveBeenCalledWith("c1");
    fireEvent.change(screen.getByLabelText("Token admin"), { target: { value: "novo" } });
    expect(console$.setAdminToken).toHaveBeenCalledWith("novo");
  });

  it("opens the metrics dashboard and comes back to the console", () => {
    mockAdminConsole({ adminToken: "" });
    render(<App />);
    click(/Dashboard de métricas/);
    expect(screen.queryByText("Runs recentes")).not.toBeInTheDocument();
    click(/Console/);
    expect(screen.getByText("Runs recentes")).toBeInTheDocument();
  });
});

describe("AdminConsole recent runs", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("lists runs with their progress, error or waiting message", () => {
    const at = new Date().toISOString();
    mockAdminConsole({ runs: [
      { id: "r1", channelId: "c1", status: "processing", progress: { message: "Baixando vídeo" }, errorMessage: null, createdAt: at },
      { id: "r2", channelId: "c1", status: "failed", progress: null, errorMessage: "yt-dlp falhou", createdAt: at },
      { id: "r3", channelId: "c1", status: "completed", progress: null, errorMessage: null, createdAt: at },
    ] });
    render(<App />);
    expect(screen.queryByText("Nenhuma execução ainda.")).not.toBeInTheDocument();
    expect(screen.getByText("Baixando vídeo")).toBeInTheDocument();
    expect(screen.getByText("yt-dlp falhou")).toBeInTheDocument();
    expect(screen.getByText("Aguardando progresso…")).toBeInTheDocument();
    expect(screen.getByText("failed")).toBeInTheDocument();
  });
});
