export type StorageDriver = 'cloudinary' | 'r2';
/** photo = an image set (thumb, medium, full); evidence = a private image or PDF; video = the public mp4; video-source = the private raw upload. */
export type ObjectKind = 'photo' | 'evidence' | 'video' | 'video-source';
export type Visibility = 'public' | 'restricted';

export interface ObjectRef {
  driver: StorageDriver;
  /** Cloudinary public id, or the R2 key (the folder key for a photo, whose variants sit below it). */
  key: string;
  kind: ObjectKind;
  visibility: Visibility;
  /** Needed to rebuild a Cloudinary download URL; read it from the files row. */
  format?: string;
}

export interface StoredObject extends ObjectRef {
  mimeType: string;
  format: string;
  bytes: number;
  width: number | null;
  height: number | null;
}

export interface PutInput {
  key: string;
  kind: ObjectKind;
  visibility: Visibility;
  body: Buffer | { filePath: string };
  mimeType: string;
  filename: string;
}

export interface UploadTicket {
  method: 'PUT' | 'POST';
  url: string;
  /** Headers the client sends with a PUT. */
  headers?: Record<string, string>;
  /** Form fields a client sends with a POST, before the file field. */
  fields?: Record<string, string | number>;
  expiresAt: Date;
  maxBytes: number;
}

export interface PresignInput {
  key: string;
  kind: ObjectKind;
  visibility: Visibility;
  mimeType: string;
  maxBytes: number;
  ttlSeconds: number;
}

export interface HeadResult {
  bytes: number;
  mimeType: string | null;
  /** Only a provider that reads the file itself (Cloudinary) knows these. */
  format?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
}

export interface ImageUrls {
  thumb: string;
  medium: string;
  full: string;
}

export interface StorageProvider {
  readonly driver: StorageDriver;
  /** managed: the provider transcodes on delivery (Cloudinary); self: our process-videos job does. */
  readonly videoMode: 'managed' | 'self';
  keyPrefix(): string;
  put(input: PutInput): Promise<StoredObject>;
  /** Idempotent: a missing object is success. Removes every variant, then purges the CDN (r2). */
  delete(ref: ObjectRef): Promise<void>;
  imageUrls(ref: ObjectRef): ImageUrls;
  /** Public video file. */
  mediaUrl(ref: ObjectRef): string;
  /** A poster derived from the video itself (managed mode); null when the poster is a separate image set. */
  videoPosterUrls(ref: ObjectRef): ImageUrls | null;
  signedDownloadUrl(ref: ObjectRef, ttlSeconds: number): Promise<string>;
  presignUpload(input: PresignInput): Promise<UploadTicket>;
  /** null when the object does not exist (yet). */
  head(ref: ObjectRef): Promise<HeadResult | null>;
  /** Inclusive byte range, for the magic-byte check after a direct upload. */
  readRange(ref: ObjectRef, from: number, to: number): Promise<Buffer>;
  download(ref: ObjectRef, destPath: string): Promise<void>;
}

/** The `files.resource_type` of an object: Cloudinary's vocabulary, kept for every driver. */
export function resourceTypeOf(kind: ObjectKind, mimeType: string): 'image' | 'raw' | 'video' {
  if (kind === 'video' || kind === 'video-source') return 'video';
  return kind === 'evidence' && mimeType === 'application/pdf' ? 'raw' : 'image';
}
