"use client";

import { useEffect, useState } from 'react';
import { User as UserIcon } from 'lucide-react';
import { resolveImageUrl } from '@/lib/urlHelper';

/**
 * Renders a user's avatar image with automatic URL resolution and
 * fallback to the uppercase first letter of the user's name when no
 * custom image is set or when the image fails to load.
 */
export default function UserAvatar({
    src,
    name,
    alt,
    className = 'w-full h-full object-cover',
    fallbackClassName = 'w-full h-full flex items-center justify-center font-bold',
    iconSize = 24
}) {
    const resolvedSrc = resolveImageUrl(src);
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        setImgError(false);
    }, [resolvedSrc]);

    if (resolvedSrc && !imgError) {
        return (
            <img
                src={resolvedSrc}
                alt={alt || name || 'Profile'}
                onError={() => setImgError(true)}
                className={className}
            />
        );
    }

    const initial = typeof name === 'string' ? name.trim().charAt(0).toUpperCase() : '';

    return (
        <div className={fallbackClassName}>
            {initial || <UserIcon size={iconSize} />}
        </div>
    );
}
