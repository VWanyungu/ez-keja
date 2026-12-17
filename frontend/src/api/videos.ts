import type { CreateVideoInput, CreateVideoResult, ManagedVideo, UploadTicket, VideoTour } from '@/types/videos';
import { api } from './client';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

/** Public: ready tours only, no login needed. */
export const listVideoTours = (buildingId: string) => api<VideoTour[]>(`/buildings/${buildingId}/video-tours`);

/** Agents, Admins and the building's landlord: every status, with `failReason`. */
export const listManagedVideos = (buildingId: string) => api<ManagedVideo[]>(`/buildings/${buildingId}/videos`);

export const createVideo = (buildingId: string, input: CreateVideoInput) =>
  api<CreateVideoResult>(`/buildings/${buildingId}/videos`, json('POST', input));

/** Tells the API the bytes are in storage; it checks them, then processes (202 `processing`, or `ready` in dev). */
export const completeVideo = (videoId: string) => api<ManagedVideo>(`/videos/${videoId}/complete`, json('POST'));

export const removeVideo = (videoId: string, reason: string) => api<{ id: string; removedAt: string }>(`/videos/${videoId}`, json('DELETE', { reason }));

/**
 * Sends the file straight to storage with the ticket's method, headers or form fields, reporting progress (0 to 1).
 * An exception to "all HTTP through api()": that client only talks to our API, and the bytes must not pass through it
 * (design 04, 2.1). XHR rather than fetch because fetch has no upload progress. Aborting rejects with an AbortError.
 */
export function putToTicket(ticket: UploadTicket, file: File, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Upload cancelled', 'AbortError'));
    const xhr = new XMLHttpRequest();
    xhr.open(ticket.method, ticket.url);
    for (const [name, value] of Object.entries(ticket.headers ?? {})) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Upload failed'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });

    if (ticket.method === 'POST') {
      const form = new FormData();
      for (const [name, value] of Object.entries(ticket.fields ?? {})) form.append(name, String(value));
      form.append('file', file); // storage providers expect the file field last
      xhr.send(form);
    } else {
      xhr.send(file);
    }
  });
}
