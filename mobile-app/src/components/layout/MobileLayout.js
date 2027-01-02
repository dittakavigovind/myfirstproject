"use client";

import ModernHeader from "./ModernHeader";
import BottomNav from "./BottomNav";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import VersionCheckOverlay from "./VersionCheckOverlay";
import PullToRefresh from "../PullToRefresh";
import { resolveDeepLinkTarget } from "@/lib/deepLink";

export default function MobileLayout({ children }) {
    const pathname = usePathname();
    const router = useRouter();
    const [refreshKey, setRefreshKey] = useState(0);

    const handleRefresh = async () => {
        setRefreshKey(prev => prev + 1);
        // Add a small delay for the animation
        await new Promise(r => setTimeout(r, 800));
    };

    const isProfile = pathname === "/astrologer";
    const isSpecialPage = pathname === "/auth" || pathname.startsWith("/chat/") || pathname.startsWith("/call/");

    // Always reset scroll to top whenever pathname changes
    useEffect(() => {
        const resetScroll = () => {
            const container = document.getElementById("main-scroll-container");
            if (container) {
                container.scrollTop = 0;
            }
            window.scrollTo(0, 0);
            if (document.documentElement) document.documentElement.scrollTop = 0;
            if (document.body) document.body.scrollTop = 0;
        };

        resetScroll();
        const rAF = requestAnimationFrame(resetScroll);
        const timer = setTimeout(resetScroll, 60);

        return () => {
            cancelAnimationFrame(rAF);
            clearTimeout(timer);
        };
    }, [pathname]);

    // Configure Android / iOS status bar icons to always be bright white
    useEffect(() => {
        const setupStatusBar = async () => {
            if (typeof window !== "undefined" && window.Capacitor && window.Capacitor.isNativePlatform()) {
                try {
                    const { StatusBar, Style } = await import("@capacitor/status-bar");
                    await StatusBar.setStyle({ style: Style.Dark }); // Style.Dark sets light/white text & icons on dark background
                    await StatusBar.setBackgroundColor({ color: "#050716" });
                    await StatusBar.show();
                } catch (e) {
                    console.error("Status bar configuration error:", e);
                }
            }
        };
        setupStatusBar();
    }, []);

    // Handle Hardware Back Button & Deep Links (Android App Links / iOS Universal Links) in Capacitor
    useEffect(() => {
        let backListener = null;
        let urlListener = null;
        let isActive = true;

        const navigateFromDeepLink = (url) => {
            const target = resolveDeepLinkTarget(url);
            if (!target) return;
            const currentFull = `${window.location.pathname}${window.location.search}`;
            if (target !== currentFull) {
                router.push(target);
            }
        };

        const setupAppListeners = async () => {
            if (typeof window !== "undefined" && window.Capacitor) {
                try {
                    const { App } = await import("@capacitor/app");
                    if (!isActive) return;

                    backListener = await App.addListener("backButton", () => {
                        // Define which paths should exit the app when back is pressed
                        const exitPaths = ["/", "/auth", "/explore", "/wallet", "/profile"];

                        // Use window.location.pathname to get the current actual path,
                        // as Next's usePathname in useEffect closure might be stale
                        const currentPath = window.location.pathname;

                        if (exitPaths.includes(currentPath)) {
                            App.exitApp();
                        } else {
                            router.back();
                        }
                    });

                    urlListener = await App.addListener("appUrlOpen", (event) => {
                        navigateFromDeepLink(event?.url);
                    });

                    // Handle cold start when launched directly from a WhatsApp / browser link
                    if (typeof window !== "undefined" && !window.__way2astroLaunchUrlHandled) {
                        window.__way2astroLaunchUrlHandled = true;
                        const launch = await App.getLaunchUrl();
                        if (launch?.url) {
                            navigateFromDeepLink(launch.url);
                        }
                    }
                } catch (e) {
                    console.error("Failed to setup capacitor app listeners:", e);
                }
            }
        };

        setupAppListeners();

        return () => {
            isActive = false;
            if (backListener && typeof backListener.remove === "function") {
                backListener.remove();
            }
            if (urlListener && typeof urlListener.remove === "function") {
                urlListener.remove();
            }
        };
    }, [router]);

    return (
        <div 
            className={`relative h-full flex flex-col max-w-md mx-auto overflow-hidden shadow-2xl shadow-electric-violet/5`}
            style={{ paddingTop: isProfile || isSpecialPage ? 'var(--safe-area-inset-top)' : 'calc(var(--safe-area-inset-top) + 4.5rem)' }}
        >
            <div className="fixed top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-electric-violet/20 blur-[100px] pointer-events-none" />
            <div className="fixed bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-solar-gold/10 blur-[100px] pointer-events-none" />

            <VersionCheckOverlay />

            {!isSpecialPage && !isProfile && <ModernHeader />}

            <main 
                className={`relative z-10 flex-1 overflow-hidden ${isSpecialPage ? '' : isProfile ? 'px-4' : 'px-4 pb-24'}`}
            >
                {isSpecialPage ? (
                    <div className="h-full">
                        {children}
                    </div>
                ) : (
                    <PullToRefresh onRefresh={handleRefresh}>
                        <div key={refreshKey} className="h-full">
                            {children}
                        </div>
                    </PullToRefresh>
                )}
            </main>

            {!isSpecialPage && !isProfile && <BottomNav />}
        </div>
    );
}
