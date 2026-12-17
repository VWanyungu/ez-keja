type Env = Record<string, string | undefined>;

export interface VideoLimits {
  maxBytes: number;
  maxSeconds: number;
  maxPerBuilding: number;
}

const whole = (raw: string | undefined, fallback: number): number => {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
};

/** Owner decision 2026-12-17: 100 MB, 120 s, 5 per building (building and unit tours together). */
export function videoLimits(env: Env = process.env): VideoLimits {
  return {
    maxBytes: whole(env.VIDEO_MAX_BYTES, 100 * 1024 * 1024),
    maxSeconds: whole(env.VIDEO_MAX_SECONDS, 120),
    maxPerBuilding: whole(env.VIDEO_MAX_PER_BUILDING, 5),
  };
}

export const VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime'] as const;
export type VideoMime = (typeof VIDEO_MIME_TYPES)[number];

/** The stored-files budget: the Admins are told at the soft cap (default 35 GB), new videos stop 5 GB above it. */
export function storageCaps(env: Env = process.env): { softBytes: number; hardBytes: number } {
  const soft = whole(env.STORAGE_SOFT_CAP_GB, 35);
  return { softBytes: soft * 1024 ** 3, hardBytes: (soft + 5) * 1024 ** 3 };
}
