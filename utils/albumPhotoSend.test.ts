import { describe, expect, it } from 'vitest';
import { limitAlbumPhotos, MAX_ALBUM_PHOTOS } from './albumPhotoSend';

describe('album photo selection', () => {
    it('limits a selection to ten files and reports truncation', () => {
        const files = Array.from({ length: MAX_ALBUM_PHOTOS + 2 }, (_, index) => new File(['x'], `photo-${index}.jpg`, { type: 'image/jpeg' }));
        const result = limitAlbumPhotos(files);
        expect(result.files).toHaveLength(MAX_ALBUM_PHOTOS);
        expect(result.files[0].name).toBe('photo-0.jpg');
        expect(result.truncated).toBe(true);
    });

    it('keeps short selections unchanged', () => {
        const files = [new File(['x'], 'one.jpg', { type: 'image/jpeg' })];
        expect(limitAlbumPhotos(files)).toEqual({ files, truncated: false });
    });
});
