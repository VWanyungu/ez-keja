import { describe, expect, it } from 'vitest';
import { stripPhotoMetadata } from './photo';

describe('stripPhotoMetadata', () => {
  it('hands the file back unchanged where the browser cannot re-draw it', async () => {
    const file = new File(['x'], 'visit.png', { type: 'image/png' });
    expect(await stripPhotoMetadata(file)).toBe(file);
  });
});
