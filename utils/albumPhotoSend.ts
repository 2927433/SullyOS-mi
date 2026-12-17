import { trackEvent } from './analytics';

/** 聊天相册一次最多发送的张数。 */
export const MAX_ALBUM_PHOTOS = 10;

export function limitAlbumPhotos(files: File[]) {
    return {
        files: files.slice(0, MAX_ALBUM_PHOTOS),
        truncated: files.length > MAX_ALBUM_PHOTOS,
    };
}

/** 只记录张数档位，不记录文件名、尺寸或图片内容。 */
export function trackAlbumPhotoSend(count: number) {
    if (!count) return;
    trackEvent('发送相册图片', {
        张数: count === 1 ? '1张' : count <= 4 ? '2到4张' : '5到10张',
    });
}
