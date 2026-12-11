"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { getCachedPublicConfig, fetchPublicConfig } from "@/lib/appCache";

const compareVersions = (v1, v2) => {
    const p1 = v1.split('.').map(str => parseInt(str, 10));
    const p2 = v2.split('.').map(str => parseInt(str, 10));
    for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
        const num1 = isNaN(p1[i]) ? 0 : p1[i];
        const num2 = isNaN(p2[i]) ? 0 : p2[i];
        if (num1 > num2) return 1;
        if (num1 < num2) return -1;
    }
    return 0;
};

export default function VersionCheckOverlay() {
    const [needsUpdate, setNeedsUpdate] = useState(false);
    const [storeUrl, setStoreUrl] = useState("");

    useEffect(() => {
        let active = true;

        const applyConfig = async (config) => {
            if (!active || !config) return;

            if (config.forceUpdate) {
                setStoreUrl(config.playStoreUrl);
                setNeedsUpdate(true);
                return;
            }

            if (typeof window !== "undefined" && window.Capacitor && window.Capacitor.isNativePlatform()) {
                const { App } = await import("@capacitor/app");
                const info = await App.getInfo();
                const currentVersion = info.version;

                if (config.minimumAppVersion) {
                    const comparison = compareVersions(currentVersion, config.minimumAppVersion);
                    if (comparison < 0) {
                        setStoreUrl(config.playStoreUrl);
                        setNeedsUpdate(true);
                    }
                }
            }
        };

        const cached = getCachedPublicConfig();
        if (cached) {
            applyConfig(cached).catch((err) => console.warn("Version check warning:", err?.message || err));
        }

        // Defer network version check slightly so critical Home data gets full bandwidth on launch
        const timer = setTimeout(async () => {
            try {
                const config = await fetchPublicConfig();
                await applyConfig(config);
            } catch (err) {
                console.warn("Version check warning:", err?.message || err);
            }
        }, 1200);

        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, []);

    if (!needsUpdate) return null;

    const handleUpdateClick = async () => {
        if (storeUrl && window.Capacitor && window.Capacitor.isNativePlatform()) {
            const { App } = await import("@capacitor/app");
            // Native open url logic. If you have @capacitor/browser, you can use Browser.open.
            // But usually just setting window.location.href works for app store links.
            window.location.href = storeUrl;
        } else if (storeUrl) {
             window.open(storeUrl, '_blank');
        }
    };

    return (
        <div className="fixed inset-0 z-[9999] bg-cosmic-indigo/95 backdrop-blur-md flex items-center justify-center p-6">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-sm w-full shadow-2xl text-center relative overflow-hidden">
                <div className="absolute top-0 w-full left-0 h-2 bg-gradient-to-r from-orange-500 to-red-500"></div>
                
                <div className="w-20 h-20 bg-orange-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
                    <AlertTriangle size={40} className="text-orange-500" />
                </div>
                
                <h2 className="text-2xl font-bold text-white mb-3">Update Required</h2>
                <p className="text-slate-400 mb-8 text-sm leading-relaxed">
                    A new version of the app is required to continue. We've added new features and improvements to enhance your experience.
                </p>
                
                <button
                    onClick={handleUpdateClick}
                    className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold py-4 rounded-xl shadow-lg shadow-blue-500/25 active:scale-95 transition-all"
                >
                    Update Now
                </button>
            </div>
        </div>
    );
}
