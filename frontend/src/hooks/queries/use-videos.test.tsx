import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { failureOf, useUploadVideo } from './use-videos';

const api = vi.hoisted(() => ({ createVideo: vi.fn(), completeVideo: vi.fn(), removeVideo: vi.fn(), putToTicket: vi.fn(), listManagedVideos: vi.fn(), listVideoTours: vi.fn() }));
vi.mock('@/api/videos', () => api);
vi.mock('@/hooks/use-language', () => ({ useLanguage: () => ({ t: (k: string) => k, language: 'en' }) }));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{children}</QueryClientProvider>
);
const args = { file: new File(['x'], 'a.mp4', { type: 'video/mp4' }), input: { filename: 'a.mp4', contentType: 'video/mp4', sizeBytes: 1, consent: true as const } };
const ticket = { method: 'PUT' as const, url: 'https://r2/up' };

describe('useUploadVideo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.createVideo.mockResolvedValue({ video: { id: 'v1' }, upload: ticket });
    api.completeVideo.mockResolvedValue({ id: 'v1', status: 'processing' });
    api.removeVideo.mockResolvedValue({});
  });

  it('asks for a ticket, sends the bytes, then completes, in that order, ending idle', async () => {
    const order: string[] = [];
    api.createVideo.mockImplementation(async () => (order.push('create'), { video: { id: 'v1' }, upload: ticket }));
    api.putToTicket.mockImplementation(async (_t, _f, onProgress: (n: number) => void) => (order.push('put'), onProgress(0.5)));
    api.completeVideo.mockImplementation(async () => (order.push('complete'), { id: 'v1', status: 'processing' }));
    const { result } = renderHook(() => useUploadVideo('b1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(args);
    });
    expect(order).toEqual(['create', 'put', 'complete']);
    expect(result.current.progress).toBe(0.5);
    expect(result.current.phase).toBe('idle');
    expect(api.removeVideo).not.toHaveBeenCalled();
  });

  it('removes the row it created when the transfer fails, and does not complete', async () => {
    api.putToTicket.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useUploadVideo('b1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(args).catch(() => undefined);
    });
    expect(api.removeVideo).toHaveBeenCalledWith('v1', expect.any(String));
    expect(api.completeVideo).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('leaves the row alone when only "complete" fails', async () => {
    api.putToTicket.mockResolvedValue(undefined);
    api.completeVideo.mockRejectedValue(new ApiError(413, 'too large'));
    const { result } = renderHook(() => useUploadVideo('b1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(args).catch(() => undefined);
    });
    expect(api.removeVideo).not.toHaveBeenCalled();
  });
});

describe('failureOf', () => {
  it('tells a paused-uploads answer, a type refusal and a transfer failure apart', () => {
    expect(failureOf(new ApiError(503, 'x'))).toBe('budget');
    expect(failureOf(new ApiError(415, 'x'))).toBe('type');
    expect(failureOf(new ApiError(409, 'x'))).toBe('other');
    expect(failureOf(new Error('net'))).toBe('transfer');
  });
});
