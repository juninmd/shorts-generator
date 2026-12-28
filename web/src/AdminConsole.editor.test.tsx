import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { mockAdminConsole, quizChannel } from "./testing/admin-console-mock";

const openChannel = (name = "C1") => fireEvent.click(screen.getAllByText(name)[0].closest("button")!);
const openTab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));
const edit = (label: RegExp, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  return field;
};
const saveDraft = () => fireEvent.click(screen.getByRole("button", { name: /^Salvar$/ }));

describe("AdminConsole channel editor", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("switches editor sections with the tabs", () => {
    mockAdminConsole();
    render(<App />);
    openChannel();
    expect(screen.getByLabelText(/Nome do canal/)).toHaveValue("C1");

    openTab(/Pipeline/);
    expect(screen.getByRole("tab", { name: /Pipeline/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText(/Vídeos por run/)).toHaveValue(3);

    openTab(/Publicação/);
    expect(screen.getByRole("tab", { name: /Publicação/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByLabelText(/Vídeos por run/)).not.toBeInTheDocument();
  });

  it("turns a channel into a generated one with its approval rule, explaining the default", () => {
    const console$ = mockAdminConsole();
    render(<App />);
    openChannel();
    edit(/Tipo de conteúdo/, "generated");
    expect(screen.getByText(/Padrão \(pede aprovação\)/)).toBeInTheDocument();
    expect(screen.getByText(/O formato vem do agendamento/)).toBeInTheDocument();
    edit(/Tipo de conteúdo/, "cuts");
    expect(screen.getByText(/Padrão \(publica sozinho\)/)).toBeInTheDocument();
    edit(/Aprovação no Telegram/, "manual");
    saveDraft();
    expect(console$.save.mock.calls[0][0].channel).toMatchObject({ channelType: "cuts", approvalMode: "manual" });
  });

  it("saves identity edits, parsing sources and focuses", () => {
    const cuts = quizChannel();
    const console$ = mockAdminConsole({ channels: [{ ...cuts, channel: { ...cuts.channel, channelType: "cuts" } }] });
    render(<App />);
    openChannel();

    expect(edit(/^Slug/, "slug2")).toHaveValue("slug2");
    edit(/ID único/, "c2");
    edit(/Nome do canal/, "Canal 2");
    edit(/^Status/, "inactive");
    edit(/^Watermark/, "@C2");
    edit(/^Descrição/, "Nova descrição");
    edit(/Logo \(caminho\)/, "/new/logo.png");
    edit(/Logo \(caminho\)/, "");
    edit(/Fontes de vídeos/, "youtube_handle|Frei Gil|@FreiGilson\n|SoRotulo");
    edit(/Focos \/ Temas/, "catolicos|Católicos\nmusica|\n|TecnologiaLabel");
    saveDraft();

    const saved = console$.save.mock.calls[0][0];
    expect(console$.save).toHaveBeenCalledTimes(1);
    expect(saved.channel).toMatchObject({
      id: "c2", slug: "slug2", name: "Canal 2", status: "inactive",
      watermarkText: "@C2", description: "Nova descrição", logoPath: null,
    });
    expect(saved.sources).toEqual([
      { kind: "youtube_handle", label: "Frei Gil", value: "@FreiGilson" },
      { kind: "youtube_channel", label: "SoRotulo", value: "SoRotulo" },
    ]);
    expect(saved.focuses).toEqual([
      { key: "catolicos", label: "Católicos" },
      { key: "musica", label: "musica" },
      { key: "tecnologia", label: "TecnologiaLabel" },
    ]);
  });

  it("saves pipeline edits", () => {
    const console$ = mockAdminConsole();
    render(<App />);
    openChannel();
    openTab(/Pipeline/);

    edit(/Duração mín/, "20");
    edit(/Duração máx/, "50");
    edit(/Meta de shorts/, "2");
    edit(/Query de busca/, "homilia");
    edit(/Ordenar por/, "true");
    edit(/Provedor de IA/, "openrouter");
    edit(/Modelo de IA/, "gemini");
    saveDraft();

    expect(console$.save.mock.calls[0][0].profile).toMatchObject({
      minShortDuration: 20, maxShortDuration: 50, targetShorts: 2, videoQuery: "homilia",
      sortByViews: true, aiProvider: "openrouter", aiModel: "gemini",
    });
  });

  it("saves publishing accounts typed in the Publicação tab", () => {
    const console$ = mockAdminConsole();
    render(<App />);
    openChannel();
    openTab(/Publicação/);

    edit(/Canal Handle ou ID/, "@yt2");
    edit(/Client ID/, "cid");
    edit(/Chat \/ Canal ID/, "-100123");
    saveDraft();

    const accounts = console$.save.mock.calls[0][0].publishingAccounts;
    expect(accounts).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: "youtube", accountIdentifier: "@yt2", clientId: "cid" }),
      expect.objectContaining({ provider: "telegram", accountIdentifier: "-100123" }),
    ]));
  });

  it("shows the stored-token state for accounts that already have one", () => {
    mockAdminConsole({ channels: [quizChannel({ publishingAccounts: [
      { provider: "youtube", accountIdentifier: "@yt", hasStoredToken: true },
    ] })] });
    render(<App />);
    openChannel();
    openTab(/Publicação/);
    expect(screen.getByLabelText(/Canal Handle ou ID/)).toHaveValue("@yt");
    expect(screen.getByLabelText(/Refresh Token/)).toHaveAttribute("placeholder", expect.stringContaining("salvo"));
    expect(screen.getByLabelText(/Bot Token/)).toHaveAttribute("placeholder", "123456:ABCdef...");
  });
});
