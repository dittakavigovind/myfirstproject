"use client";

import { useState, useEffect, useCallback } from "react";
import API from "../../../lib/api";
import toast from "react-hot-toast";
import { Search, Bell, PhoneCall, PowerOff, ShieldCheck, Loader2 } from "lucide-react";

export default function AstrosTab({ filter, setFilter, onRefreshSummary }) {
    const [astros, setAstros] = useState([]);
    const [counts, setCounts] = useState({ all: 0, online: 0, busy: 0, offline: 0, inactive: 0 });
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);

    const [selectedAstro, setSelectedAstro] = useState(null);
    const [pushTarget, setPushTarget] = useState(null);
    const [pushTitle, setPushTitle] = useState("Users are waiting on Way2Astro!");
    const [pushMessage, setPushMessage] = useState("");
    const [forceOfflineTarget, setForceOfflineTarget] = useState(null);
    const [busyAction, setBusyAction] = useState(false);

    const fetchAstros = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ filter, limit: "40" });
            if (search.trim()) params.set("search", search.trim());
            const { data } = await API.get(`/mobile-admin/astrologers?${params.toString()}`);
            if (data.success) {
                setAstros(data.data || []);
                if (data.counts) setCounts(data.counts);
            }
        } catch (err) {
            toast.error("Failed to load astrologers");
        } finally {
            setLoading(false);
        }
    }, [filter, search]);

    useEffect(() => {
        const timer = setTimeout(fetchAstros, 250);
        return () => clearTimeout(timer);
    }, [fetchAstros]);

    const openPushComposer = (astro) => {
        setSelectedAstro(null);
        setPushTitle("Users are waiting on Way2Astro!");
        setPushMessage(
            `Hi ${astro.displayName}, seekers are currently looking for consultations. Please come online when available.`
        );
        setPushTarget(astro);
    };

    const handleSendPush = async () => {
        if (!pushTarget) return;
        const targetUserId = pushTarget.userId?._id;
        if (!targetUserId) {
            toast.error("Astrologer user account not linked");
            return;
        }
        if (!pushTitle.trim() || !pushMessage.trim()) {
            toast.error("Title and message are required");
            return;
        }
        setBusyAction(true);
        try {
            await API.post("/notifications", {
                title: pushTitle.trim(),
                message: pushMessage.trim(),
                targetAudience: "specific",
                targetUsers: [targetUserId],
                actionLink: "/profile",
            });
            toast.success(`Push notification sent to ${pushTarget.displayName}`);
            setPushTarget(null);
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to send push notification");
        } finally {
            setBusyAction(false);
        }
    };

    const handleForceOffline = async () => {
        if (!forceOfflineTarget) return;
        setBusyAction(true);
        try {
            const { data } = await API.post(`/mobile-admin/astrologers/${forceOfflineTarget._id}/force-offline`);
            toast.success(data.message || `${forceOfflineTarget.displayName} forced offline`);
            setForceOfflineTarget(null);
            await fetchAstros();
            onRefreshSummary?.();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to set astrologer offline");
        } finally {
            setBusyAction(false);
        }
    };

    const handleToggleActive = async (astro) => {
        setBusyAction(true);
        try {
            const nextActive = astro.isActive === false;
            await API.put(`/astro/astrologers/${astro._id}`, {
                isActive: nextActive,
            });
            toast.success(`${astro.displayName} ${nextActive ? "activated" : "hidden"}`);
            setSelectedAstro(null);
            await fetchAstros();
            onRefreshSummary?.();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to update visibility");
        } finally {
            setBusyAction(false);
        }
    };

    const filters = [
        { id: "all", label: `All (${counts.all})` },
        { id: "online", label: `Online (${counts.online})` },
        { id: "busy", label: `Busy (${counts.busy})` },
        { id: "offline", label: `Offline (${counts.offline})` },
        { id: "inactive", label: `Hidden (${counts.inactive})` },
    ];

    return (
        <div className="space-y-3 pb-4">
            <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search astrologer name or phone..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0d1229] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                {filters.map((f) => (
                    <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilter(f.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${
                            filter === f.id
                                ? "bg-indigo-600 text-white border-transparent"
                                : "bg-[#0d1229] text-slate-300 border-white/10"
                        }`}
                    >
                        {f.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-12 text-slate-400 text-xs gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading astrologers...
                </div>
            ) : astros.length ? (
                <div className="space-y-2.5">
                    {astros.map((a) => {
                        const phone = a.userId?.phone || a.userId?.mobileNumber || "No phone";
                        const statusText = a.isOnline ? (a.isBusy ? "Busy" : "Online") : "Offline";
                        const dotColor = a.isOnline
                            ? a.isBusy
                                ? "bg-amber-400"
                                : "bg-emerald-400"
                            : "bg-slate-500";

                        return (
                            <div
                                key={a._id}
                                className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-2.5"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColor}`} />
                                            <span className="text-xs font-bold text-white truncate">
                                                {a.displayName}
                                            </span>
                                            {a.isActive === false && (
                                                <span className="px-1.5 py-0.5 rounded text-[11px] bg-amber-500/20 text-amber-300">
                                                    Hidden
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-slate-400 mt-0.5">
                                            {phone} • ★ {(a.rating || 0).toFixed(1)} • {a.todayMinutes || 0}m today
                                        </div>
                                    </div>
                                    <span className="text-xs font-medium px-2 py-0.5 rounded-lg bg-[#070b1a] border border-white/10 text-slate-200">
                                        {statusText}
                                    </span>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="flex gap-1.5">
                                        <span
                                            className={`px-2 py-0.5 rounded border border-white/10 ${
                                                a.isChatOnline ? "text-emerald-400" : "text-slate-500 line-through"
                                            }`}
                                        >
                                            Chat
                                        </span>
                                        <span
                                            className={`px-2 py-0.5 rounded border border-white/10 ${
                                                a.isVoiceOnline ? "text-emerald-400" : "text-slate-500 line-through"
                                            }`}
                                        >
                                            Call
                                        </span>
                                        <span
                                            className={`px-2 py-0.5 rounded border border-white/10 ${
                                                a.isVideoOnline ? "text-emerald-400" : "text-slate-500 line-through"
                                            }`}
                                        >
                                            Video
                                        </span>
                                    </div>

                                    <div className="flex gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedAstro(a)}
                                            className="px-2.5 py-1.5 rounded-xl border border-white/15 bg-[#070b1a] text-slate-200 font-medium"
                                        >
                                            Controls
                                        </button>
                                        {a.isOnline ? (
                                            <button
                                                type="button"
                                                onClick={() => setForceOfflineTarget(a)}
                                                className="px-2.5 py-1.5 rounded-xl bg-red-500/15 text-red-300 border border-red-500/30 font-medium flex items-center gap-1"
                                            >
                                                <PowerOff className="w-3.5 h-3.5" /> Force Offline
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => openPushComposer(a)}
                                                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold flex items-center gap-1"
                                            >
                                                <Bell className="w-3.5 h-3.5" /> Send Push
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="text-xs text-slate-400 text-center py-12">No matching astrologers found.</div>
            )}

            {/* Astrologer Controls Modal */}
            {selectedAstro && (
                <div className="fixed inset-0 z-[260] bg-black/75 flex items-end sm:items-center justify-center p-3">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1229] p-4 space-y-3">
                        <div className="flex items-center justify-between border-b border-white/10 pb-2">
                            <h3 className="text-sm font-bold text-white">{selectedAstro.displayName}</h3>
                            <button
                                type="button"
                                onClick={() => setSelectedAstro(null)}
                                className="px-2 py-1 rounded-lg border border-white/15 text-xs text-slate-300"
                            >
                                ✕
                            </button>
                        </div>
                        <div className="text-xs text-slate-300 space-y-1">
                            <div>
                                Phone: <b>{selectedAstro.userId?.phone || selectedAstro.userId?.mobileNumber || "N/A"}</b> • Status:{" "}
                                <b>{selectedAstro.isOnline ? (selectedAstro.isBusy ? "Busy" : "Online") : "Offline"}</b>
                            </div>
                            <div>
                                Commission: <b>{selectedAstro.commissionRate ?? 20}%</b> • Warnings:{" "}
                                <b>{selectedAstro.warningCount ?? 0}</b> • Push Token:{" "}
                                <b>{selectedAstro.hasPushToken ? "Registered" : "Missing"}</b>
                            </div>
                        </div>

                        <div className="flex gap-2">
                            <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleToggleActive(selectedAstro)}
                                className="flex-1 py-2 rounded-xl border border-white/15 bg-[#070b1a] text-xs font-medium text-slate-100 flex items-center justify-center gap-1"
                            >
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                                {selectedAstro.isActive === false ? "Show Profile" : "Hide Profile"}
                            </button>
                            {(selectedAstro.userId?.phone || selectedAstro.userId?.mobileNumber) && (
                                <a
                                    href={`tel:${selectedAstro.userId?.phone || selectedAstro.userId?.mobileNumber}`}
                                    className="flex-1 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold flex items-center justify-center gap-1"
                                >
                                    <PhoneCall className="w-3.5 h-3.5" /> Call Astro
                                </a>
                            )}
                        </div>

                        {!selectedAstro.isOnline && (
                            <button
                                type="button"
                                onClick={() => openPushComposer(selectedAstro)}
                                className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                            >
                                <Bell className="w-4 h-4" /> Send Push Notification (Come Online)
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Send Push Notification Sheet */}
            {pushTarget && (
                <div className="fixed inset-0 z-[260] bg-black/75 flex items-end sm:items-center justify-center p-3">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1229] p-4 space-y-3">
                        <div className="flex items-center justify-between border-b border-white/10 pb-2">
                            <h3 className="text-sm font-bold text-white">Send Push → {pushTarget.displayName}</h3>
                            <button
                                type="button"
                                onClick={() => setPushTarget(null)}
                                className="px-2 py-1 rounded-lg border border-white/15 text-xs text-slate-300"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-xs">
                            <button
                                type="button"
                                onClick={() => {
                                    setPushTitle("Users are waiting on Way2Astro!");
                                    setPushMessage(
                                        `Hi ${pushTarget.displayName}, high user demand right now — please come online to accept chat & call requests.`
                                    );
                                }}
                                className="px-2.5 py-1 rounded-lg border border-white/15 bg-[#070b1a] text-slate-200"
                            >
                                Preset: Users Waiting
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setPushTitle("Peak Consultation Hours");
                                    setPushMessage(
                                        `Hi ${pushTarget.displayName}, seekers are looking for consultations. Toggle Online when available.`
                                    );
                                }}
                                className="px-2.5 py-1 rounded-lg border border-white/15 bg-[#070b1a] text-slate-200"
                            >
                                Preset: Peak Hours
                            </button>
                        </div>

                        <label className="block space-y-1 text-xs">
                            <span className="text-slate-400">Title</span>
                            <input
                                type="text"
                                value={pushTitle}
                                onChange={(e) => setPushTitle(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs"
                            />
                        </label>

                        <label className="block space-y-1 text-xs">
                            <span className="text-slate-400">Message</span>
                            <textarea
                                rows={3}
                                value={pushMessage}
                                onChange={(e) => setPushMessage(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs"
                            />
                        </label>

                        {!pushTarget.hasPushToken && (
                            <div className="text-xs text-amber-400">
                                ⚠ No FCM device token on file — it will still save as an in-app notification.
                            </div>
                        )}

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setPushTarget(null)}
                                className="flex-1 py-2 rounded-xl border border-white/15 text-xs text-slate-200"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={busyAction}
                                onClick={handleSendPush}
                                className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                                {busyAction ? "Sending..." : "Send Push Now"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Force Offline Confirmation */}
            {forceOfflineTarget && (
                <div className="fixed inset-0 z-[260] bg-black/75 flex items-end sm:items-center justify-center p-3">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1229] p-4 space-y-3">
                        <h3 className="text-sm font-bold text-white">Force Astrologer Offline</h3>
                        <p className="text-xs text-slate-300">
                            Disconnect <b>{forceOfflineTarget.displayName}</b> from Chat, Call, and Video queues immediately?
                        </p>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setForceOfflineTarget(null)}
                                className="flex-1 py-2 rounded-xl border border-white/15 text-xs text-slate-200"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={busyAction}
                                onClick={handleForceOffline}
                                className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                                {busyAction ? "Updating..." : "Confirm Offline"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
