import { describe, expect, it } from 'vitest';
import { checkDuration, checkFile, formatDuration, formatFilmed, VIDEO_MAX_BYTES, videoContentType } from './file-checks';
import { toursForUnit } from './tours';
import type { VideoTour } from '@/types/videos';

const file = (name: string, type: string, size = 1000) => ({ name, type, size });

describe('client-side file checks', () => {
  it('accepts mp4 and quicktime, falls back to the extension when the type is empty, refuses the rest', () => {
    expect(checkFile(file('a.mp4', 'video/mp4'))).toBeNull();
    expect(checkFile(file('a.mov', 'video/quicktime'))).toBeNull();
    expect(videoContentType(file('a.MOV', ''))).toBe('video/quicktime');
    expect(checkFile(file('a.avi', 'video/x-msvideo'))).toBe('type');
    expect(checkFile(file('a.mp4', 'application/pdf'))).toBe('type');
    expect(checkFile(file('noext', ''))).toBe('type');
  });

  it('refuses a file over the byte limit and a clip over the length limit, but not one it cannot measure', () => {
    expect(checkFile(file('a.mp4', 'video/mp4', VIDEO_MAX_BYTES))).toBeNull();
    expect(checkFile(file('a.mp4', 'video/mp4', VIDEO_MAX_BYTES + 1))).toBe('size');
    expect(checkDuration(120)).toBeNull();
    expect(checkDuration(120.5)).toBe('duration');
    expect(checkDuration(null)).toBeNull();
  });

  it('formats durations and dates', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(9)).toBe('0:09');
    expect(formatFilmed('2026-12-12T10:00:00.123456Z', 'en')).toBe('12 Dec');
    expect(formatFilmed(null, 'en')).toBe('');
    expect(formatFilmed('nope', 'sw')).toBe('');
  });
});

describe('toursForUnit', () => {
  const tour = (id: string, unitId: string | null): VideoTour => ({ id, title: id, unitId, durationSeconds: 5, recordedAt: null, poster: null, url: `/${id}.mp4` });
  it('puts the unit first, then the building, and drops other units', () => {
    const all = [tour('b1', null), tour('other', 'u2'), tour('u1a', 'u1'), tour('b2', null)];
    expect(toursForUnit(all, 'u1').map((v) => v.id)).toEqual(['u1a', 'b1', 'b2']);
  });
});
