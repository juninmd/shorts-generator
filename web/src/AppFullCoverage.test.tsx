import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, beforeEach, expect } from "vitest";
import App from "./App";
import * as UseAdminConsoleModule from "./hooks/useAdminConsole";
import * as api from "./api";
vi.mock('./api');

describe("AppFullCoverage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles empty channel lists when token provided with quiz channelType", async () => {
    const mockSave = vi.fn();
    const mockRun = vi.fn();
    const mockRemove = vi.fn();
    const mockRefresh = vi.fn();

    vi.spyOn(UseAdminConsoleModule, "useAdminConsole").mockReturnValue({
      adminToken: "tok",
      setAdminToken: vi.fn(),
      channels: [],
      runs: [],
      selectedChannelId: "",
      setSelectedChannelId: vi.fn(),
      error: null,
      isPending: false,
      save: mockSave,
      remove: mockRemove,
      test: vi.fn(),
      run: mockRun,
      refreshNow: mockRefresh,
    } as any);

    render(<App />);

    // Refresh button
    const refreshBtn = screen.getByRole("button", { name: "Atualizar canais" }).closest('button');
    if (refreshBtn && refreshBtn.innerHTML.includes('polyline')) { // Zap icon usually has polygon, refresh has arrow? Let's click all small buttons
        const allBtns = screen.getAllByRole("button");
        for (const b of allBtns) {
            if (b.getAttribute('aria-label') === 'Atualizar canais') fireEvent.click(b);
        }
    }

    // Click New Channel
    const newChannelBtn = screen.getAllByText(/Novo canal/i)[0];
    fireEvent.click(newChannelBtn.closest('button') || newChannelBtn);

    // Choose Quiz
    const quizCards = screen.getAllByText(/Quiz/i).filter(el => el.closest('.flow-card'));
    if (quizCards.length > 0) {
      fireEvent.click(quizCards[0].closest('.flow-card')!);
    } else {
      const quizBtn = screen.getAllByText(/Quiz/i)[0].closest('button');
      if (quizBtn) fireEvent.click(quizBtn);
    }

    // Test clicking Cortes back to trigger isQuiz=false code path
    const cortesCards = screen.getAllByText(/Cortes/i).filter(el => el.closest('.flow-card'));
    if (cortesCards.length > 0) {
        fireEvent.click(cortesCards[0].closest('.flow-card')!);
    }
    fireEvent.click(quizCards[0].closest('.flow-card')!);

    // Next step (to identity)
    const nextBtn1 = screen.getAllByText(/Próximo/i)[0];
    fireEvent.click(nextBtn1);

    // Fill required Identity fields to allow Next
    const idInput = screen.getAllByPlaceholderText(/meu-canal-01/i)[0];
    fireEvent.change(idInput, { target: { value: 'c2' } });

    // Next Step (to pipeline)
    const nextBtn2 = screen.getAllByText(/Próximo/i)[0];
    fireEvent.click(nextBtn2);

    // Next Step (to publish)
    const nextBtn3 = screen.getAllByText(/Próximo/i)[0];
    fireEvent.click(nextBtn3);

    // Save
    const saveBtn = screen.getAllByText(/Salvar/i)[0];
    fireEvent.click(saveBtn.closest('button') || saveBtn);
    expect(mockSave).toHaveBeenCalled();
  });

  it("covers missing lines in layout rendering", async () => {
     vi.spyOn(UseAdminConsoleModule, "useAdminConsole").mockReturnValue({
      adminToken: "tok",
      setAdminToken: vi.fn(),
      channels: [],
      runs: [],
      selectedChannelId: "",
      setSelectedChannelId: vi.fn(),
      error: "Some API error",
      isPending: false,
      save: vi.fn(),
      remove: vi.fn(),
      test: vi.fn(),
      run: vi.fn(),
      refreshNow: vi.fn(),
    } as any);

    render(<App />);
    const errors = screen.getAllByText(/Some API error/i);
    expect(errors.length).toBeGreaterThan(0);

    // Find dismiss by class since it's a div
    const toast = errors[0].closest('.toast') || errors[0].parentElement;
    if (toast) {
       const dismissBtn = toast.querySelector('div[style*="cursor: pointer"]') || Array.from(toast.children).find(el => el.textContent === '✕');
       if (dismissBtn) {
         fireEvent.click(dismissBtn);
       }
    }
  });

});
