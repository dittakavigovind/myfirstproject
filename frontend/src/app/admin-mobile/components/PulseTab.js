"use client";

import { AlertTriangle, MessageSquare, Phone, Video, Users, Wallet, Sparkles, ArrowRight } from "lucide-react";

export default function PulseTab({ summary, onJumpLive, onJumpUsers, onJumpAstros, onSelectUser }) {
    if (!summary) {
        return (
            <div className="space-y-3 animate-pulse">
                <div className="h-28 rounded-2xl bg-white/5 border border-white/10" />
                <div className="h-24 rounded-2xl bg-white/5 border border-white/10" />
                <div className="h-24 rounded-2xl bg-white/5 border border-white/10" />
            </div>
        );
    }

    const { astrologers, sessions, finance, firstLogins } = summary;
    const hasAlerts = (sessions?.stuckCount || 0) > 0 || (finance?.pendingTx24h || 0) > 0;

    return (
        <div className="space-y-3.5 pb-4">
            {hasAlerts && (
                <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-red-400">
                            <AlertTriangle className="w-4 h-4" />
                            Needs Immediate Attention
                        </span>
                        <span className="text-[11px] text-slate-400">Live</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {sessions.stuckCount > 0 && (
                            <button
                                type="button"
                                onClick={() => onJumpLive("stuck")}
                                className="px-2.5 py-1.5 rounded-xl bg-[#0e142d] border border-red-500/30 text-xs font-medium text-slate-100 flex items-center gap-1"
                            >
                                {sessions.stuckCount} Stuck Session (&gt;45m)
                                <ArrowRight className="w-3.5 h-3.5 text-red-400" />
                            </button>
                        )}
                        {finance.pendingTx24h > 0 && (
                            <button
                                type="button"
                                onClick={() => onJumpUsers("pending_tx")}
                                className="px-2.5 py-1.5 rounded-xl bg-[#0e142d] border border-amber-500/30 text-xs font-medium text-slate-100 flex items-center gap-1"
                            >
                                {finance.pendingTx24h} Pending Razorpay (24h)
                                <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Astrologers Online Summary */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        Astrologers Online
                    </span>
                    <button
                        type="button"
                        onClick={() => onJumpAstros("all")}
                        className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                    >
                        View List →
                    </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                    <button
                        type="button"
                        onClick={() => onJumpAstros("online")}
                        className="text-left rounded-xl bg-[#070b1a] border border-white/10 p-2.5"
                    >
                        <div className="text-lg font-bold text-emerald-400">
                            {astrologers.online}
                            <span className="text-xs font-normal text-slate-500"> / {astrologers.total}</span>
                        </div>
                        <div className="text-xs text-slate-400">Online Now</div>
                    </button>
                    <button
                        type="button"
                        onClick={() => onJumpAstros("busy")}
                        className="text-left rounded-xl bg-[#070b1a] border border-white/10 p-2.5"
                    >
                        <div className="text-lg font-bold text-amber-400">{astrologers.busy}</div>
                        <div className="text-xs text-slate-400">In Session</div>
                    </button>
                    <button
                        type="button"
                        onClick={() => onJumpAstros("offline")}
                        className="text-left rounded-xl bg-[#070b1a] border border-white/10 p-2.5"
                    >
                        <div className="text-lg font-bold text-slate-200">{astrologers.offline}</div>
                        <div className="text-xs text-slate-400">Offline</div>
                    </button>
                </div>

                <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-200">
                        <MessageSquare className="w-3 h-3 text-emerald-400" /> Chat: {astrologers.chatOnline}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-200">
                        <Phone className="w-3 h-3 text-sky-400" /> Call: {astrologers.voiceOnline}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-200">
                        <Video className="w-3 h-3 text-purple-400" /> Video: {astrologers.videoOnline}
                    </span>
                </div>
            </div>

            {/* Live Sessions & Queue */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Live Sessions &amp; Queue
                    </span>
                    <button
                        type="button"
                        onClick={() => onJumpLive("active")}
                        className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                    >
                        Manage →
                    </button>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-xl bg-[#070b1a] border border-white/10 p-2">
                        <div className="text-base font-bold text-white">{sessions.activeChats}</div>
                        <div className="text-xs text-slate-400">Chats</div>
                    </div>
                    <div className="rounded-xl bg-[#070b1a] border border-white/10 p-2">
                        <div className="text-base font-bold text-white">{sessions.activeAudio}</div>
                        <div className="text-xs text-slate-400">Calls</div>
                    </div>
                    <div className="rounded-xl bg-[#070b1a] border border-white/10 p-2">
                        <div className="text-base font-bold text-white">{sessions.activeVideo}</div>
                        <div className="text-xs text-slate-400">Video</div>
                    </div>
                    <button
                        type="button"
                        onClick={() => onJumpLive("waitlist")}
                        className="rounded-xl bg-[#070b1a] border border-white/10 p-2"
                    >
                        <div className="text-base font-bold text-amber-400">{sessions.waitlistDepth}</div>
                        <div className="text-xs text-slate-400">Queue</div>
                    </button>
                </div>
            </div>

            {/* Today's Revenue & Wallets */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                        Today&apos;s Revenue &amp; Wallets
                    </span>
                    <span className="text-xs text-slate-400">Failed 24h: {finance.failedTx24h}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-[#070b1a] border border-white/10 p-2.5">
                        <div className="text-base font-bold text-white">
                            ₹{(finance.todayRevenue || 0).toLocaleString("en-IN")}
                        </div>
                        <div className="text-xs text-slate-400">
                            Platform Share: ₹{(finance.todayPlatformShare || 0).toLocaleString("en-IN")}
                        </div>
                    </div>
                    <div className="rounded-xl bg-[#070b1a] border border-white/10 p-2.5">
                        <div className="text-base font-bold text-white">
                            ₹{(finance.totalUserWallets || 0).toLocaleString("en-IN")}
                        </div>
                        <div className="text-xs text-slate-400">Locked User Wallets</div>
                    </div>
                </div>
            </div>

            {/* Recent First Logins */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1229] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-sky-400" />
                        Recent First Logins ({firstLogins.todayCount} today)
                    </span>
                    <button
                        type="button"
                        onClick={() => onJumpUsers("first_today")}
                        className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                    >
                        All →
                    </button>
                </div>
                <div className="divide-y divide-white/5">
                    {firstLogins.recent?.length ? (
                        firstLogins.recent.map((u) => (
                            <button
                                key={u._id}
                                type="button"
                                onClick={() => onSelectUser(u._id)}
                                className="w-full text-left py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.02] rounded-lg px-1"
                            >
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-white truncate">
                                        {u.name || "New User"}
                                    </div>
                                    <div className="text-xs text-slate-400 truncate">
                                        {u.phone || u.email || "No contact"} •{" "}
                                        {new Date(u.firstLoginAt || u.createdAt).toLocaleTimeString([], {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                        })}
                                    </div>
                                </div>
                                <div className="text-right shrink-0 space-y-0.5">
                                    <div className="text-xs font-bold text-emerald-400">
                                        ₹{(u.walletBalance || 0).toLocaleString("en-IN")}
                                    </div>
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] text-slate-300">
                                        {u.firstLoginPlatform || "Website"} · {u.resolvedOs || "Web"}
                                    </span>
                                </div>
                            </button>
                        ))
                    ) : (
                        <div className="text-xs text-slate-400 py-4 text-center">No recent logins found.</div>
                    )}
                </div>
            </div>
        </div>
    );
}
