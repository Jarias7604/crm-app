import React, { useEffect, useState } from 'react';
import { Film, ImageOff, Play } from 'lucide-react';
import {
    buildVideoPreviewSrc,
    isSocialReelMedia,
    isSocialVideoMedia,
} from '../../lib/socialMediaUtils';

export type SocialThumbnailSize = 'card' | 'hourly' | 'list' | 'deleted';

interface SocialMediaThumbnailProps {
    contentUrl?: string | null;
    thumbnailUrl?: string | null;
    contentType?: string | null;
    size: SocialThumbnailSize;
    alt?: string;
    className?: string;
}

const SIZE_CONTAINER_CLASS: Record<SocialThumbnailSize, string> = {
    card: 'w-full h-32 rounded-lg',
    hourly: 'w-9 h-9 rounded-md shrink-0',
    list: 'w-12 h-12 rounded-lg shrink-0',
    deleted: 'w-11 h-11 rounded-lg shrink-0',
};

export const SocialMediaThumbnail: React.FC<SocialMediaThumbnailProps> = ({
    contentUrl,
    thumbnailUrl,
    contentType,
    size,
    alt = '',
    className = '',
}) => {
    const isVideo = isSocialVideoMedia(contentType, contentUrl);
    const isReel = isSocialReelMedia(contentType);
    const [thumbFailed, setThumbFailed] = useState(false);
    const [videoFailed, setVideoFailed] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);

    useEffect(() => {
        setThumbFailed(false);
    }, [thumbnailUrl]);

    useEffect(() => {
        setVideoFailed(false);
        setImgFailed(false);
    }, [contentUrl]);

    const cleanThumb = typeof thumbnailUrl === 'string' && thumbnailUrl.trim() ? thumbnailUrl.trim() : null;
    const cleanMedia = typeof contentUrl === 'string' && contentUrl.trim() ? contentUrl.trim() : null;
    // Vertical Reel covers (9:16) carry their title in the lower half; on calendar
    // cards show the whole cover instead of cropping it to the top square.
    const showFullReelCover = size === 'card' && isReel && !!cleanThumb && !thumbFailed;
    const sizeCls = showFullReelCover ? 'w-full aspect-[9/16] rounded-lg' : SIZE_CONTAINER_CLASS[size];
    const containerCls = `relative overflow-hidden bg-slate-900/95 border border-slate-200/80 select-none ${sizeCls} ${className}`;

    if (!cleanMedia && !cleanThumb) return null;

    const showVideoBadge = isVideo;
    const isCompact = size !== 'card';

    return (
        <div className={containerCls} data-testid={`social-media-thumb-${size}`}>
            {cleanThumb && !thumbFailed ? (
                <img
                    src={cleanThumb}
                    alt={alt}
                    loading="lazy"
                    onError={() => setThumbFailed(true)}
                    className={showFullReelCover ? 'w-full h-full object-contain' : 'w-full h-full object-cover object-top'}
                />
            ) : isVideo && cleanMedia && !videoFailed ? (
                <video
                    src={buildVideoPreviewSrc(cleanMedia, 0.5)}
                    preload="metadata"
                    muted
                    playsInline
                    onError={() => setVideoFailed(true)}
                    className="w-full h-full object-cover object-top bg-slate-950 pointer-events-none"
                />
            ) : !isVideo && cleanMedia && !imgFailed ? (
                <img
                    src={cleanMedia}
                    alt={alt}
                    loading="lazy"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover object-top bg-slate-100"
                />
            ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#0B1E38] via-[#102A4C] to-[#1E3A5F] flex flex-col items-center justify-center text-white/85 gap-1 p-1">
                    {isVideo ? (
                        <>
                            <Film className={isCompact ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
                            {!isCompact && (
                                <span className="text-[10px] font-semibold tracking-wide uppercase">
                                    {isReel ? 'Reel · Video' : 'Video'}
                                </span>
                            )}
                        </>
                    ) : (
                        <>
                            <ImageOff className={isCompact ? 'w-3.5 h-3.5 text-slate-300' : 'w-5 h-5 text-slate-300'} />
                            {!isCompact && (
                                <span className="text-[10px] font-medium text-slate-300">
                                    Sin vista previa
                                </span>
                            )}
                        </>
                    )}
                </div>
            )}

            {showVideoBadge && (
                isCompact ? (
                    <span
                        className="absolute inset-0 flex items-center justify-center bg-slate-950/20 pointer-events-none"
                        title={isReel ? 'Reel (Video vertical)' : 'Video'}
                    >
                        <span className="w-5 h-5 rounded-full bg-slate-950/75 text-white flex items-center justify-center shadow-xs backdrop-blur-[1px]">
                            <Play className="w-2.5 h-2.5 fill-white ml-0.5" />
                        </span>
                    </span>
                ) : (
                    <>
                        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-slate-950/70 via-slate-950/20 to-transparent pointer-events-none" />
                        <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950/75 text-white text-[9.5px] font-bold tracking-wide uppercase backdrop-blur-xs shadow-2xs pointer-events-none">
                            <Play className="w-2.5 h-2.5 fill-white" />
                            {isReel ? 'Reel' : 'Video'}
                        </span>
                    </>
                )
            )}
        </div>
    );
};
