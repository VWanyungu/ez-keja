import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { putToTicket } from './videos';

class FakeXhr {
  static last: FakeXhr;
  headers: Record<string, string> = {};
  upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  status = 200;
  method = '';
  url = '';
  body: unknown;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.onabort?.();
  }
}

const file = new File(['x'], 'tour.mp4', { type: 'video/mp4' });

describe('putToTicket', () => {
  beforeEach(() => vi.stubGlobal('XMLHttpRequest', FakeXhr));
  afterEach(() => vi.unstubAllGlobals());

  it('PUTs the raw file with the ticket headers and reports progress', async () => {
    const progress = vi.fn();
    const done = putToTicket({ method: 'PUT', url: 'https://r2/up', headers: { 'Content-Type': 'video/mp4' } }, file, progress);
    const xhr = FakeXhr.last;
    expect(xhr.method).toBe('PUT');
    expect(xhr.headers).toEqual({ 'Content-Type': 'video/mp4' });
    expect(xhr.body).toBe(file);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    xhr.onload?.();
    await done;
    expect(progress).toHaveBeenCalledWith(0.25);
  });

  it('POSTs a form with the ticket fields first and the file last', async () => {
    const done = putToTicket({ method: 'POST', url: 'https://c/up', fields: { signature: 's', timestamp: 12 } }, file, vi.fn());
    const body = FakeXhr.last.body as FormData;
    expect([...body.keys()]).toEqual(['signature', 'timestamp', 'file']);
    expect(body.get('timestamp')).toBe('12');
    FakeXhr.last.onload?.();
    await done;
  });

  it('rejects on a bad status, and with an AbortError when cancelled', async () => {
    const failed = putToTicket({ method: 'PUT', url: 'u' }, file, vi.fn());
    FakeXhr.last.status = 403;
    FakeXhr.last.onload?.();
    await expect(failed).rejects.toThrow('403');

    const controller = new AbortController();
    const cancelled = putToTicket({ method: 'PUT', url: 'u' }, file, vi.fn(), controller.signal);
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    await expect(putToTicket({ method: 'PUT', url: 'u' }, file, vi.fn(), controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
