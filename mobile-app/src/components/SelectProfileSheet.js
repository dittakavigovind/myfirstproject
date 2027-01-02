"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
    X,
    Check,
    Plus,
    Trash2,
    Heart,
    MessageSquare,
    Phone,
    ArrowLeft,
    Calendar,
    Clock,
    MapPin,
    User,
    Loader2,
    Sparkles,
    Pencil
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/api";
import LocationSearch from "@/components/LocationSearch";
import toast from "react-hot-toast";

const toDateStr = (val) => {
    if (!val) return "";
    if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}/.test(val)) {
        return val.slice(0, 10);
    }
    const d = new Date(val);
    if (isNaN(d.getTime())) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const formatDisplayDateTime = (dateVal, timeVal) => {
    let datePart = "";
    const dateStr = toDateStr(dateVal);
    if (dateStr) {
        const [y, m, d] = dateStr.split("-").map(Number);
        const dateObj = new Date(y, (m || 1) - 1, d || 1);
        datePart = dateObj.toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            year: "numeric"
        });
    }

    let timePart = "";
    if (timeVal && typeof timeVal === "string") {
        const clean = timeVal.trim();
        const match = clean.match(/^(\d{1,2}):(\d{2})/);
        if (match) {
            let hours = parseInt(match[1], 10);
            const mins = match[2];
            const ampm = hours >= 12 ? "PM" : "AM";
            hours = hours % 12 || 12;
            timePart = `${String(hours).padStart(2, "0")}:${mins} ${ampm}`;
        } else {
            timePart = clean;
        }
    }

    if (datePart && timePart) return `${datePart}, ${timePart}`;
    return datePart || timePart || "Birth time not set";
};

const normalizeGender = (g) => {
    const val = typeof g === "string" ? g.trim().toLowerCase() : "";
    if (val === "male" || val === "boy") return "male";
    if (val === "female" || val === "girl") return "female";
    if (val === "other") return "other";
    return "";
};

const genderLabel = (g) => {
    const n = normalizeGender(g);
    if (n === "male") return "Boy";
    if (n === "female") return "Girl";
    if (n === "other") return "Other";
    return "";
};

const buildSelfProfile = (user) => {
    if (!user) return null;
    const bd = user.birthDetails || {};
    return {
        id: "self",
        isSelf: true,
        name: (user.name && user.name !== "User" ? user.name : "Self").trim(),
        gender: normalizeGender(user.gender),
        date: toDateStr(bd.date || bd.dob),
        time: bd.time || bd.tob || "",
        place: bd.place || bd.pob || "",
        lat: bd.lat ?? bd.latitude ?? undefined,
        lng: bd.lng ?? bd.longitude ?? undefined,
        timezone: bd.timezone ? parseFloat(bd.timezone) : 5.5
    };
};

const mapSavedChart = (chart) => ({
    id: String(chart._id),
    _id: String(chart._id),
    isSelf: false,
    name: (chart.name || "").trim(),
    gender: normalizeGender(chart.gender),
    date: toDateStr(chart.date),
    time: chart.time || "",
    place: chart.place || "",
    lat: chart.lat ?? undefined,
    lng: chart.lng ?? undefined,
    timezone: chart.timezone ? parseFloat(chart.timezone) : 5.5,
    hasSession: Boolean(chart.hasSession)
});

