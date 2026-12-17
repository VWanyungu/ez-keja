import type { PhotoUrls } from '@/types/lister';

export type VideoStatus = 'uploading' | 'processing' | 'ready' | 'failed' | 'removed';

/** One ready tour, as the public `GET /buildings/:id/video-tours` (and the embed in the public pages) returns it. */
export interface VideoTour {
  id: string;
  title: string | null;
  /** The space type (unit) the tour is about; null for a tour of the whole building. */
  unitId: string | null;
  durationSeconds: number;
  /** When it was filmed (from the file); null when the file carries no date. */
  recordedAt: string | null;
  poster: PhotoUrls | null;
  /** Progressive MP4. */
  url: string;
}

/** One row of the uploader's list, `GET /buildings/:id/videos`, in any status. */
export interface ManagedVideo {
  id: string;
  title: string | null;
  spaceTypeId: string | null;
  status: VideoStatus;
  /** Why it is `failed`, as a code (too_large, unsupported_type, too_long, unreadable, transcode_failed, poster_failed, processing_failed), else null. */
  failReason: string | null;
  durationSeconds: number | null;
  recordedAt: string | null;
  sortOrder: number;
  poster: PhotoUrls | null;
  /** Set once ready. */
  url: string | null;
  createdAt: string;
}

/** Where the bytes go: a presigned R2 PUT (`headers`) or a Cloudinary signed form POST (`fields`). */
export interface UploadTicket {
  method: 'PUT' | 'POST';
  url: string;
  headers?: Record<string, string>;
  fields?: Record<string, string | number>;
  expiresAt?: string;
  maxBytes?: number;
}

export interface CreateVideoResult {
  video: ManagedVideo;
  upload: UploadTicket;
}

export interface CreateVideoInput {
  filename: string;
  contentType: string;
  sizeBytes: number;
  title?: string;
  spaceTypeId?: string;
  /** Always true: the landlord permits filming and nobody identifiable is in it. */
  consent: true;
}
