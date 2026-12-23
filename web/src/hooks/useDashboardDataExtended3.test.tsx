import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDashboardData } from './useDashboardData';
import * as api from '../api';

vi.mock('../api');

/** The first token's request answers late, after the token changed and the second request answered. */
function raceOldTokenAgainstNew(lateAnswer: (resolve: (v: unknown) => void, reject: (e: Error) => void) => void) {
  let answerOld = () => {};
  vi.mocked(api.fetchDashboardData).mockImplementation((token: string) => token === 'old'
    ? new Promise((resolve, reject) => { answerOld = () => lateAnswer(resolve, reject); }) as never
    : Promise.resolve({ generatedAt: 'new', channels: [] } as never));
  const hook = renderHook(({ token }) => useDashboardData(token), { initialProps: { token: 'old' } });
  return { ...hook, answerOld: () => answerOld() };
}

describe('useDashboardData extended 3', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ignores a late success from the previous token', async () => {
    const { result, rerender, answerOld } = raceOldTokenAgainstNew((resolve) => resolve({ generatedAt: 'old', channels: [] }));
    rerender({ token: 'new' });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.data?.generatedAt).toBe('new');

    await act(async () => { answerOld(); await Promise.resolve(); await Promise.resolve(); });
    expect(result.current.data?.generatedAt).toBe('new');
  });

  it('ignores a late error from the previous token', async () => {
    const { result, rerender, answerOld } = raceOldTokenAgainstNew((_resolve, reject) => reject(new Error('old failed')));
    rerender({ token: 'new' });
    await act(async () => { await Promise.resolve(); });

    await act(async () => { answerOld(); await Promise.resolve(); await Promise.resolve(); });
    expect(result.current.error).toBeNull();
    expect(result.current.data?.generatedAt).toBe('new');
  });
});
