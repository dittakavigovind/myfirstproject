"use client";

import { useState, useEffect, useCallback } from "react";
import API from "../../../lib/api";
import toast from "react-hot-toast";
import { Loader2, Megaphone } from "lucide-react";

export default function OpsPayTab() {
    const [subTab, setSubTab] = useState("payouts");
    const [payouts, setPayouts] = useState([]);
    const [reports, setReports] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);

    const [broadcastTitle, setBroadcastTitle] = useState("");
    const [broadcastMsg, setBroadcastMsg] = useState("");
    const [broadcastAudience, setBroadcastAudience] = useState("astrologers");

    const fetchOps = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await API.get("/mobile-admin/ops");
            if (data.success) {
                setPayouts(data.data?.payouts || []);
                setReports(data.data?.reports || []);
            }
        } catch (err) {
            toast.error("Failed to load ops queue");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchOps();
    }, [fetchOps]);

    const handleHoldPayout = async (id) => {
        setBusyId(id);
        try {
            await API.put(`/admin/payouts/${id}/hold`, {
                adminRemarks: "Placed on hold via Mobile Admin",
            });
            toast.success("Payout placed on hold");
            await fetchOps();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to hold payout");
        } finally {
            setBusyId(null);
        }
    };

    const handleReleasePayout = async (id) => {
        setBusyId(id);
        try {
            await API.put(`/admin/payouts/${id}/release`);
            toast.success("Payout hold released");
            await fetchOps();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to release hold");
        } finally {
            setBusyId(null);
        }
    };

    const handleMarkPaid = async (id) => {
        setBusyId(id);
        try {
            await API.post(`/admin/payouts/${id}/mark-paid`, {
                notes: "Marked paid via Mobile Admin",
            });
            toast.success("Payout marked as paid");
            await fetchOps();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to mark payout paid");
        } finally {
            setBusyId(null);
        }
    };

    const handleSendBroadcast = async (e) => {
        e.preventDefault();
        if (!broadcastTitle.trim() || !broadcastMsg.trim()) {
            toast.error("Title and message are required");
            return;
        }
        setBusyId("broadcast");
        try {
            await API.post("/notifications", {
                title: broadcastTitle.trim(),
                message: broadcastMsg.trim(),
                targetAudience: broadcastAudience,
            });
            toast.success(`Push notification sent to ${broadcastAudience}`);
            setBroadcastTitle("");
            setBroadcastMsg("");
        } catch (err) {
            toast.error(err.response?.data?.message || "Broadcast failed");
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="space-y-3 pb-4">
            <div className="grid grid-cols-3 gap-1.5">
                {[
                    { id: "payouts", label: `Payouts (${payouts.length})` },
                    { id: "reports", label: `Reports (${reports.length})` },
                    { id: "broadcast", label: "Broadcast" },
                ].map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => setSubTab(t.id)}
                        className={`py-2 rounded-xl text-xs font-medium border transition-colors ${
                            subTab === t.id
                                ? "bg-indigo-600 text-white border-transparent"
                                : "bg-[#0d1229] text-slate-300 border-white/10"
                        }`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {loading && subTab !== "broadcast" ? (
                <div className="flex items-center justify-center py-12 text-slate-400 text-xs gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading...
                </div>
            ) : subTab === "payouts" ? (
                payouts.length ? (
                    <div className="space-y-2.5">
                        {payouts.map((p) => (
                            <div key={p._id} className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-2.5">
                                <div className="flex items-start justify-between">
                                    <div>
                                        <div className="text-xs font-bold text-white">
                                            {p.astrologerId?.displayName || "Astrologer"}
                                        </div>
                                        <div className="text-[11px] text-slate-400">
                                            {p.cycleStartDate
                                                ? `${new Date(p.cycleStartDate).toLocaleDateString()} – ${new Date(
                                                      p.cycleEndDate
                                                  ).toLocaleDateString()}`
                                                : new Date(p.createdAt).toLocaleDateString()}
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-sm font-bold text-white">
                                            ₹{Math.round(p.netPayableAmount ?? p.amount ?? 0).toLocaleString("en-IN")}
                                        </div>
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[11px] uppercase ${
                                                p.status === "on_hold"
                                                    ? "bg-red-500/20 text-red-300"
                                                    : "bg-amber-500/20 text-amber-300"
                                            }`}
                                        >
                                            {p.status}
                                        </span>
                                    </div>
                                </div>
                                <div className="flex gap-2">
                                    {p.status === "on_hold" ? (
                                        <button
                                            type="button"
                                            disabled={busyId === p._id}
                                            onClick={() => handleReleasePayout(p._id)}
                                            className="flex-1 py-2 rounded-xl border border-white/15 bg-[#070b1a] text-xs font-medium text-white"
                                        >
                                            Release Hold
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                disabled={busyId === p._id}
                                                onClick={() => handleHoldPayout(p._id)}
                                                className="flex-1 py-2 rounded-xl border border-white/15 bg-[#070b1a] text-xs font-medium text-slate-200"
                                            >
                                                Put on Hold
                                            </button>
                                            <button
                                                type="button"
                                                disabled={busyId === p._id}
                                                onClick={() => handleMarkPaid(p._id)}
                                                className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                                            >
                                                Mark Paid
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="text-xs text-slate-400 text-center py-12">No pending payouts right now.</div>
                )
            ) : subTab === "reports" ? (
                reports.length ? (
                    <div className="space-y-2.5">
                        {reports.map((r) => (
                            <div key={r._id} className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-bold text-white">
                                        {r.reportedId?.displayName || r.reportedId?.name || r.reportedModel}
                                    </span>
                                    <span className="text-[11px] text-slate-400">
                                        {new Date(r.createdAt).toLocaleDateString()}
                                    </span>
                                </div>
                                <div className="text-xs text-slate-300">
                                    By: <b>{r.reporterId?.displayName || r.reporterId?.name || r.reporterModel}</b>
                                </div>
                                <div className="text-xs text-slate-400">Reason: {r.reason}</div>
                                {r.description && <div className="text-xs text-slate-500">{r.description}</div>}
                                <div className="pt-1">
                                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] uppercase text-slate-300">
                                        {r.status}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="text-xs text-slate-400 text-center py-12">No moderation reports found.</div>
                )
            ) : (
                <form onSubmit={handleSendBroadcast} className="rounded-2xl border border-white/10 bg-[#0d1229] p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-white">
                        <Megaphone className="w-4 h-4 text-indigo-400" />
                        Broadcast Push Notification
                    </div>
                    <label className="block space-y-1 text-xs">
                        <span className="text-slate-400">Target Audience</span>
                        <select
                            value={broadcastAudience}
                            onChange={(e) => setBroadcastAudience(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs"
                        >
                            <option value="astrologers">All Astrologers</option>
                            <option value="users">All Users</option>
                            <option value="all">Everyone (Users + Astrologers)</option>
                        </select>
                    </label>
                    <label className="block space-y-1 text-xs">
                        <span className="text-slate-400">Title</span>
                        <input
                            type="text"
                            value={broadcastTitle}
                            onChange={(e) => setBroadcastTitle(e.target.value)}
                            placeholder="e.g. High Demand Alert"
                            className="w-full px-3 py-2 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs"
                        />
                    </label>
                    <label className="block space-y-1 text-xs">
                        <span className="text-slate-400">Message</span>
                        <textarea
                            rows={3}
                            value={broadcastMsg}
                            onChange={(e) => setBroadcastMsg(e.target.value)}
                            placeholder="Write push notification body..."
                            className="w-full px-3 py-2 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs"
                        />
                    </label>
                    <button
                        type="submit"
                        disabled={busyId === "broadcast"}
                        className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50"
                    >
                        {busyId === "broadcast" ? "Sending..." : "Send Push Broadcast"}
                    </button>
                </form>
            )}
        </div>
    );
}
