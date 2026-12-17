// Limits mirror the backend defaults (VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS, VIDEO_MAX_PER_BUILDING); the server is the real check.
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const VIDEO_MAX_SECONDS = 120;
export const VIDEO_MAX_PER_BUILDING = 5;
export const VIDEO_ACCEPT = 'video/mp4,video/quicktime';

const TYPES = ['video/mp4', 'video/quicktime'];
const BY_EXTENSION: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime' };

export type FileProblem = 'type' | 'size' | 'duration';

/** Some browsers leave `file.type` empty for a .mov, so fall back to the extension. */
export function videoContentType(file: Pick<File, 'type' | 'name'>): string | null {
  if (TYPES.includes(file.type)) return file.type;
  return file.type === '' ? (BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? null) : null;
}

/** Type and size can be told from the File alone; duration needs the metadata (see `readDuration`). */
export function checkFile(file: Pick<File, 'type' | 'name' | 'size'>): FileProblem | null {
  if (!videoContentType(file)) return 'type';
  return file.size > VIDEO_MAX_BYTES ? 'size' : null;
}

export const checkDuration = (seconds: number | null): FileProblem | null => (seconds !== null && seconds > VIDEO_MAX_SECONDS ? 'duration' : null);

/**
 * Reads the length from a detached <video>. Null when the browser cannot read it (an iPhone HEVC .mov on a desktop
 * browser, say): that is not a reason to refuse, the server's ffprobe decides.
 */
export function readDuration(file: File, timeoutMs = 8000): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => {
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}

/** "1:05", "0:09". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "12 Dec" in the UI language; empty when there is no (valid) date. */
export function formatFilmed(iso: string | null, language: 'en' | 'sw'): string {
  if (!iso) return '';
  const date = new Date(iso.replace(/(\.\d{3})\d+/, '$1'));
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(language === 'sw' ? 'sw-KE' : 'en-GB', { day: 'numeric', month: 'short' }).format(date);
}

export const formatMegabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
