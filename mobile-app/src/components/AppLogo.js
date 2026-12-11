"use client";

import { useEffect, useState } from "react";
import { getImageUrl } from "@/lib/utils";
import { getCachedSiteSettings, fetchSiteSettings } from "@/lib/appCache";

const FALLBACK_APP_ICON = "/icons/app-icon.webp";

function resolveIconUrl(settings) {
    return settings?.mobileAppIconUrl ? getImageUrl(settings.mobileAppIconUrl) : null;
}

export default function AppLogo({
    alt = "Way2Astro",
    width,
    height,
    className = "w-full h-full object-cover",
    loading = "eager",
}) {
    const [src, setSrc] = useState(() => resolveIconUrl(getCachedSiteSettings()) || FALLBACK_APP_ICON);

    useEffect(() => {
        let active = true;
        fetchSiteSettings()
            .then((settings) => {
                const liveUrl = resolveIconUrl(settings);
                if (active && liveUrl) {
                    setSrc(liveUrl);
                }
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    return (
        <img
            src={src}
            alt={alt}
            width={width}
            height={height}
            loading={loading}
            className={className}
            onError={() => {
                if (src !== FALLBACK_APP_ICON) {
                    setSrc(FALLBACK_APP_ICON);
                }
            }}
        />
    );
}
