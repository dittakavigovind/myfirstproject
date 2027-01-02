"use client";

import { Suspense, useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/api";
import { Lock, ArrowRight, Loader2, ShieldCheck, ClipboardPaste } from "lucide-react";
import { TermsModal, PrivacyModal } from "./LegalModals";
import AppLogo from "@/components/AppLogo";

const PENDING_AUTH_STORAGE_KEY = "way2astro_pending_otp_auth";
const PENDING_AUTH_TTL_MS = 10 * 60 * 1000;

const COUNTRY_CODES = [
    { code: '+91', iso: 'in', minLength: 10, maxLength: 10 },
    { code: '+1', iso: 'us', minLength: 10, maxLength: 10 },
    { code: '+1', iso: 'ca', minLength: 10, maxLength: 10 },
    { code: '+44', iso: 'gb', minLength: 10, maxLength: 10 },
    { code: '+81', iso: 'jp', minLength: 10, maxLength: 10 },
    { code: '+61', iso: 'au', minLength: 9, maxLength: 9 },
    { code: '+60', iso: 'my', minLength: 9, maxLength: 10 },
    { code: '+971', iso: 'ae', minLength: 9, maxLength: 9 },
    { code: '+65', iso: 'sg', minLength: 8, maxLength: 8 },
];

function savePendingAuth(phone, countryIso) {
    try {
        sessionStorage.setItem(
            PENDING_AUTH_STORAGE_KEY,
            JSON.stringify({ phone, countryIso, ts: Date.now() })
        );
    } catch {
        // Ignore storage errors in restricted WebViews
    }
}

function loadPendingAuth() {
    try {
        const raw = sessionStorage.getItem(PENDING_AUTH_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.phone || !parsed?.ts || Date.now() - parsed.ts > PENDING_AUTH_TTL_MS) {
            sessionStorage.removeItem(PENDING_AUTH_STORAGE_KEY);
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

function clearPendingAuth() {
    try {
        sessionStorage.removeItem(PENDING_AUTH_STORAGE_KEY);
    } catch {
        // Ignore storage errors
    }
}

function normalizePhoneInput(rawValue, country) {
    const trimmed = String(rawValue || "").trim();
    const hasPlusPrefix = trimmed.startsWith("+");
    let digits = trimmed.replace(/\D/g, "");
    const dialDigits = country.code.replace(/\D/g, "");

    // Strip leading country dial code when autofill includes +code or full international digits
    if (
        dialDigits &&
        digits.startsWith(dialDigits) &&
        (
            (hasPlusPrefix && digits.length > dialDigits.length) ||
            (digits.length > country.maxLength &&
                digits.slice(dialDigits.length).replace(/^0+/, "").length >= country.minLength)
        )
    ) {
        digits = digits.slice(dialDigits.length);
    }

    // Strip national trunk prefix '0' (e.g. 09948505111 -> 9948505111).
    // Do not silently truncate beyond country.maxLength so invalid/mismatched
    // international numbers fail validation instead of sending OTPs to wrong numbers.
    digits = digits.replace(/^0+/, "");

    return digits.slice(0, Math.max(15, country.maxLength));
}

function AuthPageContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [step, setStep] = useState(1);
    const [countryIso, setCountryIso] = useState("in");
    const [showCountryDropdown, setShowCountryDropdown] = useState(false);
    const [showTerms, setShowTerms] = useState(false);
    const [showPrivacy, setShowPrivacy] = useState(false);
    const dropdownRef = useRef(null);
    const otpInputRef = useRef(null);
    const cardRef = useRef(null);
    const verifyingRef = useRef(false);
    const lastAutoSubmittedOtpRef = useRef("");
    const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setShowCountryDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Track native soft keyboard visibility so the login card & submit button stay visible above it
    useEffect(() => {
        let isMounted = true;
        const listeners = [];

        const setupKeyboardListeners = async () => {
            if (typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.()) {
                try {
                    const { Keyboard } = await import("@capacitor/keyboard");
                    if (!isMounted) return;

                    const onShow = () => setIsKeyboardOpen(true);
                    const onHide = () => setIsKeyboardOpen(false);

                    listeners.push(await Keyboard.addListener("keyboardWillShow", onShow));
                    listeners.push(await Keyboard.addListener("keyboardDidShow", onShow));
                    listeners.push(await Keyboard.addListener("keyboardWillHide", onHide));
                    listeners.push(await Keyboard.addListener("keyboardDidHide", onHide));
                } catch {
                    // Fallback handled by focus listeners below
                }
            }
        };

        const handleFocusIn = (e) => {
            if (e.target?.tagName === "INPUT") {
                setIsKeyboardOpen(true);
            }
        };
        const handleFocusOut = () => {
            setTimeout(() => {
                const active = document.activeElement;
                if (!active || active.tagName !== "INPUT") {
                    setIsKeyboardOpen(false);
                }
            }, 80);
        };

        setupKeyboardListeners();
        document.addEventListener("focusin", handleFocusIn);
        document.addEventListener("focusout", handleFocusOut);

        return () => {
            isMounted = false;
            document.removeEventListener("focusin", handleFocusIn);
            document.removeEventListener("focusout", handleFocusOut);
            listeners.forEach((l) => {
                if (l && typeof l.remove === "function") l.remove();
            });
        };
    }, []);

    const [phone, setPhone] = useState("");
    const [otp, setOtp] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const { login } = useAuth();

    const currentCountry = COUNTRY_CODES.find(c => c.iso === countryIso) || COUNTRY_CODES[0];
    const countryCode = currentCountry.code;

    // Restore pending phone/step if user switched apps (e.g., to WhatsApp) and the WebView reloaded
    useEffect(() => {
        const pending = loadPendingAuth();
        if (pending?.phone) {
            if (pending.countryIso && COUNTRY_CODES.some(c => c.iso === pending.countryIso)) {
                setCountryIso(pending.countryIso);
            }
            setPhone(pending.phone);
            setStep(2);
        }
    }, []);

    const verifyOtpCode = useCallback(async (otpCode, phoneOverride, countryCodeOverride) => {
        const cleanOtp = String(otpCode || "").replace(/\D/g, "").slice(0, 6);
        if (cleanOtp.length < 4) {
            setError("Please enter a valid OTP");
            return;
        }
        if (verifyingRef.current) return;

        const activePhone = phoneOverride ?? phone;
        const activeCountryCode = countryCodeOverride ?? countryCode;
        if (!activePhone) {
            setError("Please enter your mobile number first");
            setStep(1);
            return;
        }

        verifyingRef.current = true;
        setLoading(true);
        setError("");

        try {
            const formattedPhone = activeCountryCode + activePhone;
            const response = await api.post("/auth/verify-whatsapp-otp", {
                mobile_number: formattedPhone,
                otp: cleanOtp
            });

            if (response.data.success) {
                clearPendingAuth();
                await login(response.data.token, response.data);
            }
        } catch (err) {
            setError(err.response?.data?.message || "Invalid OTP");
        } finally {
            verifyingRef.current = false;
            setLoading(false);
        }
    }, [phone, countryCode, login]);

    const applyOtpValue = useCallback((rawValue, phoneOverride, countryCodeOverride) => {
        const cleanOtp = String(rawValue || "").replace(/\D/g, "").slice(0, 6);
        setOtp(cleanOtp);
        if (cleanOtp.length < 6) {
            lastAutoSubmittedOtpRef.current = "";
            return;
        }
        if (cleanOtp !== lastAutoSubmittedOtpRef.current) {
            lastAutoSubmittedOtpRef.current = cleanOtp;
            verifyOtpCode(cleanOtp, phoneOverride, countryCodeOverride);
        }
    }, [verifyOtpCode]);

    // Support deep-link OTP prefill (e.g., https://way2astro.com/auth?otp=123456)
    useEffect(() => {
        const paramOtp = searchParams?.get("otp") || searchParams?.get("code");
        if (!paramOtp) return;

        const cleanOtp = paramOtp.replace(/\D/g, "").slice(0, 6);
        if (cleanOtp.length < 4) return;

        const pending = loadPendingAuth();
        const resolvedIso = pending?.countryIso && COUNTRY_CODES.some(c => c.iso === pending.countryIso)
            ? pending.countryIso
            : countryIso;
        const resolvedPhone = phone || pending?.phone || "";
        const resolvedCountryCode = (COUNTRY_CODES.find(c => c.iso === resolvedIso) || COUNTRY_CODES[0]).code;

        if (!phone && pending?.phone) {
            setCountryIso(resolvedIso);
            setPhone(pending.phone);
        }

        router.replace("/auth");

        if (resolvedPhone) {
            setStep(2);
            applyOtpValue(cleanOtp, resolvedPhone, resolvedCountryCode);
        } else {
            setOtp(cleanOtp);
        }
    }, [searchParams, phone, countryIso, router, applyOtpValue]);

    // Support WebOTP API (SMS OTPCredential) silently in supported WebViews/browsers
    useEffect(() => {
        if (step !== 2) return;
        if (typeof window === "undefined" || !("OTPCredential" in window) || !navigator.credentials?.get) {
            return;
        }

        const abortController = new AbortController();
        navigator.credentials
            .get({
                otp: { transport: ["sms"] },
                signal: abortController.signal,
            })
            .then((credential) => {
                const code = credential?.code?.replace(/\D/g, "").slice(0, 6);
                if (code) {
                    applyOtpValue(code);
                }
            })
            .catch(() => {
                // Ignore AbortError or unsupported WebView environments
            });

        return () => abortController.abort();
    }, [step, applyOtpValue]);

    const handlePasteOtp = async () => {
        setError("");
        try {
            if (!navigator.clipboard?.readText) {
                otpInputRef.current?.focus();
                return;
            }
            const text = await navigator.clipboard.readText();
            const match = text?.match(/\b\d{4,6}\b/);
            const extracted = (match ? match[0] : text?.replace(/\D/g, ""))?.slice(0, 6) || "";
            if (extracted.length >= 4) {
                applyOtpValue(extracted);
            } else {
                setError("No 6-digit OTP found in clipboard");
                otpInputRef.current?.focus();
            }
        } catch {
            otpInputRef.current?.focus();
        }
    };

    const handleSendOtp = async (e) => {
        e.preventDefault();
        if (phone.length < currentCountry.minLength || phone.length > currentCountry.maxLength) {
            const digitStr = currentCountry.minLength === currentCountry.maxLength 
                ? currentCountry.minLength 
                : `${currentCountry.minLength}-${currentCountry.maxLength}`;
            setError(`Please enter a valid ${digitStr}-digit mobile number`);
            return;
        }

        setLoading(true);
        setError("");

        try {
            const formattedPhone = countryCode + phone;
            await api.post("/auth/send-whatsapp-otp", { mobile_number: formattedPhone });
            savePendingAuth(phone, countryIso);
            lastAutoSubmittedOtpRef.current = "";
            setOtp("");
            setStep(2);
        } catch (err) {
            console.error("Send OTP Error:", err.response?.data || err.message);
            const serverMsg = err.response?.data?.message;
            const serverDetail = err.response?.data?.error;
            if (err.code === "ECONNABORTED" || err.message === "Network Error") {
                setError("Unable to reach server. Please check your internet connection and try again.");
            } else if (serverMsg && serverDetail && serverMsg === "Failed to send OTP") {
                setError(`${serverMsg}: ${serverDetail}`);
            } else {
                setError(serverMsg || "Failed to send OTP");
            }
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        await verifyOtpCode(otp);
    };

    // Ensure the card and submit button remain scrolled into view whenever the keyboard is open
    useEffect(() => {
        if (!isKeyboardOpen) return;
        const timer = setTimeout(() => {
            cardRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
        }, 120);
        return () => clearTimeout(timer);
    }, [isKeyboardOpen, step]);

    return (
        <div className="h-full w-full relative overflow-y-auto overflow-x-hidden bg-[#050716] select-none">
            {/* iOS Dynamic Ambient Nebula Background */}
            <div className="pointer-events-none fixed inset-0 overflow-hidden">
                <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-violet-600/25 blur-[120px] animate-pulse" style={{ animationDuration: '8s' }} />
                <div className="absolute top-1/3 -right-24 w-80 h-80 rounded-full bg-amber-500/15 blur-[100px]" />
                <div className="absolute -bottom-24 -left-20 w-80 h-80 rounded-full bg-indigo-600/20 blur-[110px]" />
                {/* Subtle Starfield Grid Overlay */}
                <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:24px_24px] opacity-40" />
            </div>

            <div className={`relative z-10 min-h-full flex flex-col justify-between px-6 transition-all duration-200 ${isKeyboardOpen ? 'py-3 gap-3' : 'py-6 sm:py-8 gap-4'}`}>
                {/* Top Bar / Safe Area Spacer */}
                <div className="pt-safe flex items-center justify-between text-xs text-white/50">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 backdrop-blur-md">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                        Vedic Sanctuary
                    </span>
                    <span className="text-[11px] font-medium tracking-wider text-slate-400">Way2Astro</span>
                </div>

                {/* Main Content Area */}
                <motion.div
                    initial={{ opacity: 0, y: 24, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full max-w-sm mx-auto my-auto"
                >
                    {/* Brand Identity / Emblem */}
                    <div className={`text-center transition-all duration-200 ${isKeyboardOpen ? 'mb-3.5' : 'mb-7'}`}>
                        <div className={`relative inline-flex items-center justify-center transition-all duration-200 ${isKeyboardOpen ? 'mb-2' : 'mb-4'}`}>
                            {/* Outer Glow Halo */}
                            <div className="absolute inset-0 rounded-[28px] bg-gradient-to-tr from-amber-500/50 via-rose-500/30 to-amber-300/40 blur-xl opacity-75 animate-pulse" />
                            
                            {/* Squircle App Icon Badge */}
                            <div className={`relative bg-gradient-to-b from-white/20 to-white/5 p-[1.5px] shadow-[0_12px_36px_rgba(249,115,22,0.35)] backdrop-blur-xl transition-all duration-200 ${isKeyboardOpen ? 'w-12 h-12 rounded-[16px]' : 'w-20 h-20 rounded-[26px]'}`}>
                                <AppLogo
                                    alt="Way2Astro"
                                    width={80}
                                    height={80}
                                    className={`w-full h-full object-cover ${isKeyboardOpen ? 'rounded-[14px]' : 'rounded-[24px]'}`}
                                    loading="eager"
                                />
                            </div>
                        </div>

                        <h1 className={`font-extrabold text-white tracking-tight bg-gradient-to-b from-white via-slate-100 to-slate-300 bg-clip-text text-transparent transition-all duration-200 ${isKeyboardOpen ? 'text-2xl' : 'text-3xl'}`}>
                            Way2Astro
                        </h1>
                        <p className={`uppercase text-violet-300/80 font-semibold transition-all duration-200 ${isKeyboardOpen ? 'text-[10px] tracking-[0.2em] mt-0.5' : 'text-xs tracking-[0.25em] mt-1.5'}`}>
                            Your Personal Cosmic Guide
                        </p>
                    </div>

                    {/* Ultra-Modern Frosted Glass Card */}
                    <div
                        ref={cardRef}
                        className={`relative rounded-[28px] backdrop-blur-2xl bg-white/[0.05] border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.6)] transition-all duration-200 ${isKeyboardOpen ? 'p-5' : 'p-6 sm:p-7'}`}
                    >
                        {/* Top Specular Rim Light */}
                        <div className="absolute top-0 inset-x-6 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent" />

                    {error && (
                        <motion.div 
                            initial={{ opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs font-medium text-center backdrop-blur-md"
                        >
                            {error}
                        </motion.div>
                    )}

                    <AnimatePresence mode="wait">
                        {step === 1 ? (
                            <motion.form
                                key="step1"
                                initial={{ opacity: 0, x: -16 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -16 }}
                                transition={{ duration: 0.25, ease: "easeOut" }}
                                onSubmit={handleSendOtp}
                                className={isKeyboardOpen ? "space-y-4" : "space-y-5"}
                            >
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-2">
                                        Mobile Number
                                    </label>
                                    
                                    {/* Glass Input Group */}
                                    <div className="flex items-center rounded-2xl bg-black/25 border border-white/10 focus-within:border-violet-400/60 focus-within:ring-4 focus-within:ring-violet-500/20 transition-all p-1">
                                        {/* Country Code Picker */}
                                        <div className="relative shrink-0" ref={dropdownRef}>
                                            <button 
                                                type="button"
                                                onClick={() => setShowCountryDropdown(!showCountryDropdown)}
                                                className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-white font-semibold text-sm transition-all"
                                            >
                                                <img 
                                                    src={`https://flagcdn.com/w20/${currentCountry.iso}.png`} 
                                                    alt="flag" 
                                                    className="w-4 h-3 object-cover rounded-xs" 
                                                />
                                                <span className="text-xs">{countryCode}</span>
                                                <svg width="8" height="5" viewBox="0 0 8 5" fill="none" className="text-white/60">
                                                    <path d="M1 1L4 4L7 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                                </svg>
                                            </button>
                                            
                                            <AnimatePresence>
                                                {showCountryDropdown && (
                                                    <motion.div 
                                                        initial={{ opacity: 0, y: 6, scale: 0.95 }}
                                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                                        exit={{ opacity: 0, y: 6, scale: 0.95 }}
                                                        className="absolute top-full left-0 mt-2 w-36 max-h-52 overflow-y-auto bg-[#0d122e] border border-white/15 rounded-2xl shadow-2xl z-50 py-1.5 backdrop-blur-xl"
                                                    >
                                                        {COUNTRY_CODES.map(c => (
                                                            <button
                                                                key={`${c.iso}-${c.code}`}
                                                                type="button"
                                                                onClick={() => {
                                                                    setCountryIso(c.iso);
                                                                    setPhone("");
                                                                    setShowCountryDropdown(false);
                                                                }}
                                                                className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-white/[0.08] transition-colors"
                                                            >
                                                                <img src={`https://flagcdn.com/w20/${c.iso}.png`} alt={c.iso} className="w-4 h-3 object-cover rounded-xs" />
                                                                <span className="text-xs font-semibold text-white">{c.code}</span>
                                                            </button>
                                                        ))}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>

                                        {/* Input */}
                                        <input
                                            type="tel"
                                            name="tel"
                                            autoComplete="tel-national"
                                            value={phone}
                                            onChange={(e) => {
                                                setPhone(normalizePhoneInput(e.target.value, currentCountry));
                                            }}
                                            placeholder="WhatsApp number"
                                            className="w-full bg-transparent px-3 py-2.5 text-white font-medium text-base placeholder:text-slate-500 placeholder:text-sm focus:outline-none"
                                            disabled={loading}
                                            inputMode="numeric"
                                        />
                                    </div>
                                    <p className="text-[11px] text-slate-400/90 mt-2 text-center flex items-center justify-center gap-1.5">
                                        <ShieldCheck size={13} className="text-violet-400" />
                                        Instant OTP via WhatsApp
                                    </p>
                                </div>

                                {/* iOS Gradient Action Button */}
                                <motion.button
                                    whileTap={{ scale: 0.98 }}
                                    type="submit"
                                    disabled={loading || phone.length < currentCountry.minLength || phone.length > currentCountry.maxLength}
                                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-indigo-600 to-violet-700 text-white font-bold text-sm tracking-wide shadow-[0_8px_25px_rgba(124,58,237,0.45)] hover:shadow-[0_8px_30px_rgba(124,58,237,0.6)] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:shadow-none active:scale-[0.98]"
                                >
                                    {loading ? (
                                        <Loader2 size={18} className="animate-spin text-white" />
                                    ) : (
                                        <>
                                            Continue <ArrowRight size={16} />
                                        </>
                                    )}
                                </motion.button>
                            </motion.form>
                        ) : (
                            <motion.form
                                key="step2"
                                initial={{ opacity: 0, x: 16 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 16 }}
                                transition={{ duration: 0.25, ease: "easeOut" }}
                                onSubmit={handleVerifyOtp}
                                className={isKeyboardOpen ? "space-y-4" : "space-y-5"}
                            >
                                <div>
                                    <div className="flex justify-between items-center mb-2">
                                        <label className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                                            Verification Code
                                        </label>
                                        <button 
                                            type="button" 
                                            onClick={() => {
                                                clearPendingAuth();
                                                lastAutoSubmittedOtpRef.current = "";
                                                setOtp("");
                                                setError("");
                                                setStep(1);
                                            }} 
                                            className="text-xs text-violet-400 font-semibold hover:underline"
                                        >
                                            Change
                                        </button>
                                    </div>
                                    
                                    <div className="relative rounded-2xl bg-black/25 border border-white/10 focus-within:border-amber-400/60 focus-within:ring-4 focus-within:ring-amber-500/20 transition-all p-1 flex items-center">
                                        <div className="pl-3 pr-2 text-amber-400">
                                            <Lock size={18} />
                                        </div>
                                        <input
                                            ref={otpInputRef}
                                            type="text"
                                            name="otp"
                                            autoComplete="one-time-code"
                                            value={otp}
                                            onChange={(e) => applyOtpValue(e.target.value)}
                                            placeholder="• • • • • •"
                                            className="w-full min-w-0 bg-transparent py-2.5 text-white tracking-[0.3em] font-extrabold text-xl placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 placeholder:text-sm focus:outline-none"
                                            disabled={loading}
                                            maxLength={6}
                                            inputMode="numeric"
                                            autoFocus
                                        />
                                        <button
                                            type="button"
                                            onClick={handlePasteOtp}
                                            disabled={loading}
                                            className="shrink-0 mr-1.5 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-semibold text-amber-300 transition-colors disabled:opacity-50"
                                            title="Paste OTP from clipboard"
                                        >
                                            <ClipboardPaste size={13} />
                                            Paste
                                        </button>
                                    </div>
                                    <p className="text-[11px] text-slate-400/90 mt-2 text-center">
                                        Sent to <span className="text-white font-medium">{countryCode} {phone}</span>
                                    </p>
                                </div>

                                <motion.button
                                    whileTap={{ scale: 0.98 }}
                                    type="submit"
                                    disabled={loading || otp.length < 4}
                                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 text-white font-bold text-sm tracking-wide shadow-[0_8px_25px_rgba(245,158,11,0.4)] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:shadow-none active:scale-[0.98]"
                                >
                                    {loading ? <Loader2 size={18} className="animate-spin text-white" /> : "Verify & Enter"}
                                </motion.button>
                            </motion.form>
                        )}
                    </AnimatePresence>
                </div>
            </motion.div>

            {/* Bottom Safe Area / Legal Links */}
            <div className={`text-center ${isKeyboardOpen ? 'pb-1' : 'pb-safe'}`}>
                <p className="text-[11px] text-slate-400/80 leading-relaxed font-medium">
                    By signing in, you agree to our{" "}
                    <button type="button" onClick={() => setShowTerms(true)} className="text-violet-300 font-semibold underline decoration-violet-500/40 underline-offset-2">
                        Terms
                    </button>{" "}
                    and{" "}
                    <button type="button" onClick={() => setShowPrivacy(true)} className="text-violet-300 font-semibold underline decoration-violet-500/40 underline-offset-2">
                        Privacy Policy
                    </button>
                </p>
            </div>
            </div>

            {/* Legal Modals */}
            <TermsModal isOpen={showTerms} onClose={() => setShowTerms(false)} />
            <PrivacyModal isOpen={showPrivacy} onClose={() => setShowPrivacy(false)} />
        </div>
    );
}

export default function AuthPage() {
    return (
        <Suspense fallback={<div className="min-h-[100dvh] bg-[#050716]" />}>
            <AuthPageContent />
        </Suspense>
    );
}
