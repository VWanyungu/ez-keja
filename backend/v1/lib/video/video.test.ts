import { describe, expect, it } from 'bun:test';
import { parseProbe, transcodeArgs } from './ffmpeg.js';
import { storageCaps, videoLimits } from './limits.js';
import { sniffVideo } from './mp4.js';

const ftyp = (brand: string) => Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from(`ftyp${brand}`), Buffer.alloc(20)]);

describe('sniffVideo', () => {
  it('accepts mp4 and quicktime brands', () => {
    expect(sniffVideo(ftyp('isom'))).toBe('video/mp4');
    expect(sniffVideo(ftyp('mp42'))).toBe('video/mp4');
    expect(sniffVideo(ftyp('qt  '))).toBe('video/quicktime');
  });
  it('rejects anything else, including other media and short input', () => {
    expect(sniffVideo(ftyp('heic'))).toBeNull();
    expect(sniffVideo(Buffer.from('RIFF....AVI LIST'))).toBeNull();
    expect(sniffVideo(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(sniffVideo(Buffer.alloc(4))).toBeNull();
  });
});

describe('parseProbe', () => {
  const canned = JSON.stringify({
    streams: [{ codec_type: 'audio', codec_name: 'aac' }, { codec_type: 'video', codec_name: 'hevc', width: 1080, height: 1920 }],
    format: { duration: '61.2', tags: { creation_time: '2026-12-12T08:30:00.000000Z' } },
  });
  it('reads duration (rounded up), size, codec and creation time', () => {
    expect(parseProbe(canned)).toEqual({ durationSeconds: 62, width: 1080, height: 1920, videoCodec: 'hevc', recordedAt: new Date('2026-12-12T08:30:00Z') });
  });
  it('is null without a video stream, a duration or valid JSON', () => {
    expect(parseProbe(JSON.stringify({ streams: [{ codec_type: 'audio' }], format: { duration: '3' } }))).toBeNull();
    expect(parseProbe(JSON.stringify({ streams: [{ codec_type: 'video' }], format: {} }))).toBeNull();
    expect(parseProbe('not json')).toBeNull();
  });
});

describe('limits', () => {
  it('defaults to 100 MB, 120 s, 5 and reads valid overrides only', () => {
    expect(videoLimits({})).toEqual({ maxBytes: 104857600, maxSeconds: 120, maxPerBuilding: 5 });
    expect(videoLimits({ VIDEO_MAX_SECONDS: '60', VIDEO_MAX_BYTES: 'abc', VIDEO_MAX_PER_BUILDING: '0' })).toEqual({ maxBytes: 104857600, maxSeconds: 60, maxPerBuilding: 5 });
  });
  it('stops new videos 5 GB above the soft cap', () => {
    expect(storageCaps({})).toEqual({ softBytes: 35 * 1024 ** 3, hardBytes: 40 * 1024 ** 3 });
  });
  it('the transcode drops metadata and enables faststart', () => {
    const args = transcodeArgs('in', 'out');
    expect(args.join(' ')).toContain('-map_metadata -1');
    expect(args.join(' ')).toContain('-movflags +faststart');
  });
});
