"use client";

import { useState, useEffect, useCallback } from "react";
import API from "../../../lib/api";
import toast from "react-hot-toast";
import { Search, RefreshCw, PlusCircle, ShieldAlert, Loader2, AlertCircle } from "lucide-react";
import { getTxFailureSummary } from "../../../lib/txFailureUtils";

export default function UsersTab({ filter, setFilter, selectedUserId, clearSelectedUser, onRefreshSummary }) {
    const [users, setUsers] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);

    const [detailModal, setDetailModal] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [creditTarget, setCreditTarget] = useState(null);
    const [creditAmount, setCreditAmount] = useState("100");
    const [creditDesc, setCreditDesc] = useState("Manual Wallet Refund");
    const [busyAction, setBusyAction] = useState(false);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ filter, limit: "30" });
            if (search.trim()) params.set("search", search.trim());
            const { data } = await API.get(`/mobile-admin/users?${params.toString()}`);
            if (data.success) setUsers(data.data || []);
        } catch (err) {
            toast.error("Failed to load users");
        } finally {
            setLoading(false);
        }
    }, [filter, search]);

    useEffect(() => {
        const timer = setTimeout(fetchUsers, 250);
        return () => clearTimeout(timer);
    }, [fetchUsers]);

    const openUserDetails = useCallback(async (userId) => {
        setDetailLoading(true);
        setDetailModal({ user: null, transactions: [], sessions: [] });
        try {
            const { data } = await API.get(`/mobile-admin/users/${userId}/details`);
            if (data.success) {
                setDetailModal(data.data);
            }
        } catch (err) {
            toast.error("Failed to fetch user wallet details");
            setDetailModal(null);
        } finally {
            setDetailLoading(false);
        }
    }, []);

    useEffect(() => {
        if (selectedUserId) {
            openUserDetails(selectedUserId);
            clearSelectedUser?.();
        }
    }, [selectedUserId, openUserDetails, clearSelectedUser]);

    const handleSyncTx = async (txId, userId) => {
        setBusyAction(true);
        try {
            const { data } = await API.post(`/admin/transactions/${txId}/sync-status`);
            toast.success(data.message || "Transaction synced with Razorpay");
            await openUserDetails(userId);
            await fetchUsers();
            onRefreshSummary?.();
        } catch (err) {
            toast.error(err.response?.data?.message || "Sync failed");
        } finally {
            setBusyAction(false);
        }
    };

    const handleToggleBlock = async (user) => {
        setBusyAction(true);
        try {
            const { data } = await API.put(`/admin/users/${user._id}/toggle-block`);
            toast.success(data.message || "Block status updated");
            await openUserDetails(user._id);
            await fetchUsers();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to update block status");
        } finally {
            setBusyAction(false);
        }
    };

    const handleManualCredit = async () => {
        if (!creditTarget) return;
        const searchKey = creditTarget.phone || creditTarget.mobileNumber || creditTarget.email || creditTarget.name;
        const amt = Number(creditAmount);
        if (!searchKey || !Number.isFinite(amt) || amt <= 0) {
            toast.error("Valid amount and user contact required");
            return;
        }
        setBusyAction(true);
        try {
            await API.post("/admin/manual-wallet", {
                searchKey,
                amount: amt,
                description: creditDesc.trim() || "Manual Wallet Recharge",
            });
            toast.success(`Credited ₹${amt} to ${creditTarget.name || searchKey}`);
            const uid = creditTarget._id;
            setCreditTarget(null);
            await fetchUsers();
            if (detailModal?.user?._id === uid) {
                await openUserDetails(uid);
            }
            onRefreshSummary?.();
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to credit wallet");
        } finally {
            setBusyAction(false);
        }
    };

    const filters = [
        { id: "all", label: "All Users" },
        { id: "first_today", label: "First Login Today" },
        { id: "pending_tx", label: "Pending / Failed Tx" },
        { id: "blocked", label: "Blocked" },
    ];

    return (
        <div className="space-y-3 pb-4">
            <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, phone, email, order ID..."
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
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading users...
                </div>
            ) : users.length ? (
                <div className="space-y-2.5">
                    {users.map((u) => {
                        const hasPending = u.recentTransactions?.some((t) => t.status === "pending");
                        const latestFailed = u.recentTransactions?.find((t) => t.status === "failed");
                        const failedBadgeText = latestFailed?.failureDetails?.reason
                            ? `Failed: ${latestFailed.failureDetails.reason}`
                            : "Failed Tx";
                        return (
                            <div
                                key={u._id}
                                className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-2.5"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-xs font-bold text-white truncate">
                                                {u.name || "Unnamed User"}
                                            </span>
                                            {u.isBlocked && (
                                                <span className="px-1.5 py-0.5 rounded text-[11px] bg-red-600 text-white">
                                                    Blocked
                                                </span>
                                            )}
                                            {hasPending && (
                                                <span className="px-1.5 py-0.5 rounded text-[11px] bg-amber-500/20 text-amber-300">
                                                    Pending Tx
                                                </span>
                                            )}
                                            {!hasPending && latestFailed && (
                                                <span className="px-1.5 py-0.5 rounded text-[11px] bg-red-500/20 text-red-300">
                                                    {failedBadgeText}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-slate-400 truncate">
                                            {u.phone || u.mobileNumber || u.email || "No contact"}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                            First login: {new Date(u.firstLoginAt || u.createdAt).toLocaleDateString()} •{" "}
                                            {u.firstLoginPlatform || "Website"} ({u.resolvedOs || "Web"})
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <div className="text-sm font-bold text-emerald-400">
                                            ₹{Math.round(u.walletBalance || 0).toLocaleString("en-IN")}
                                        </div>
                                        <div className="text-[11px] text-slate-400">Wallet</div>
                                    </div>
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => openUserDetails(u._id)}
                                        className="flex-1 py-2 rounded-xl border border-white/15 bg-[#070b1a] text-slate-200 text-xs font-medium"
                                    >
                                        Wallet &amp; Tx ({u.recentTransactions?.length || 0})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCreditTarget(u)}
                                        className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center gap-1"
                                    >
                                        <PlusCircle className="w-3.5 h-3.5" /> Credit / Refund
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="text-xs text-slate-400 text-center py-12">No users match this filter.</div>
            )}

            {/* User Wallet & Transactions Modal */}
            {detailModal && (
                <div className="fixed inset-0 z-[260] bg-black/75 flex items-end sm:items-center justify-center p-3">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1229] p-4 space-y-3 max-h-[85vh] flex flex-col">
                        <div className="flex items-center justify-between border-b border-white/10 pb-2">
                            <h3 className="text-sm font-bold text-white">
                                {detailModal.user?.name || "User Details"}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setDetailModal(null)}
                                className="px-2 py-1 rounded-lg border border-white/15 text-xs text-slate-300"
                            >
                                ✕
                            </button>
                        </div>

                        {detailLoading || !detailModal.user ? (
                            <div className="py-8 text-center text-xs text-slate-400">Loading wallet details...</div>
                        ) : (
                            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                                <div className="flex justify-between items-center p-3 rounded-xl bg-[#070b1a] border border-white/10 text-xs">
                                    <div>
                                        <div className="text-slate-400">
                                            {detailModal.user.phone || detailModal.user.email}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                            {detailModal.user.firstLoginPlatform} · {detailModal.user.resolvedOs}
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-base font-bold text-emerald-400">
                                            ₹{Math.round(detailModal.user.walletBalance || 0).toLocaleString("en-IN")}
                                        </div>
                                        <div className="text-[11px] text-slate-400">Balance</div>
                                    </div>
                                </div>

                                <div className="text-xs font-semibold text-slate-300">Recent Transactions</div>
                                <div className="space-y-2">
                                    {detailModal.transactions?.length ? (
                                        detailModal.transactions.map((t) => {
                                            const failureSummary = getTxFailureSummary(t);
                                            const metaParts = [
                                                failureSummary?.source,
                                                failureSummary?.step,
                                                failureSummary?.reason,
                                            ].filter(Boolean);

                                            return (
                                                <div
                                                    key={t._id}
                                                    className="p-2.5 rounded-xl bg-[#070b1a] border border-white/10 text-xs space-y-2"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <div className="font-semibold text-white truncate flex items-center gap-1.5 flex-wrap">
                                                                <span>
                                                                    {t.type === "credit" ? "+" : "-"}₹{t.totalAmount || t.amount} •{" "}
                                                                    <span className={
                                                                        t.status === "success"
                                                                            ? "text-emerald-400 uppercase"
                                                                            : t.status === "pending"
                                                                                ? "text-amber-400 uppercase"
                                                                                : "text-red-400 uppercase"
                                                                    }>
                                                                        {t.status}
                                                                    </span>
                                                                </span>
                                                                {t.paymentMethod && (
                                                                    <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-[10px] font-bold text-purple-300 uppercase">
                                                                        {t.paymentMethod}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-[11px] text-slate-400 truncate">
                                                                {t.description}
                                                            </div>
                                                            <div className="text-[11px] text-slate-500">
                                                                {new Date(t.createdAt).toLocaleString()}
                                                            </div>
                                                            {(t.paymentId || t.orderId) && (
                                                                <div className="text-[10px] text-slate-500 font-mono truncate mt-0.5">
                                                                    {t.paymentId ? `Pay: ${t.paymentId}` : `Order: ${t.orderId}`}
                                                                </div>
                                                            )}
                                                        </div>
                                                        {(t.status === "pending" || t.status === "failed") &&
                                                            (t.orderId || t.paymentId) && (
                                                                <button
                                                                    type="button"
                                                                    disabled={busyAction}
                                                                    onClick={() => handleSyncTx(t._id, detailModal.user._id)}
                                                                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold shrink-0 flex items-center gap-1"
                                                                >
                                                                    <RefreshCw className="w-3 h-3" /> Sync
                                                                </button>
                                                            )}
                                                    </div>

                                                    {failureSummary && (
                                                        <div
                                                            className={`rounded-lg border px-2.5 py-2 space-y-1 text-[11px] ${
                                                                failureSummary.tone === "amber"
                                                                    ? "bg-amber-500/10 border-amber-500/25 text-amber-200"
                                                                    : failureSummary.tone === "slate"
                                                                        ? "bg-slate-800/70 border-slate-700 text-slate-300"
                                                                        : "bg-red-500/10 border-red-500/25 text-red-200"
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between gap-2 font-semibold">
                                                                <span className="flex items-center gap-1">
                                                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                                                    {failureSummary.headline}
                                                                </span>
                                                                {failureSummary.code && (
                                                                    <span className="text-[10px] font-mono opacity-80">
                                                                        {failureSummary.code}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {metaParts.length > 0 && (
                                                                <div className="text-[10px] font-mono opacity-90 break-all">
                                                                    {metaParts.join(" · ")}
                                                                </div>
                                                            )}
                                                            <div className="text-[11px] opacity-85 leading-snug">
                                                                {failureSummary.message}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })
                                    ) : (
                                        <div className="text-xs text-slate-500">No transactions yet.</div>
                                    )}
                                </div>

                                <div className="flex gap-2 pt-2">
                                    <button
                                        type="button"
                                        disabled={busyAction}
                                        onClick={() => handleToggleBlock(detailModal.user)}
                                        className="flex-1 py-2 rounded-xl border border-red-500/40 text-red-400 text-xs font-medium flex items-center justify-center gap-1"
                                    >
                                        <ShieldAlert className="w-3.5 h-3.5" />
                                        {detailModal.user.isBlocked ? "Unblock User" : "Block User"}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCreditTarget(detailModal.user)}
                                        className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                                    >
                                        + Manual Credit
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Manual Credit Sheet */}
            {creditTarget && (
                <div className="fixed inset-0 z-[270] bg-black/80 flex items-end sm:items-center justify-center p-3">
                    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1229] p-4 space-y-3">
                        <h3 className="text-sm font-bold text-white">
                            Manual Wallet Credit — {creditTarget.name || creditTarget.phone}
                        </h3>
                        <div className="text-xs text-slate-400">
                            Current Balance: <b className="text-emerald-400">₹{creditTarget.walletBalance || 0}</b>
                        </div>
                        <label className="block space-y-1 text-xs">
                            <span className="text-slate-400">Amount (₹)</span>
                            <input
                                type="number"
                                value={creditAmount}
                                onChange={(e) => setCreditAmount(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs"
                            />
                        </label>
                        <label className="block space-y-1 text-xs">
                            <span className="text-slate-400">Reason</span>
                            <input
                                type="text"
                                value={creditDesc}
                                onChange={(e) => setCreditDesc(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs"
                            />
                        </label>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setCreditTarget(null)}
                                className="flex-1 py-2 rounded-xl border border-white/15 text-xs text-slate-200"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={busyAction}
                                onClick={handleManualCredit}
                                className="flex-1 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                                {busyAction ? "Crediting..." : "Credit Wallet"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