export default function SelectProfileSheet({
    isOpen,
    onClose,
    mode = "chat", // "chat" | "call"
    onConfirm,
    submitting = false,
    astrologerName = "",
    errorMessage = ""
}) {
    const { user, setUser } = useAuth();
    const [mounted, setMounted] = useState(false);
    const [view, setView] = useState("select"); // "select" | "add" | "edit"
    const [editingProfileId, setEditingProfileId] = useState(null);
    const [selectedIds, setSelectedIds] = useState(["self"]);
    const [isMatchMaking, setIsMatchMaking] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);

    // Add Profile Form State
    const [formData, setFormData] = useState({
        name: "",
        gender: "",
        date: "",
        time: "",
        place: "",
        lat: "",
        lng: "",
        timezone: 5.5
    });
    const [formError, setFormError] = useState("");
    const [savingProfile, setSavingProfile] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    // Refresh user profile silently on open so web-added savedCharts stay synced
    useEffect(() => {
        if (!isOpen) return;
        setView("select");
        setEditingProfileId(null);
        setSelectedIds(["self"]);
        setIsMatchMaking(false);
        setConfirmDeleteId(null);
        setFormError("");

        let cancelled = false;
        api.get("/auth/me", {
            headers: { "X-Silent-Error": "true" },
            silent: true
        })
            .then((res) => {
                if (!cancelled && res.data && res.data._id) {
                    setUser((prev) => ({
                        ...res.data,
                        unreadNotifications: prev?.unreadNotifications
                    }));
                }
            })
            .catch(() => {
                // Keep cached user profile if silent refresh fails
            });

        return () => {
            cancelled = true;
        };
    }, [isOpen, setUser]);

    const selfProfile = useMemo(() => buildSelfProfile(user), [user]);
    const savedProfiles = useMemo(
        () => (Array.isArray(user?.savedCharts) ? user.savedCharts.map(mapSavedChart) : []),
        [user?.savedCharts]
    );

    const allProfiles = useMemo(() => {
        const list = [];
        if (selfProfile) list.push(selfProfile);
        return list.concat(savedProfiles);
    }, [selfProfile, savedProfiles]);

    // Ensure selectedIds only holds valid IDs if a profile was deleted externally
    useEffect(() => {
        setSelectedIds((prev) => prev.filter((id) => allProfiles.some((p) => p.id === id)));
    }, [allProfiles]);

    const selectedProfiles = useMemo(
        () => allProfiles.filter((p) => selectedIds.includes(p.id)),
        [allProfiles, selectedIds]
    );

    const canMatchMake = useMemo(() => {
        if (selectedProfiles.length !== 2) return false;
        const g1 = normalizeGender(selectedProfiles[0].gender);
        const g2 = normalizeGender(selectedProfiles[1].gender);
        return (g1 === "male" && g2 === "female") || (g1 === "female" && g2 === "male");
    }, [selectedProfiles]);

    const matchHint = useMemo(() => {
        if (selectedProfiles.length < 2) {
            return "Select 2 profiles (1 Boy & 1 Girl) to enable Match Making / Gun Milan.";
        }
        const g1 = normalizeGender(selectedProfiles[0].gender);
        const g2 = normalizeGender(selectedProfiles[1].gender);
        if (!g1 || !g2) {
            return "One of the selected profiles is missing gender. Remove & re-add it with gender to enable Match Making.";
        }
        if (g1 === g2) {
            return "Match Making / Gun Milan requires 1 Boy & 1 Girl profile.";
        }
        return "Compare Ashta Koot Gun Milan (36 points) & both charts.";
    }, [selectedProfiles]);

    // Automatically turn off Match Making if selection no longer qualifies
    useEffect(() => {
        if (!canMatchMake && isMatchMaking) {
            setIsMatchMaking(false);
        }
    }, [canMatchMake, isMatchMaking]);

    const toggleSelect = (profileId) => {
        if (confirmDeleteId === profileId) {
            setConfirmDeleteId(null);
            return;
        }
        setSelectedIds((prev) => {
            if (prev.includes(profileId)) {
                return prev.filter((id) => id !== profileId);
            }
            if (prev.length >= 2) {
                toast("You can select maximum 2 profiles at a time.", { icon: "ℹ️" });
                return prev;
            }
            return [...prev, profileId];
        });
    };

    const handleDeleteProfile = async (profileId) => {
        setDeletingId(profileId);
        try {
            const res = await api.delete(`/astro/delete-chart/${profileId}`);
            if (res.data?.success) {
                setUser((prev) => (prev ? { ...prev, savedCharts: res.data.data } : prev));
                setSelectedIds((prev) => prev.filter((id) => id !== profileId));
                setConfirmDeleteId(null);
                toast.success("Profile removed");
            } else {
                toast.error(res.data?.message || "Failed to remove profile");
            }
        } catch (err) {
            toast.error(err.response?.data?.message || "Failed to remove profile");
        } finally {
            setDeletingId(null);
        }
    };

    const resetAddForm = () => {
        setFormData({
            name: "",
            gender: "",
            date: "",
            time: "",
            place: "",
            lat: "",
            lng: "",
            timezone: 5.5
        });
        setFormError("");
    };

    const handleOpenAdd = () => {
        if (savedProfiles.length >= 2) {
            toast.error("Maximum 2 additional profiles allowed. Delete one to add a new profile.");
            return;
        }
        resetAddForm();
        setEditingProfileId(null);
        setView("add");
    };

    const handleOpenEdit = (profile) => {
        if (!profile || profile.isSelf || profile.hasSession) return;
        setFormData({
            name: profile.name || "",
            gender: normalizeGender(profile.gender),
            date: toDateStr(profile.date),
            time: profile.time || "",
            place: profile.place || "",
            lat: profile.lat ?? "",
            lng: profile.lng ?? "",
            timezone: profile.timezone || 5.5
        });
        setFormError("");
        setEditingProfileId(profile._id || profile.id);
        setView("edit");
    };

    const handleSaveNewProfile = async (e) => {
        e.preventDefault();
        setFormError("");

        const isEditingMode = view === "edit" && Boolean(editingProfileId);

        const trimmedName = formData.name.trim();
        if (trimmedName.length < 3) {
            setFormError("Name must be at least 3 characters.");
            return;
        }
        if (!formData.gender) {
            setFormError("Please select gender (Boy or Girl).");
            return;
        }
        if (!formData.date) {
            setFormError("Please select Date of Birth.");
            return;
        }
        if (!formData.time) {
            setFormError("Please select Time of Birth.");
            return;
        }
        if (!formData.place.trim() || !formData.lat || !formData.lng) {
            setFormError("Please search and select Place of Birth from the suggestions.");
            return;
        }

        setSavingProfile(true);
        try {
            const payload = {
                name: trimmedName,
                gender: formData.gender,
                date: formData.date,
                time: formData.time,
                place: formData.place.trim(),
                lat: Number(formData.lat),
                lng: Number(formData.lng),
                timezone: Number(formData.timezone) || 5.5
            };
            const res = isEditingMode
                ? await api.put(`/astro/update-chart/${editingProfileId}`, payload)
                : await api.post("/astro/save-chart", payload);
            if (res.data?.success && Array.isArray(res.data.data)) {
                const updatedCharts = res.data.data;
                setUser((prev) => (prev ? { ...prev, savedCharts: updatedCharts } : prev));
                if (!isEditingMode) {
                    // Auto-select the newly added profile if fewer than 2 are selected
                    const newestChart = updatedCharts[updatedCharts.length - 1];
                    if (newestChart?._id) {
                        setSelectedIds((prev) => {
                            if (prev.length >= 2) return prev;
                            const newId = String(newestChart._id);
                            return prev.includes(newId) ? prev : [...prev, newId];
                        });
                    }
                }
                toast.success(isEditingMode ? "Profile updated!" : "Profile added!");
                resetAddForm();
                setEditingProfileId(null);
                setView("select");
            } else {
                setFormError(res.data?.message || (isEditingMode ? "Failed to update profile." : "Failed to save profile."));
            }
        } catch (err) {
            setFormError(err.response?.data?.message || (isEditingMode ? "Failed to update profile. Please try again." : "Failed to save profile. Please try again."));
        } finally {
            setSavingProfile(false);
        }
    };

    const handleConfirm = () => {
        if (selectedProfiles.length < 1) {
            toast.error("Please select at least 1 profile.");
            return;
        }
        const payloadProfiles = selectedProfiles.map((p) => ({
            ...(p.isSelf ? {} : { profileId: p._id || p.id }),
            name: p.name,
            gender: p.gender,
            date: p.date,
            time: p.time,
            place: p.place,
            lat: p.lat,
            lng: p.lng,
            timezone: p.timezone || 5.5,
            isSelf: Boolean(p.isSelf)
        }));
        onConfirm?.({
            selectedProfiles: payloadProfiles,
            isMatchMaking: Boolean(canMatchMake && isMatchMaking)
        });
    };

    if (!mounted) return null;

    const isCallMode = mode === "call";
    const canAddMore = savedProfiles.length < 2;

    return createPortal(
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-end justify-center"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !submitting && !savingProfile) {
                            onClose?.();
                        }
                    }}
                >
                    <motion.div
                        initial={{ y: "100%" }}
                        animate={{ y: 0 }}
                        exit={{ y: "100%" }}
                        transition={{ type: "spring", damping: 28, stiffness: 280 }}
                        className="w-full max-w-md bg-[#0f1330] border-t border-white/15 rounded-t-[2rem] shadow-[0_-12px_40px_rgba(0,0,0,0.65)] text-white max-h-[90vh] flex flex-col overflow-hidden"
                        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }}
                    >
                        {/* Drag Handle */}
                        <div className="flex justify-center pt-3 pb-1 shrink-0">
                            <div className="w-11 h-1.5 rounded-full bg-white/20" />
                        </div>

                        {view === "select" ? (
                            <>
                                {/* Header */}
                                <div className="flex items-center justify-between px-5 pt-2 pb-3 shrink-0">
                                    <div>
                                        <h2 className="text-lg font-black tracking-tight text-white">
                                            Select profile
                                        </h2>
                                        <p className="text-[11px] text-slate-400 font-medium">
                                            {astrologerName
                                                ? `For ${isCallMode ? "call" : "chat"} with ${astrologerName} (Min 1, Max 2)`
                                                : "Choose 1 or 2 birth profiles (Max 2)"}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        disabled={submitting}
                                        className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
                                        aria-label="Close"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>

                                {/* Profiles List */}
                                <div className="flex-1 overflow-y-auto px-5 space-y-2.5 pb-3">
                                    {allProfiles.map((profile) => {
                                        const isSelected = selectedIds.includes(profile.id);
                                        const gBadge = genderLabel(profile.gender);
                                        const isConfirmingDel = confirmDeleteId === profile.id;
                                        const isDeleting = deletingId === profile.id;

                                        return (
                                            <div
                                                key={profile.id}
                                                onClick={() => toggleSelect(profile.id)}
                                                className={`relative rounded-2xl border p-3.5 transition-all cursor-pointer select-none ${
                                                    isSelected
                                                        ? "border-orange-500/80 bg-orange-500/10 shadow-[0_0_20px_rgba(249,115,22,0.12)]"
                                                        : "border-white/10 bg-white/[0.04] hover:bg-white/[0.07]"
                                                }`}
                                            >
                                                <div className="flex items-start gap-3">
                                                    {/* Checkbox */}
                                                    <div
                                                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                                            isSelected
                                                                ? "bg-orange-500 border-orange-500 text-white"
                                                                : "border-white/25 bg-white/5"
                                                        }`}
                                                    >
                                                        {isSelected && <Check size={13} strokeWidth={3} />}
                                                    </div>

                                                    {/* Profile Info */}
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="font-bold text-sm text-white truncate">
                                                                {profile.name}
                                                            </span>
                                                            {profile.isSelf && (
                                                                <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-electric-violet/25 text-violet-200 border border-electric-violet/30">
                                                                    Self
                                                                </span>
                                                            )}
                                                            {gBadge ? (
                                                                <span
                                                                    className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                                                                        profile.gender === "female"
                                                                            ? "bg-pink-500/20 text-pink-300"
                                                                            : "bg-sky-500/20 text-sky-300"
                                                                    }`}
                                                                >
                                                                    {gBadge}
                                                                </span>
                                                            ) : (
                                                                <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300">
                                                                    No gender
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-slate-300/90 mt-1">
                                                            {formatDisplayDateTime(profile.date, profile.time)}
                                                        </p>
                                                        {profile.place && (
                                                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                                                {profile.place}
                                                            </p>
                                                        )}
                                                    </div>

                                                    {/* Edit (only before session initiated) & Delete for saved profiles (NOT Self) */}
                                                    {!profile.isSelf && (
                                                        <div
                                                            className="shrink-0 flex items-center gap-0.5"
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            {isConfirmingDel ? (
                                                                <div className="flex items-center gap-1.5">
                                                                    <button
                                                                        type="button"
                                                                        disabled={isDeleting}
                                                                        onClick={() => handleDeleteProfile(profile.id)}
                                                                        className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold uppercase"
                                                                    >
                                                                        {isDeleting ? "..." : "Remove"}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isDeleting}
                                                                        onClick={() => setConfirmDeleteId(null)}
                                                                        className="px-1.5 py-1 rounded-lg bg-white/10 text-slate-300 text-[10px] font-bold"
                                                                    >
                                                                        No
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <>
                                                                    {!profile.hasSession && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleOpenEdit(profile)}
                                                                            className="p-2 rounded-xl text-sky-300/85 hover:text-sky-200 hover:bg-sky-500/15 transition-colors"
                                                                            aria-label={`Edit ${profile.name}`}
                                                                            title="Edit profile"
                                                                        >
                                                                            <Pencil size={14} />
                                                                        </button>
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setConfirmDeleteId(profile.id)}
                                                                        className="p-2 rounded-xl text-rose-400/80 hover:text-rose-300 hover:bg-rose-500/15 transition-colors"
                                                                        aria-label={`Delete ${profile.name}`}
                                                                        title="Remove profile"
                                                                    >
                                                                        <Trash2 size={15} />
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {/* Match Making / Gun Milan Option */}
                                    <button
                                        type="button"
                                        disabled={!canMatchMake}
                                        onClick={() => {
                                            if (canMatchMake) setIsMatchMaking((prev) => !prev);
                                        }}
                                        className={`w-full text-left rounded-2xl border p-3.5 transition-all flex items-start gap-3 ${
                                            canMatchMake
                                                ? isMatchMaking
                                                    ? "border-emerald-400/70 bg-emerald-500/15 shadow-[0_0_20px_rgba(16,185,129,0.12)]"
                                                    : "border-white/15 bg-white/[0.04] hover:bg-white/[0.08]"
                                                : "border-white/5 bg-white/[0.02] opacity-55 cursor-not-allowed"
                                        }`}
                                    >
                                        <div
                                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                                canMatchMake && isMatchMaking
                                                    ? "bg-emerald-500 border-emerald-500 text-white"
                                                    : "border-white/25 bg-white/5"
                                            }`}
                                        >
                                            {canMatchMake && isMatchMaking && <Check size={13} strokeWidth={3} />}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <Heart
                                                    size={13}
                                                    className={canMatchMake ? "text-pink-400" : "text-slate-500"}
                                                />
                                                <span className="text-xs font-black uppercase tracking-wider text-white">
                                                    Match Making / Gun Milan
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                                                {matchHint}
                                            </p>
                                        </div>
                                    </button>

                                    {errorMessage && (
                                        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs font-medium">
                                            {errorMessage}
                                        </div>
                                    )}
                                </div>

                                {/* Footer Actions */}
                                <div className="px-5 pt-2.5 border-t border-white/10 space-y-2.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={handleOpenAdd}
                                        disabled={!canAddMore || submitting}
                                        className={`w-full py-3 rounded-2xl border text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                                            canAddMore
                                                ? "border-white/20 bg-white/[0.04] hover:bg-white/[0.09] text-white active:scale-[0.98]"
                                                : "border-white/10 bg-white/[0.02] text-slate-500 cursor-not-allowed"
                                        }`}
                                    >
                                        <Plus size={16} />
                                        <span>
                                            {canAddMore
                                                ? `Add profile (${savedProfiles.length}/2 saved)`
                                                : "Profile limit reached (2/2 saved)"}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleConfirm}
                                        disabled={selectedProfiles.length < 1 || submitting}
                                        className={`w-full py-3.5 rounded-2xl font-black text-sm tracking-wide flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${
                                            isCallMode
                                                ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30"
                                                : "bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-400 hover:to-orange-500 text-white shadow-lg shadow-orange-600/30"
                                        }`}
                                    >
                                        {submitting ? (
                                            <>
                                                <Loader2 size={17} className="animate-spin" />
                                                <span>Connecting...</span>
                                            </>
                                        ) : isCallMode ? (
                                            <>
                                                <Phone size={16} />
                                                <span>
                                                    Call
                                                    {canMatchMake && isMatchMaking ? " (Match Making)" : ""}
                                                </span>
                                            </>
                                        ) : (
                                            <>
                                                <MessageSquare size={16} />
                                                <span>
                                                    Chat
                                                    {canMatchMake && isMatchMaking ? " (Match Making)" : ""}
                                                </span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </>
                        ) : (
                            /* ADD PROFILE VIEW */
                            <>
                                <div className="flex items-center gap-3 px-5 pt-2 pb-3 border-b border-white/10 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setView("select")}
                                        disabled={savingProfile}
                                        className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-slate-200 transition-colors"
                                        aria-label="Back"
                                    >
                                        <ArrowLeft size={18} />
                                    </button>
                                    <div className="flex-1 min-w-0">
                                        <h2 className="text-base font-black text-white flex items-center gap-1.5">
                                            <Sparkles size={15} className="text-solar-gold" />
                                            {view === "edit" ? "Edit Birth Profile" : "Add Birth Profile"}
                                        </h2>
                                        <p className="text-[11px] text-slate-400">
                                            {view === "edit"
                                                ? "Update details before starting a session"
                                                : `Slot ${savedProfiles.length + 1} of 2 additional profiles`}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        disabled={savingProfile}
                                        className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
                                        aria-label="Close"
                                    >
                                        <X size={18} />
                                    </button>
                                </div>

                                <form
                                    onSubmit={handleSaveNewProfile}
                                    className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
                                >
                                    {formError && (
                                        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs font-medium">
                                            {formError}
                                        </div>
                                    )}

                                    {/* Name */}
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <User size={12} /> Full Name *
                                        </label>
                                        <input
                                            type="text"
                                            value={formData.name}
                                            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                                            placeholder="Enter name (min 3 characters)"
                                            className="w-full h-11 rounded-xl bg-white/[0.06] border border-white/10 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500/70 transition-colors"
                                            minLength={3}
                                            required
                                        />
                                    </div>

                                    {/* Gender */}
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                            Gender *
                                        </label>
                                        <div className="grid grid-cols-2 gap-2.5">
                                            {[
                                                { value: "male", label: "Boy (Male)" },
                                                { value: "female", label: "Girl (Female)" }
                                            ].map((opt) => (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() =>
                                                        setFormData((prev) => ({ ...prev, gender: opt.value }))
                                                    }
                                                    className={`h-11 rounded-xl border text-xs font-bold transition-all ${
                                                        formData.gender === opt.value
                                                            ? opt.value === "female"
                                                                ? "bg-pink-500/20 border-pink-400/70 text-pink-200"
                                                                : "bg-sky-500/20 border-sky-400/70 text-sky-200"
                                                            : "bg-white/[0.04] border-white/10 text-slate-400 hover:bg-white/[0.08]"
                                                    }`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* DOB & TOB */}
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                                <Calendar size={12} /> Date of Birth *
                                            </label>
                                            <input
                                                type="date"
                                                value={formData.date}
                                                onChange={(e) =>
                                                    setFormData((prev) => ({ ...prev, date: e.target.value }))
                                                }
                                                max={new Date().toISOString().split("T")[0]}
                                                className="w-full h-11 rounded-xl bg-white/[0.06] border border-white/10 px-3 text-xs text-white focus:outline-none focus:border-orange-500/70 transition-colors"
                                                required
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                                <Clock size={12} /> Time of Birth *
                                            </label>
                                            <input
                                                type="time"
                                                value={formData.time}
                                                onChange={(e) =>
                                                    setFormData((prev) => ({ ...prev, time: e.target.value }))
                                                }
                                                className="w-full h-11 rounded-xl bg-white/[0.06] border border-white/10 px-3 text-xs text-white focus:outline-none focus:border-orange-500/70 transition-colors"
                                                required
                                            />
                                        </div>
                                    </div>

                                    {/* Place of Birth */}
                                    <div className="space-y-1.5 relative z-20">
                                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <MapPin size={12} /> Place of Birth *
                                        </label>
                                        <LocationSearch
                                            defaultValue={formData.place}
                                            placeholder="Search city (Google Places)..."
                                            darkMode={true}
                                            showLeftIcon={true}
                                            showIcon={false}
                                            onLocationSelect={(loc) => {
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    place: loc.formattedAddress || loc.city || "",
                                                    lat: loc.lat ?? "",
                                                    lng: loc.lng ?? "",
                                                    timezone: loc.timezone || 5.5
                                                }));
                                            }}
                                        />
                                        {formData.lat && formData.lng ? (
                                            <p className="text-[10px] text-emerald-400 font-medium px-1">
                                                Location verified ({Number(formData.lat).toFixed(2)}, {Number(formData.lng).toFixed(2)})
                                            </p>
                                        ) : (
                                            <p className="text-[10px] text-slate-500 px-1">
                                                Pick a city from the dropdown suggestions
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex gap-2.5 pt-2">
                                        <button
                                            type="button"
                                            disabled={savingProfile}
                                            onClick={() => setView("select")}
                                            className="flex-1 py-3 rounded-2xl border border-white/15 bg-white/5 text-slate-300 text-xs font-bold uppercase tracking-wider"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={savingProfile}
                                            className="flex-[1.6] py-3 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-orange-600/25 flex items-center justify-center gap-2 disabled:opacity-50"
                                        >
                                            {savingProfile ? (
                                                <>
                                                    <Loader2 size={14} className="animate-spin" />
                                                    <span>{view === "edit" ? "Updating..." : "Saving..."}</span>
                                                </>
                                            ) : (
                                                <span>{view === "edit" ? "Update Profile" : "Save Profile"}</span>
                                            )}
                                        </button>
                                    </div>
                                </form>
                            </>
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body
    );
}
