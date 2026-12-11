"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Preferences } from "@capacitor/preferences";
import { PushNotifications } from "@capacitor/push-notifications";
import { Capacitor } from "@capacitor/core";
import { useRouter, usePathname } from "next/navigation";
import api, { setApiToken, clearApiToken } from "@/lib/api";
import {
    getCachedAuthUser,
    setCachedAuthUser,
    clearUserCaches,
    prefetchDashboardEssentials,
    setCachedNotifications,
} from "@/lib/appCache";

const AuthContext = createContext();

export function AuthProvider({ children }) {
    const [user, setUserState] = useState(null);
    const [loading, setLoading] = useState(true);
    const router = useRouter();
    const pathname = usePathname();
    const pushInitializedRef = useRef(false);

    const setUser = useCallback((updater) => {
        setUserState((prev) => {
            const next = typeof updater === "function" ? updater(prev) : updater;
            setCachedAuthUser(next);
            return next;
        });
    }, []);

    useEffect(() => {
        checkUser();

        // Listen for unauthorized events global
        const handleUnauthorized = () => {
            logout();
        };

        window.addEventListener("auth-unauthorized", handleUnauthorized);
        return () => window.removeEventListener("auth-unauthorized", handleUnauthorized);
    }, []);

    const checkUser = async () => {
        // Start warming site-settings & astrologers in parallel with auth check
        prefetchDashboardEssentials();

        try {
            const { value: token } = await Preferences.get({ key: "authToken" });

            if (token) {
                setApiToken(token);
                const cachedUser = getCachedAuthUser();
                let unblockedFromCache = false;

                if (cachedUser) {
                    setUserState(cachedUser);
                    setLoading(false);
                    unblockedFromCache = true;
                }

                // Fetch fresh user details from the backend (silently if already unblocked from cache)
                const response = await api.get(
                    "/auth/me",
                    unblockedFromCache
                        ? { headers: { 'X-Silent-Error': 'true' }, silent: true }
                        : undefined
                );

                setUser((prev) => ({
                    ...response.data,
                    unreadNotifications: prev?.unreadNotifications,
                }));

                // Fetch unread count for the bell badge silently
                api.get("/notifications/my", {
                    headers: { 'X-Silent-Error': 'true' },
                    silent: true
                }).then(notifRes => {
                    if (notifRes.data && notifRes.data.success) {
                        const uid = response.data?._id || response.data?.id;
                        if (uid && Array.isArray(notifRes.data.notifications)) {
                            setCachedNotifications(uid, notifRes.data.notifications, notifRes.data.unreadCount);
                        }
                        setUser(prev => prev ? ({ ...prev, unreadNotifications: notifRes.data.unreadCount }) : prev);
                    }
                }).catch(err => console.warn("Notifications badge fetch notice:", err));

                registerPushNotifications();
            } else {
                clearUserCaches();
            }
        } catch (error) {
            console.warn("Failed to authenticate user on load", error);
        } finally {
            setLoading(false);
        }
    };

    const registerPushNotifications = async () => {
        if (pushInitializedRef.current) return;
        if (Capacitor.isNativePlatform()) {
            pushInitializedRef.current = true;
            let permStatus = await PushNotifications.checkPermissions();
            if (permStatus.receive === 'prompt') {
                permStatus = await PushNotifications.requestPermissions();
            }
            if (permStatus.receive !== 'granted') return;

            await PushNotifications.register();

            try {
                await PushNotifications.createChannel({
                    id: 'astro_chat_alerts_v3',
                    name: 'Chat Requests',
                    description: 'Alerts for incoming chat requests',
                    importance: 5,
                    visibility: 1,
                    sound: 'chat_alert', // Must match the wav file name without extension in res/raw
                    vibration: true
                });

                await PushNotifications.createChannel({
                    id: 'astro_call_alerts_v1',
                    name: 'Call Requests',
                    description: 'Alerts for incoming call requests',
                    importance: 5,
                    visibility: 1,
                    sound: 'call_alert', // Must match the wav file name without extension in res/raw
                    vibration: true
                });
            } catch (err) {
                console.log('Failed to create notification channels, possibly iOS or not supported:', err);
            }

            // Set up listeners just once
            PushNotifications.addListener('registration', async (token) => {
                console.log('Mobile Hardware FCM Token: ' + token.value);
                try {
                    await Preferences.set({ key: "fcmToken", value: token.value });
                    await api.put('/users/fcm-token', { fcmToken: token.value });
                    console.log('Device securely registered to Astro Platform for Push Notifications.');
                } catch (e) {
                    console.error('Failed to save FCM token to backend', e);
                }
            });

            PushNotifications.addListener('pushNotificationReceived', (notification) => {
                console.log('Live Push Received: ', notification);
                // Optionally refresh unread count here
                checkUnreadCount();
            });

            PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
                console.log('Push Action Performed: ', notification);
                const data = notification.notification?.data || notification.data || {};
                if (data.type === 'incoming_call' && data.roomId) {
                    window.dispatchEvent(new CustomEvent('start-global-call', { detail: { roomId: data.roomId } }));
                    router.push('/explore');
                } else if (data.actionLink) {
                    const link = String(data.actionLink).trim();
                    if (/^(https?:\/\/|whatsapp:\/\/|intent:\/\/)/i.test(link)) {
                        window.open(link, '_blank');
                    } else {
                        router.push(link.startsWith('/') ? link : `/${link}`);
                    }
                } else {
                    router.push('/notifications');
                }
            });
        }
    };

    const checkUnreadCount = async () => {
        try {
            const notifRes = await api.get("/notifications/my", {
                headers: { 'X-Silent-Error': 'true' },
                silent: true
            });
            if (notifRes.data.success) {
                setUser(prev => prev ? ({ ...prev, unreadNotifications: notifRes.data.unreadCount }) : prev);
            }
        } catch (e) {
            console.warn("Failed to refresh unread count", e?.message || e);
        }
    };

    const login = async (token, userData) => {
        setApiToken(token);
        await Preferences.set({ key: "authToken", value: token });
        setUser(userData);
        registerPushNotifications();
        
        // Role-based redirection: Astrologers land on Profile, Seekers land on Home
        if (userData?.role === 'astrologer') {
            router.push("/profile");
        } else {
            router.push("/");
        }
    };

    const logout = async () => {
        try {
            if (user) {
                await api.post("/chat/end-all-sessions");
                
                if (Capacitor.isNativePlatform()) {
                    try {
                        const { value: fcmToken } = await Preferences.get({ key: "fcmToken" });
                        if (fcmToken) {
                            await api.delete('/users/fcm-token', { data: { fcmToken } });
                        }
                    } catch (err) {
                        console.error('Error removing FCM token on logout', err);
                    }
                }
            }
        } catch (e) {
            console.error("Error ending sessions on logout", e);
        }
        clearApiToken();
        clearUserCaches();
        pushInitializedRef.current = false;
        await Preferences.remove({ key: "authToken" });
        await Preferences.remove({ key: "fcmToken" });
        setUserState(null);
        router.push("/auth");
    };

    // Basic Route protection
    useEffect(() => {
        if (!loading && !user && pathname !== "/auth") {
            router.push("/auth");
        }
    }, [user, loading, pathname, router]);

    return (
        <AuthContext.Provider value={{ user, login, logout, loading, setUser, checkUser }}>
            {!loading ? children : <div className="min-h-screen flex items-center justify-center bg-cosmic-indigo"><div className="w-8 h-8 rounded-full border-t-2 border-electric-violet animate-spin" /></div>}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    return useContext(AuthContext);
}
