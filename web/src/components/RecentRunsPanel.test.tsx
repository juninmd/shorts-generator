import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RecentRunsPanel } from './RecentRunsPanel';
import type { AdminChannelBundle, AdminRunRecord } from '../types';

const channels = [
  { channel: { id: 'c1', name: 'Canal Um' } },
  { channel: { id: 'c2', name: 'Canal Dois' } },
] as unknown as AdminChannelBundle[];
const run = { id: 'r1', channelId: 'c1', status: 'completed', progress: { message: 'pronto' }, errorMessage: null, createdAt: '2026-12-23T10:00:00Z' } as unknown as AdminRunRecord;

describe('RecentRunsPanel', () => {
  it('mostra o vazio quando não há execução', () => {
    render(<RecentRunsPanel runs={[]} channels={channels} selectedChannelId="" onSelectChannel={() => undefined} />);
    expect(screen.getByText('Nenhuma execução ainda.')).toBeTruthy();
  });

  it('lista as execuções e filtra por canal', () => {
    const onSelect = vi.fn();
    render(<RecentRunsPanel runs={[run]} channels={channels} selectedChannelId="" onSelectChannel={onSelect} />);
    expect(screen.queryByText('Nenhuma execução ainda.')).toBeNull();
    fireEvent.change(screen.getByLabelText('Filtrar runs por canal'), { target: { value: 'c2' } });
    expect(onSelect).toHaveBeenCalledWith('c2');
  });
});
