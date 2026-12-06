"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "../../context/AuthContext";
import API from "../../lib/api";
import toast from "react-hot-toast";
import {
    Zap,
    MessageSquare,
    Sparkles,
    Users,
    Shield,
    RefreshCw,
    Lock,
    Monitor,
    LogOut,
    Loader2,
} from "lucide-react";

import PulseTab from "./components/PulseTab";
import LiveOpsTab from "./components/LiveOpsTab";
import AstrosTab from "./components/AstrosTab";
import UsersTab from "./components/UsersTab";
import OpsPayTab from "./components/OpsPayTab";

const ADMIN_ROLES = ["admin", "manager", "super_admin", "support_admin", "finance_admin"];

export default function AdminMobilePage() {
    const { user, loading: authLoading, login, sendOtp, verifyOtp, logout } = useAuth();

    const [activeTab, setActiveTab] = useState("pulse");
    const [liveFilter, setLiveFilter] = useState("active");
    const [astroFilter, setAstroFilter] = useState("all");
    const [userFilter, setUserFilter] = useState("all");
    const [selectedUserId, setSelectedUserId] = useState(null);

    const [summary, setSummary] = useState(null);
    const [syncing, setSyncing] = useState(false);

    // Inline admin login state
    const [loginMode, setLoginMode] = useState("otp"); // 'otp' | 'email'
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [countryCode, setCountryCode] = useState("+91");
    const [phone, setPhone] = useState("");
    const [otp, setOtp] = useState("");
    const [otpSent, setOtpSent] = useState(false);
    const [loginBusy, setLoginBusy] = useState(false);

    const isAuthorized = Boolean(user && ADMIN_ROLES.includes(user.role));

    const fetchSummary = useCallback(async (showToast = false) => {
        if (!isAuthorized) return;
        setSyncing(true);
        try {
            const { data } = await API.get("/mobile-admin/summary");
            if (data.success) {
                setSummary(data.data);
                if (showToast) toast.success("Synced live stats");
            }
        } catch (err) {
            if (showToast) toast.error("Failed to sync live stats");
        } finally {
            setSyncing(false);
        }
    }, [isAuthorized]);

    useEffect(() => {
        if (!isAuthorized) return;
        fetchSummary(false);
        const interval = setInterval(() => fetchSummary(false), 30000);
        return () => clearInterval(interval);
    }, [isAuthorized, fetchSummary]);

    const handleInlineLogin = async (e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        const submitEmail = (email || String(formData.get("email") || "")).trim();
        const submitPassword = password || String(formData.get("password") || "");
        if (!submitEmail || !submitPassword) {
            toast.error("Enter admin email and password");
            return;
        }
        setLoginBusy(true);
        const res = await login(submitEmail, submitPassword, "/admin-mobile");
        setLoginBusy(false);
        if (!res?.success) {
            toast.error(res?.message || "Invalid credentials");
        }
    };

    const formatFullPhone = (rawPhone) => {
        const cleaned = String(rawPhone || "").trim().replace(/\s+/g, "");
        if (!cleaned) return "";
        if (cleaned.startsWith("+")) return cleaned;
        return `${countryCode}${cleaned.replace(/^0+/, "")}`;
    };

    const handleSendAdminOtp = async () => {
        const fullPhone = formatFullPhone(phone);
        if (!fullPhone || fullPhone.replace(/\D/g, "").length < 10) {
            toast.error("Enter a valid mobile number");
            return;
        }
        setLoginBusy(true);
        const res = await sendOtp(fullPhone);
        setLoginBusy(false);
        if (res?.success) {
            setOtpSent(true);
            toast.success("OTP sent to WhatsApp");
        } else {
            toast.error(res?.message || "Failed to send OTP");
        }
    };

    const handleVerifyAdminOtp = async (e) => {
        e.preventDefault();
        const fullPhone = formatFullPhone(phone);
        if (!fullPhone || !otp.trim()) {
            toast.error("Enter mobile number and OTP");
            return;
        }
        setLoginBusy(true);
        const res = await verifyOtp(fullPhone, otp.trim(), "/admin-mobile");
        setLoginBusy(false);
        if (!res?.success) {
            toast.error(res?.message || "Invalid OTP");
        }
    };

    if (authLoading) {
        return (
            <div className="fixed inset-0 z-[200] bg-[#050716] text-slate-200 flex items-center justify-center gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" /> Loading Admin Ops...
            </div>
        );
    }

    if (!user) {
        return (
            <div className="fixed inset-0 z-[200] bg-[#050716] text-slate-100 flex items-center justify-center p-4">
                <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#0d1229] p-6 space-y-4 shadow-2xl">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center font-bold text-white text-sm">
                            W2
                        </div>
                        <div>
                            <h1 className="text-base font-bold text-white">Way2Astro Admin Ops</h1>
                            <p className="text-xs text-slate-400">Sign in with your admin account</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#070b1a] border border-white/10">
                        <button
                            type="button"
                            onClick={() => setLoginMode("otp")}
                            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                                loginMode === "otp" ? "bg-indigo-600 text-white" : "text-slate-400"
                            }`}
                        >
                            WhatsApp OTP
                        </button>
                        <button
                            type="button"
                            onClick={() => setLoginMode("email")}
                            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                                loginMode === "email" ? "bg-indigo-600 text-white" : "text-slate-400"
                            }`}
                        >
                            Email &amp; Password
                        </button>
                    </div>

                    {loginMode === "otp" ? (
                        <form onSubmit={handleVerifyAdminOtp} className="space-y-3.5">
                            <label className="block space-y-1 text-xs">
                                <span className="text-slate-400">Mobile Number</span>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={countryCode}
                                        onChange={(e) => setCountryCode(e.target.value)}
                                        className="w-16 px-2.5 py-2.5 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs text-center focus:outline-none focus:border-indigo-500"
                                    />
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        value={phone}
                                        onChange={(e) => setPhone(e.target.value)}
                                        placeholder="9876543210"
                                        className="flex-1 px-3 py-2.5 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs focus:outline-none focus:border-indigo-500"
                                    />
                                </div>
                            </label>

                            <div className="flex items-end gap-2">
                                <label className="flex-1 space-y-1 text-xs">
                                    <span className="text-slate-400">OTP</span>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={otp}
                                        onChange={(e) => setOtp(e.target.value)}
                                        placeholder="123456"
                                        className="w-full px-3 py-2.5 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs tracking-widest focus:outline-none focus:border-indigo-500"
                                    />
                                </label>
                                <button
                                    type="button"
                                    disabled={loginBusy}
                                    onClick={handleSendAdminOtp}
                                    className="px-3.5 py-2.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 text-indigo-300 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                                >
                                    {otpSent ? "Resend OTP" : "Send OTP"}
                                </button>
                            </div>

                            <button
                                type="submit"
                                disabled={loginBusy}
                                className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                                {loginBusy ? "Verifying..." : "Verify & Sign In"}
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={handleInlineLogin} className="space-y-3.5">
                            <label className="block space-y-1 text-xs">
                                <span className="text-slate-400">Admin Email</span>
                                <input
                                    name="email"
                                    type="email"
                                    autoComplete="username"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="admin@way2astro.com"
                                    className="w-full px-3 py-2.5 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs focus:outline-none focus:border-indigo-500 [&:-webkit-autofill]:shadow-[inset_0_0_0px_1000px_#070b1a] [&:-webkit-autofill]:[-webkit-text-fill-color:#ffffff]"
                                />
                            </label>

                            <label className="block space-y-1 text-xs">
                                <span className="text-slate-400">Password</span>
                                <input
                                    name="password"
                                    type="password"
                                    autoComplete="current-password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="w-full px-3 py-2.5 rounded-xl bg-[#070b1a] border border-white/15 text-white text-xs focus:outline-none focus:border-indigo-500 [&:-webkit-autofill]:shadow-[inset_0_0_0px_1000px_#070b1a] [&:-webkit-autofill]:[-webkit-text-fill-color:#ffffff]"
                                />
                            </label>

                            <button
                                type="submit"
                                disabled={loginBusy}
                                className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                                {loginBusy ? "Signing in..." : "Sign In to Admin Ops"}
                            </button>
                        </form>
                    )}
                </div>
            </div>
        );
    }

    if (!isAuthorized) {
        return (
            <div className="fixed inset-0 z-[200] bg-[#050716] text-slate-100 flex items-center justify-center p-4">
                <div className="w-full max-w-sm rounded-3xl border border-red-500/30 bg-[#0d1229] p-6 text-center space-y-3">
                    <Lock className="w-10 h-10 text-red-400 mx-auto" />
                    <h2 className="text-sm font-bold text-white">Admin Access Required</h2>
                    <p className="text-xs text-slate-400">
                        Signed in as <b>{user.email || user.phone}</b> ({user.role}). Admin privileges are required.
                    </p>
                    <div className="flex gap-2 pt-2">
                        <Link
                            href="/"
                            className="flex-1 py-2 rounded-xl border border-white/15 text-xs text-slate-200 text-center"
                        >
                            Home
                        </Link>
                        <button
                            type="button"
                            onClick={logout}
                            className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold"
                        >
                            Switch Account
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const stuckBadge = summary?.sessions?.stuckCount || 0;

    return (
        <div className="fixed inset-0 z-[200] bg-[#02040d] flex justify-center">
            <div className="w-full max-w-[460px] h-full bg-[#050716] text-slate-100 flex flex-col sm:border-x sm:border-white/10 shadow-2xl">
                {/* Top App Header */}
                <header className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 border-b border-white/10 bg-[#090d20] flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                            W2
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <span className="font-bold text-sm text-white truncate">Admin Ops</span>
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white/10 text-indigo-300 border border-white/10">
                                    {user.role}
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                                <span>
                                    Sockets: {summary?.sockets?.totalConnections ?? "—"} (
                                    {summary?.sockets?.astrologerConnections ?? 0} astros)
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => fetchSummary(true)}
                            disabled={syncing}
                            title="Refresh"
                            className="px-2.5 py-1.5 rounded-xl border border-white/15 bg-[#0d1229] text-xs font-medium text-slate-200 flex items-center gap-1"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                            Sync
                        </button>
                        <Link
                            href="/admin"
                            title="Desktop Admin"
                            className="p-2 rounded-xl border border-white/15 bg-[#0d1229] text-slate-300"
                        >
                            <Monitor className="w-3.5 h-3.5" />
                        </Link>
                        <button
                            type="button"
                            onClick={logout}
                            title="Sign Out"
                            className="p-2 rounded-xl border border-white/15 bg-[#0d1229] text-slate-300"
                        >
                            <LogOut className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </header>

                {/* Scrollable Body */}
                <main className="flex-1 overflow-y-auto px-3.5 pt-3.5">
                    {activeTab === "pulse" && (
                        <PulseTab
                            summary={summary}
                            onJumpLive={(f) => {
                                setLiveFilter(f);
                                setActiveTab("live");
                            }}
                            onJumpAstros={(f) => {
                                setAstroFilter(f);
                                setActiveTab("astros");
                            }}
                            onJumpUsers={(f) => {
                                setUserFilter(f);
                                setActiveTab("users");
                            }}
                            onSelectUser={(uid) => {
                                setSelectedUserId(uid);
                                setActiveTab("users");
                            }}
                        />
                    )}

                    {activeTab === "live" && (
                        <LiveOpsTab
                            filter={liveFilter}
                            setFilter={setLiveFilter}
                            onRefreshSummary={() => fetchSummary(false)}
                        />
                    )}

                    {activeTab === "astros" && (
                        <AstrosTab
                            filter={astroFilter}
                            setFilter={setAstroFilter}
                            onRefreshSummary={() => fetchSummary(false)}
                        />
                    )}

                    {activeTab === "users" && (
                        <UsersTab
                            filter={userFilter}
                            setFilter={setUserFilter}
                            selectedUserId={selectedUserId}
                            clearSelectedUser={() => setSelectedUserId(null)}
                            onRefreshSummary={() => fetchSummary(false)}
                        />
                    )}

                    {activeTab === "ops" && <OpsPayTab />}
                </main>

                {/* 5-Tab Bottom Navigation */}
                <nav className="border-t border-white/10 bg-[#090d20] px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1 shrink-0">
                    {[
                        { id: "pulse", label: "Pulse", Icon: Zap },
                        { id: "live", label: "Live Ops", Icon: MessageSquare, badge: stuckBadge },
                        { id: "astros", label: "Astros", Icon: Sparkles },
                        { id: "users", label: "Users", Icon: Users },
                        { id: "ops", label: "Pay/Alerts", Icon: Shield },
                    ].map(({ id, label, Icon, badge }) => {
                        const active = activeTab === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                onClick={() => setActiveTab(id)}
                                className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-medium transition-colors ${
                                    active
                                        ? "bg-indigo-600 text-white"
                                        : "text-slate-400 hover:text-slate-200"
                                }`}
                            >
                                <Icon className="w-4 h-4 mb-0.5" />
                                <span>{label}</span>
                                {badge > 0 && (
                                    <span className="absolute top-0.5 right-2 px-1.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                                        {badge}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </nav>
            </div>
        </div>
    );
}
