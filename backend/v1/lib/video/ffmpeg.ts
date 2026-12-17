type Env = Record<string, string | undefined>;

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs a program. Injected into the processing job so tests and CI need no ffmpeg. */
export type Exec = (command: string, args: string[]) => Promise<ExecResult>;

export const execBun: Exec = async (command, args) => {
  const proc = Bun.spawn([command, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { code, stdout, stderr: stderr.slice(-2000) };
};

export const ffmpegBin = (env: Env = process.env) => env.FFMPEG_BIN?.trim() || 'ffmpeg';
export const ffprobeBin = (env: Env = process.env) => env.FFPROBE_BIN?.trim() || 'ffprobe';

export const probeArgs = (file: string) => ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file];

/** 720p H.264 CRF 28, AAC 96k, faststart for progressive playback, all metadata dropped (no geotag, owner decision). */
export const transcodeArgs = (src: string, out: string) => [
  '-y', '-i', src, '-sn', '-map_metadata', '-1',
  '-vf', "scale=-2:'min(720,ih)'",
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out,
];

export const posterArgs = (video: string, out: string, atSeconds: number) => [
  '-y', '-ss', String(atSeconds), '-i', video, '-frames:v', '1', '-q:v', '3', out,
];

export interface ProbeResult {
  durationSeconds: number;
  width: number;
  height: number;
  videoCodec: string;
  recordedAt: Date | null;
}

/** Reads ffprobe's JSON. Returns null when there is no video stream or no usable duration. */
export function parseProbe(stdout: string): ProbeResult | null {
  let json: any;
  try {
    json = JSON.parse(stdout);
  } catch {
    return null;
  }
  const video = (json?.streams ?? []).find((s: any) => s?.codec_type === 'video');
  const duration = Number(json?.format?.duration ?? video?.duration);
  if (!video || !Number.isFinite(duration) || duration <= 0) return null;
  const created = Date.parse(json?.format?.tags?.creation_time ?? video?.tags?.creation_time ?? '');
  return {
    durationSeconds: Math.max(1, Math.ceil(duration)),
    width: Number(video.width) || 0,
    height: Number(video.height) || 0,
    videoCodec: String(video.codec_name ?? ''),
    recordedAt: Number.isFinite(created) ? new Date(created) : null,
  };
}
