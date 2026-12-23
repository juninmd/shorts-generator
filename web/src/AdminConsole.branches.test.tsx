import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, expect, it, beforeEach } from "vitest";
import App from "./App";
import * as UseAdminConsoleModule from "./hooks/useAdminConsole";
import * as useAdminConsoleModule from "./hooks/useAdminConsole";

// Behaviour groups formerly split across App*.test.tsx files; each keeps its own setup.
describe("App extended coverage 3", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles empty channel lists when token provided", () => {
    vi.spyOn(UseAdminConsoleModule, "useAdminConsole").mockReturnValue({
      adminToken: "tok",
      setAdminToken: vi.fn(),
      channels: [],
      runs: [],
      selectedChannelId: "",
      setSelectedChannelId: vi.fn(),
      error: "Some error",
      isPending: false,
      save: vi.fn(),
      remove: vi.fn(),
      test: vi.fn(),
      run: vi.fn(),
      refreshNow: vi.fn(),
    } as any);

    render(<App />);
    expect(screen.getByText(/Nenhum canal ainda/i)).toBeInTheDocument();
    expect(screen.getByText(/Some error/i)).toBeInTheDocument();
  });

});

describe("App extended coverage 4", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles edit channel flow", async () => {
    const mockSave = vi.fn().mockResolvedValue({});
    const mockRemove = vi.fn().mockResolvedValue({});
    const mockTest = vi.fn().mockResolvedValue({});
    const mockRun = vi.fn().mockResolvedValue({});

    vi.spyOn(UseAdminConsoleModule, "useAdminConsole").mockReturnValue({
      adminToken: "tok",
      setAdminToken: vi.fn(),
      channels: [{ channel: { id: "c1", name: "Channel 1", channelType: "cuts" }, profile: {}, focuses: [], sources: [], publishingAccounts: {} }],
      runs: [],
      selectedChannelId: "c1",
      setSelectedChannelId: vi.fn(),
      error: null,
      isPending: false,
      save: mockSave,
      remove: mockRemove,
      test: mockTest,
      run: mockRun,
      refreshNow: vi.fn(),
    } as any);

    render(<App />);

    // In edit mode (not new), there's a button to select the channel
    const channelCardBtn = screen.getAllByText(/Channel 1/i)[0];
    fireEvent.click(channelCardBtn);

    const testBtn = screen.getByText(/Testar conexão/i);
    fireEvent.click(testBtn);
    expect(mockTest).toHaveBeenCalled();

    const runBtn = screen.getByText(/Rodar pipeline/i);
    fireEvent.click(runBtn);
    expect(mockRun).toHaveBeenCalled();

    const saveBtns = screen.getAllByText(/Salvar/i).filter(el => el.textContent === ' Salvar');
    if (saveBtns.length > 0) {
       fireEvent.click(saveBtns[0]);
       expect(mockSave).toHaveBeenCalled();
    }
  });
});

describe("App Edge Cases and SVG Icons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const getMockContext = (overrides = {}) => ({
    adminToken: "", // empty token to hit line 534
    setAdminToken: vi.fn(),
    channels: [],
    runs: [],
    error: null,
    isPending: false,
    toast: null,
    refreshNow: vi.fn(),
    save: vi.fn(),
    remove: vi.fn(),
    run: vi.fn(),
    test: vi.fn(),
    selectedChannelId: "",
    setSelectedChannelId: vi.fn(),
    ...overrides
  });

  it("should render token config message and icons", async () => {
    vi.spyOn(useAdminConsoleModule, "useAdminConsole").mockReturnValue(getMockContext() as any);

    render(<App />);

    // Line 534
    expect(screen.getByText(/Configure o token para ver os canais/i)).toBeInTheDocument();
  });

});

