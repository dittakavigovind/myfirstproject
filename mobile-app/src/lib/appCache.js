import api from "@/lib/api";
import { getImageUrl } from "@/lib/utils";

const CACHE_PREFIX = "way2astro_cache_v1_";
const memoryCache = new Map();
const inFlightRequests = new Map();
const preloadedImages = new Set();

const TTL = {
    AUTH_USER: 7 * 24 * 60 * 60 * 1000, // 7 days
    SITE_SETTINGS: 24 * 60 * 60 * 1000, // 24 hours (always revalidated in background)
    ASTROLOGERS: 12 * 60 * 60 * 1000, // 12 hours (always revalidated in background)
    BLOGS: 12 * 60 * 60 * 1000,
    HOROSCOPE: 6 * 60 * 60 * 1000,
    USER_META: 12 * 60 * 60 * 1000,
};

function canUseStorage() {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function getCache(key, maxAgeMs = Infinity) {
    const now = Date.now();
    const memEntry = memoryCache.get(key);
    if (memEntry) {
        if (now - memEntry.ts <= maxAgeMs) {
            return memEntry.data;
        }
        memoryCache.delete(key);
    }

    if (!canUseStorage()) return null;

    try {
        const raw = window.localStorage.getItem(`${CACHE_PREFIX}${key}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.ts !== "number") return null;
        if (now - parsed.ts > maxAgeMs) {
            window.localStorage.removeItem(`${CACHE_PREFIX}${key}`);
            return null;
        }
        memoryCache.set(key, parsed);
        return parsed.data;
    } catch {
        return null;
    }
}

export function setCache(key, data) {
    const entry = { data, ts: Date.now() };
    memoryCache.set(key, entry);

    if (!canUseStorage()) return;
    try {
        window.localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(entry));
    } catch {
        // Ignore storage quota / private mode errors
    }
}

export function removeCache(key) {
    memoryCache.delete(key);
    if (!canUseStorage()) return;
    try {
        window.localStorage.removeItem(`${CACHE_PREFIX}${key}`);
    } catch {
        // Ignore
    }
}

export function clearUserCaches() {
    removeCache("auth_user");
    removeCache("following_ids");
    removeCache("session_counts");
    removeCache("wallet_transactions");
    removeCache("notifications");
    removeCache("chat_history");
}

export function preloadImageUrl(url) {
    if (typeof window === "undefined" || !url) return;
    if (preloadedImages.has(url)) return;
    preloadedImages.add(url);
    try {
        const img = new window.Image();
        img.decoding = "async";
        img.src = url;
    } catch {
        // Ignore
    }
}

function preloadSettingsImages(settings) {
    if (!settings) return;
    const urls = [
        settings.mobilePromoBannerUrl,
        settings.astrologerPromoBannerUrl,
        settings.managerPromoBannerUrl,
        settings.mobileAppIconUrl,
    ].filter(Boolean);

    urls.forEach((rawPath) => {
        preloadImageUrl(getImageUrl(rawPath));
    });
}

function dedupeRequest(key, fetcher) {
    if (inFlightRequests.has(key)) {
        return inFlightRequests.get(key);
    }
    const promise = Promise.resolve()
        .then(fetcher)
        .finally(() => {
            inFlightRequests.delete(key);
        });
    inFlightRequests.set(key, promise);
    return promise;
}

async function silentGetWithRetry(url, { retries = 1 } = {}) {
    return api.get(url, {
        silent: true,
        timeout: 15000,
        retry: retries > 0,
        headers: { "X-Silent-Error": "true" },
    });
}

// --- Auth User Cache ---
export function getCachedAuthUser() {
    return getCache("auth_user", TTL.AUTH_USER);
}

export function setCachedAuthUser(userData) {
    if (!userData) {
        removeCache("auth_user");
        return;
    }
    setCache("auth_user", userData);
}

// --- Public App Config (Version Check) ---
export function getCachedPublicConfig() {
    return getCache("public_config", 5 * 60 * 1000);
}

export function fetchPublicConfig() {
    return dedupeRequest("public_config", async () => {
        try {
            const res = await silentGetWithRetry("/auth/public-config");
            const config = res?.data?.config || null;
            if (config) {
                setCache("public_config", config);
            }
            return config;
        } catch (err) {
            console.warn("Notice: public-config fetch failed:", err?.message || err);
            return null;
        }
    });
}

// --- Site Settings (shared between AppLogo and Home promo banner) ---
export function getCachedSiteSettings() {
    const settings = getCache("site_settings", TTL.SITE_SETTINGS);
    if (settings) {
        preloadSettingsImages(settings);
    }
    return settings;
}

export function fetchSiteSettings() {
    return dedupeRequest("site_settings", async () => {
        try {
            const res = await silentGetWithRetry("/site-settings");
            const settings = res?.data?.settings || null;
            if (settings) {
                setCache("site_settings", settings);
                preloadSettingsImages(settings);
            }
            return settings;
        } catch (err) {
            console.warn("Notice: site-settings fetch failed:", err?.message || err);
            return null;
        }
    });
}

// --- Live Astrologers (shared between Home and Explore) ---
export function getCachedAstrologers() {
    return getCache("astrologers", TTL.ASTROLOGERS);
}

export function fetchAstrologersList() {
    return dedupeRequest("astrologers", async () => {
        try {
            const res = await silentGetWithRetry("/astro/astrologers");
            if (res?.data && Array.isArray(res.data.data)) {
                setCache("astrologers", res.data.data);
                return res.data.data;
            }
            return null;
        } catch (err) {
            console.warn("Notice: astrologers fetch failed:", err?.message || err);
            return null;
        }
    });
}

// --- Daily Horoscope ---
export function getCachedDailyHoroscope() {
    return getCache("daily_horoscope", TTL.HOROSCOPE);
}

export function fetchDailyHoroscope() {
    return dedupeRequest("daily_horoscope", async () => {
        try {
            const res = await silentGetWithRetry("/horoscope-manager/daily");
            if (res?.data && "data" in res.data) {
                if (res.data.data) {
                    setCache("daily_horoscope", res.data.data);
                }
                return res.data.data;
            }
            return null;
        } catch (err) {
            console.warn("Notice: daily horoscope fetch failed:", err?.message || err);
            return null;
        }
    });
}

// --- Home Blogs ---
export function getCachedHomeBlogs() {
    return getCache("home_blogs", TTL.BLOGS);
}

export function fetchHomeBlogs() {
    return dedupeRequest("home_blogs", async () => {
        try {
            const res = await silentGetWithRetry("/blog/posts?limit=5&summary=true");
            if (res?.data && Array.isArray(res.data.data)) {
                setCache("home_blogs", res.data.data);
                return res.data.data;
            }
            return null;
        } catch (err) {
            console.warn("Notice: home blogs fetch failed:", err?.message || err);
            return null;
        }
    });
}

// --- User-Scoped Following IDs & Session Counts ---
export function getCachedFollowingIds(userId) {
    if (!userId) return null;
    const entry = getCache("following_ids", TTL.USER_META);
    return entry && entry.userId === userId ? entry.ids : null;
}

export function fetchFollowingIds(userId) {
    if (!userId) return Promise.resolve(null);
    return dedupeRequest(`following_${userId}`, async () => {
        try {
            const res = await silentGetWithRetry("/users/following", { retries: 0 });
            if (res?.data?.success && Array.isArray(res.data.following)) {
                const ids = res.data.following.map((a) => a._id || a.id);
                setCache("following_ids", { userId, ids });
                return ids;
            }
            return null;
        } catch (err) {
            console.warn("Notice: following fetch failed:", err?.message || err);
            return null;
        }
    });
}

export function getCachedSessionCounts(userId) {
    if (!userId) return null;
    const entry = getCache("session_counts", TTL.USER_META);
    return entry && entry.userId === userId ? entry.counts : null;
}

export function getCachedChatHistory(userId) {
    if (!userId) return null;
    const entry = getCache("chat_history", TTL.USER_META);
    return entry && entry.userId === userId ? entry.sessions : null;
}

export function fetchChatHistory(userId) {
    if (!userId) return Promise.resolve(null);
    return dedupeRequest(`chat_history_${userId}`, async () => {
        try {
            const res = await silentGetWithRetry("/chat/history");
            if (res?.data?.success && Array.isArray(res.data.sessions)) {
                setCache("chat_history", { userId, sessions: res.data.sessions });
                const counts = {};
                res.data.sessions.forEach((session) => {
                    const astroId = session.astrologerId?._id || session.astrologerId;
                    if (astroId) {
                        counts[astroId] = (counts[astroId] || 0) + 1;
                    }
                });
                setCache("session_counts", { userId, counts });
                return res.data.sessions;
            }
            return null;
        } catch (err) {
            console.warn("Notice: chat history fetch failed:", err?.message || err);
            return null;
        }
    });
}

export function fetchSessionCounts(userId) {
    if (!userId) return Promise.resolve(null);
    return fetchChatHistory(userId).then((sessions) => {
        if (!Array.isArray(sessions)) return null;
        const counts = {};
        sessions.forEach((session) => {
            const astroId = session.astrologerId?._id || session.astrologerId;
            if (astroId) {
                counts[astroId] = (counts[astroId] || 0) + 1;
            }
        });
        return counts;
    });
}

// --- Wallet Plans & Transactions ---
export function getCachedWalletPlans() {
    return getCache("wallet_plans", TTL.SITE_SETTINGS);
}

export function fetchWalletPlans() {
    return dedupeRequest("wallet_plans", async () => {
        try {
            const res = await silentGetWithRetry("/wallet/plans");
            if (res?.data?.success) {
                const payload = {
                    plans: res.data.data || [],
                    gst: res.data.gst || null,
                };
                setCache("wallet_plans", payload);
                return payload;
            }
            return null;
        } catch (err) {
            console.warn("Notice: wallet plans fetch failed:", err?.message || err);
            return null;
        }
    });
}

export function getCachedWalletTransactions(userId) {
    if (!userId) return null;
    const entry = getCache("wallet_transactions", TTL.USER_META);
    return entry && entry.userId === userId ? entry.transactions : null;
}

export function fetchWalletTransactions(userId) {
    if (!userId) return Promise.resolve(null);
    return dedupeRequest(`wallet_transactions_${userId}`, async () => {
        try {
            const res = await silentGetWithRetry("/wallet/transactions");
            if (res?.data?.success && Array.isArray(res.data.transactions)) {
                setCache("wallet_transactions", { userId, transactions: res.data.transactions });
                return res.data.transactions;
            }
            return null;
        } catch (err) {
            console.warn("Notice: wallet transactions fetch failed:", err?.message || err);
            return null;
        }
    });
}

// --- Notifications ---
export function getCachedNotifications(userId) {
    if (!userId) return null;
    const entry = getCache("notifications", TTL.USER_META);
    return entry && entry.userId === userId ? entry : null;
}

export function setCachedNotifications(userId, notifications, unreadCount) {
    if (!userId || !Array.isArray(notifications)) return;
    setCache("notifications", {
        userId,
        notifications,
        unreadCount: typeof unreadCount === "number" ? unreadCount : 0,
    });
}

export function fetchMyNotifications(userId) {
    if (!userId) return Promise.resolve(null);
    return dedupeRequest(`notifications_${userId}`, async () => {
        try {
            const res = await silentGetWithRetry("/notifications/my");
            if (res?.data?.success) {
                const notifications = res.data.notifications || [];
                const unreadCount = res.data.unreadCount || 0;
                setCachedNotifications(userId, notifications, unreadCount);
                return { notifications, unreadCount };
            }
            return null;
        } catch (err) {
            console.warn("Notice: notifications fetch failed:", err?.message || err);
            return null;
        }
    });
}

/**
 * Warm public Home/Explore caches as early as possible (e.g. during auth check)
 * so first-time or returning users don't wait in a sequential waterfall.
 */
export function prefetchDashboardEssentials() {
    fetchSiteSettings().catch(() => {});
    fetchAstrologersList().catch(() => {});
}
