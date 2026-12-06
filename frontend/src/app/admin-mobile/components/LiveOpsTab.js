"use client";

import { useState, useEffect, useCallback } from "react";
import API from "../../../lib/api";
import toast from "react-hot-toast";
import { FileText, XCircle, Zap, Clock, Loader2 } from "lucide-react";

export default function LiveOpsTab({ filter, setFilter, onRefreshSummary }) {
    const [sessions, setSessions] = useState([]);
    const [waitlist, setWaitlist] = useState([]);
    const [stuckCount, setStuckCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [transcriptModal, setTranscriptModal] = useState(null);
    const [transcriptMessages, setTranscriptMessages] = useState([]);
    const [transcriptLoading, setTranscriptLoading] = useState(false);
    const [forceEndTarget, setForceEndTarget] = useState(null);
    const [busyAction, setBusyAction] = useState(false);

    const fetchSessions = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await API.get(`/mobile-admin/sessions?filter=${filter}`);
            if (data.success) {
                setSessions(data.data || []);
                setWaitlist(data.waitlist || []);
                if (typeof data.stuckCount === "number") {
                    setStuckCount(data.stuckCount);
                }
            }
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to load live sessions");
        } finally {
            setLoading(false);
        }
    }, [filter]);

    useEffect(() => {
        fetchSessions();
    }, [fetchSessions]);

    const handlePreviewTranscript = async (session) => {
        setTranscriptModal(session);
        setTranscriptLoading(true);
        try {
            const { data } = await API.get(`/mobile-admin/sessions/${session._id}/messages`);
            setTranscriptMessages(data.data || []);
        } catch (err) {
            toast.error("Failed to load chat transcript");
            setTranscriptMessages([]);
        } finally {
            setTranscriptLoading(false);
        }
    };

    const handleForceEnd = async () => {
        if (!forceEndTarget) return;
        setBusyAction(true);
        try {
            await API.post(`/admin/chats/${forceEndTarget._id}/force-end`);
            toast.success("Session force-ended");
            setForceEndTarget(null);
            await fetchSessions();
            onRefreshSummary?.();
        } catch (err) {
            toast.error(err.response?.data?.message || "Could not force end session");
        } finally {
            setBusyAction(false);
        }
    };

    const handleBypassWaitlist = async (item) => {
        setBusyAction(true);
        try {
            await API.post("/admin/queue/bypass", {
                astrologerId: item.astroId,
                userId: item.userId,
                sessionType: item.sessionType,
            });
            toast.success(`${item.userName} moved to front of queue`);
            await fetchSessions();
            onRefreshSummary?.();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to bypass waitlist");
        } finally {
            setBusyAction(false);
        }
    };

    const filters = [
        { id: "active", label: "Active" },
        { id: "stuck", label: `Stuck >45m${stuckCount ? ` (${stuckCount})` : ""}` },
        { id: "waitlist", label: "Waitlist" },
        { id: "completed", label: "Completed" },
    ];

    return (
        <div className="space-y-3 pb-4">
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
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading {filter} view...
                </div>
            ) : filter === "waitlist" ? (
                waitlist.length ? (
                    <div className="space-y-2.5">
                        {waitlist.map((w, idx) => (
                            <div
                                key={`${w.astroId}-${w.userId}-${idx}`}
                                className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-2.5"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <div className="text-xs font-bold text-white">{w.userName}</div>
                                        <div className="text-xs text-slate-400">
                                            {w.userPhone || "No phone"} → {w.astrologerName}
                                        </div>
                                    </div>
                                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                        #{w.position} · {w.sessionType}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    disabled={busyAction || w.isBypassed}
                                    onClick={() => handleBypassWaitlist(w)}
                                    className="w-full py-2 rounded-xl bg-indigo-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                                >
                                    <Zap className="w-3.5 h-3.5" />
                                    {w.isBypassed ? "Already Prioritized" : "Bypass Queue to Front"}
                                </button>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="text-xs text-slate-400 text-center py-12">Waitlist is empty right now.</div>
                )
            ) : sessions.length ? (
                <div className="space-y-2.5">
                    {sessions.map((s) => (
                        <div
                            key={s._id}
                            className={`rounded-2xl border p-3.5 space-y-2.5 bg-[#0d1229] ${
                                s.isStuck ? "border-red-500/60" : "border-white/10"
                            }`}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold text-white truncate">
                                            {s.userId?.name || s.userId?.phone || "User"}
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded text-[11px] uppercase bg-white/10 text-slate-200">
                                            {s.sessionType}
                                        </span>
                                    </div>
                                    <div className="text-xs text-slate-400 truncate">
                                        with {s.astrologerId?.displayName || "Astrologer"}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                        {s.userId?.phone || ""} • Room: {s.roomId?.slice(-8)}
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <div
                                        className={`text-xs font-bold flex items-center justify-end gap-1 ${
                                            s.isStuck ? "text-red-400" : "text-white"
                                        }`}
                                    >
                                        <Clock className="w-3 h-3" /> {s.elapsedMinutes}m
                                    </div>
                                    <div className="text-xs text-slate-400">
                                        ₹{Math.round(s.totalAmountDeducted || 0)} (₹{s.pricePerMinute}/m)
                                    </div>
                                </div>
                            </div>

                            {s.isStuck && (
                                <div className="text-xs text-red-400 font-medium">
                                    ⚠ Active &gt;45 mins — check transcript or force end if timer stuck
                                </div>
                            )}

                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => handlePreviewTranscript(s)}
                                    className="flex-1 py-2 rounded-xl border border-white/15 bg-[#070b1a] text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5"
                                >
                                    <FileText className="w-3.5 h-3.5" /> Transcript
                                </button>
                                {s.status === "active" && (
                                    <button
                                        type="button"
                                        onClick={() => setForceEndTarget(s)}
                                        className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                                    >
                                        <XCircle className="w-3.5 h-3.5" /> Force End
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="text-xs text-slate-400 text-center py-12">No sessions in this filter.</div>
            )}

            {/* Transcript Preview Modal */}
            {transcriptModal && (
                <div className="fixed inset-0 z-[260] bg-black/75 flex items-end sm:items-center justify-center p-3">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1229] p-4 space-y-3 max-h-[80vh] flex flex-col">
                        <div className="flex items-center justify-between border-b border-white/10 pb-2">
                            <div className="text-xs font-bold text-white">
                                Transcript: {transcriptModal.userId?.name || "User"} ↔{" "}
                                {transcriptModal.astrologerId?.displayName || "Astrologer"}
                            </div>
                            <button
                                type="button"
                                onClick={() => setTranscriptModal(null)}
                                className="px-2 py-1 rounded-lg border border-white/15 text-xs text-slate-300"
                            >
                                ✕
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto space-y-2 text-xs pr-1">
                            {transcriptLoading ? (
                                <div className="py-6 text-center text-slate-400">Loading messages...</div>
                            ) : transcriptMessages.length ? (
                                transcriptMessages.map((m) => (
                                    <div key={m._id} className="rounded-xl bg-[#070b1a] border border-white/5 p-2.5">
                                        <div className="flex justify-between text-[11px] text-slate-400 mb-0.5">
                                            <span className="font-semibold text-indigo-300">
                                                {m.senderName} ({m.senderModel})
                                            </span>
                                            <span>
                                                {new Date(m.createdAt).toLocaleTimeString([], {
                                                    hour: "2-digit",
                                                    minute: "2-digit",
                                                })}
                                            </span>
                                        </div>
                                        <div className="text-slate-100 break-words">{m.content}</div>
                                    </div>
                                ))
                            ) : (
                                <div className="py-6 text-center text-slate-400">No text messages in this session.</div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Force End Confirmation Sheet */}
            {forceEndTarget && (
                <div className="fixed inset-0 z-[260] bg-black/75 flex items-end sm:items-center justify-center p-3">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1229] p-4 space-y-3">
                        <h3 className="text-sm font-bold text-white">Confirm Force End Session</h3>
                        <p className="text-xs text-slate-300">
                            Terminate active {forceEndTarget.sessionType} session between{" "}
                            <b>{forceEndTarget.userId?.name || "User"}</b> and{" "}
                            <b>{forceEndTarget.astrologerId?.displayName || "Astrologer"}</b> ({forceEndTarget.elapsedMinutes}m elapsed)?
                        </p>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setForceEndTarget(null)}
                                className="flex-1 py-2 rounded-xl border border-white/15 text-xs text-slate-200"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={busyAction}
                                onClick={handleForceEnd}
                                className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                                {busyAction ? "Ending..." : "Confirm Force End"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
