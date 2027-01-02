"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Star, Calendar, Clock, MapPin, Search, Edit2, ChevronDown, ChevronUp, Share2, Heart, Users } from "lucide-react";
import api from "@/lib/api";
import CosmicLoader from "@/components/CosmicLoader";
import KundliChart from "@/components/KundliChart";
import { translateSign, translateNakshatra, translatePlanet, translatePlanetFull } from "../../../utils/astrologyTranslations";
import LocationSearch from "@/components/LocationSearch";
import { useAuth } from "@/context/AuthContext";
import { maskUserName } from "@/utils/maskUtils";

const DASHA_LEVELS = ["Mahadasha", "Antardasha", "Pratyantardasha", "Sookshma", "Prana"];
const DASHA_LORDS = ['Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'];
const DASHA_YEARS = [7, 20, 6, 10, 7, 18, 16, 19, 17];

const getSubPeriods = (parentLord, parentStart, parentDuration) => {
    const subPeriods = [];
    let currentSubDate = new Date(parentStart);
    const parentIndex = DASHA_LORDS.indexOf(parentLord);

    for (let i = 0; i < 9; i++) {
        const idx = (parentIndex + i) % 9;
        const subLord = DASHA_LORDS[idx];
        const subLordYears = DASHA_YEARS[idx];

        const subDuration = (parentDuration * subLordYears) / 120;
        const subEndDate = new Date(currentSubDate);
        const totalDays = subDuration * 365.2425;
        subEndDate.setTime(subEndDate.getTime() + (totalDays * 24 * 60 * 60 * 1000));

        subPeriods.push({
            lord: subLord,
            start: currentSubDate.toISOString(),
            end: subEndDate.toISOString(),
            startISO: currentSubDate.toISOString(),
            endISO: subEndDate.toISOString(),
            duration: subDuration
        });
        currentSubDate = subEndDate;
    }
    return subPeriods;
};

const DashaNode = ({ dasha, level = 0, chartLanguage }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [localSubPeriods, setLocalSubPeriods] = useState(dasha.subPeriods || null);
    
    const isCurrent = new Date() >= new Date(dasha.startISO || dasha.start) && new Date() <= new Date(dasha.endISO || dasha.end);
    const levelName = DASHA_LEVELS[level] || `Level ${level + 1}`;
    
    const canExpand = level < 4; // Allow up to Prana (level 4)

    const handleExpand = () => {
        if (!canExpand) return;
        if (!isExpanded && !localSubPeriods && dasha.duration) {
            setLocalSubPeriods(getSubPeriods(dasha.lord, dasha.startISO || dasha.start, dasha.duration));
        }
        setIsExpanded(!isExpanded);
    };

    return (
        <div className={`border rounded-xl overflow-hidden mb-2 ${isCurrent ? (level === 0 ? 'border-electric-violet bg-electric-violet/10' : 'border-electric-violet/50 bg-electric-violet/5') : 'border-white/10 bg-white/5'}`}>
            <div 
                onClick={handleExpand} 
                className={`p-3 flex justify-between items-center ${canExpand ? 'cursor-pointer hover:bg-white/5' : ''}`}
            >
                <div>
                    <span className={`font-bold ${level === 0 ? 'text-white text-sm' : 'text-slate-200 text-xs'}`}>
                        {chartLanguage === "English" ? dasha.lord : translatePlanetFull(dasha.lord, chartLanguage)} <span className="text-[10px] font-normal text-slate-400">({levelName})</span>
                    </span>
                    {isCurrent && <span className="ml-2 text-[9px] bg-electric-violet text-white px-2 py-0.5 rounded-full uppercase font-bold tracking-wider">Current</span>}
                </div>
                <div className="text-[10px] text-slate-400 flex items-center gap-2">
                    {level === 0 
                        ? `${new Date(dasha.startISO || dasha.start).getFullYear()} - ${new Date(dasha.endISO || dasha.end).getFullYear()}`
                        : `${new Date(dasha.startISO || dasha.start).toLocaleDateString()} - ${new Date(dasha.endISO || dasha.end).toLocaleDateString()}`
                    }
                    {canExpand && (isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />)}
                </div>
            </div>
            {isExpanded && localSubPeriods && (
                <div className={`bg-black/20 p-2 border-t border-white/5 ${level === 0 ? 'pl-2' : 'pl-4'} pr-0 pb-0`}>
                    {localSubPeriods.map((sub, idx) => (
                        <DashaNode key={`${sub.lord}-${idx}`} dasha={sub} level={level + 1} chartLanguage={chartLanguage} />
                    ))}
                </div>
            )}
        </div>
    );
};

const KOOTA_META = [
    { key: "varna", label: "Varna", max: 1 },
    { key: "vashya", label: "Vashya", max: 2 },
    { key: "tara", label: "Tara", max: 3 },
    { key: "yoni", label: "Yoni", max: 4 },
    { key: "maitri", label: "Graha Maitri", max: 5 },
    { key: "gana", label: "Gana", max: 6 },
    { key: "bhakoot", label: "Bhakoot", max: 7 },
    { key: "nadi", label: "Nadi", max: 8 }
];

const getMatchVerdict = (total) => {
    if (total >= 28) return { label: "Excellent Match", color: "text-emerald-300 bg-emerald-500/20 border-emerald-400/40" };
    if (total >= 24) return { label: "Very Good Match", color: "text-teal-300 bg-teal-500/20 border-teal-400/40" };
    if (total >= 18) return { label: "Average / Acceptable", color: "text-amber-300 bg-amber-500/20 border-amber-400/40" };
    return { label: "Low Compatibility", color: "text-rose-300 bg-rose-500/20 border-rose-400/40" };
};

const normalizeProfileDate = (dVal) => {
    if (!dVal) return "";
    if (typeof dVal === "string" && /^\d{4}-\d{2}-\d{2}/.test(dVal)) return dVal.slice(0, 10);
    const d = new Date(dVal);
    if (isNaN(d.getTime())) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function UserKundliModal({
    isOpen,
    onClose,
    chatUser,
    selectedProfiles = [],
    isMatchMaking = false,
    onShareChart,
    onShareMatchResult,
    isLive
}) {
    const { user } = useAuth();
    const [kundliData, setKundliData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [activeTab, setActiveTab] = useState('kundali');
    const [chartStyle, setChartStyle] = useState('south');
    const [chartLanguage, setChartLanguage] = useState('English');

    // Multi-profile & Match Making state
    const profiles = Array.isArray(selectedProfiles) && selectedProfiles.length > 0 ? selectedProfiles : [];
    const hasMultipleProfiles = profiles.length === 2;
    const boyProfile = hasMultipleProfiles ? profiles.find(p => String(p.gender).toLowerCase() === 'male') : null;
    const girlProfile = hasMultipleProfiles ? profiles.find(p => String(p.gender).toLowerCase() === 'female') : null;
    const canShowMatchMaking = Boolean(isMatchMaking && hasMultipleProfiles && boyProfile && girlProfile);

    const [selectedProfileIdx, setSelectedProfileIdx] = useState(0);
    const [viewMode, setViewMode] = useState('chart'); // 'match' | 'chart'
    const [matchData, setMatchData] = useState(null);
    const [matchLoading, setMatchLoading] = useState(false);
    const [matchError, setMatchError] = useState("");
    
    const [isEditing, setIsEditing] = useState(false);
    const [birthDetails, setBirthDetails] = useState({
        date: "",
        time: "",
        lat: 0,
        lng: 0,
        timezone: 5.5,
        place: ""
    });

    useEffect(() => {
        const savedLang = localStorage.getItem("app_language");
        if (savedLang) setChartLanguage(savedLang);
    }, []);

    // Reset profile switcher / default mode when modal opens
    useEffect(() => {
        if (!isOpen) return;
        setSelectedProfileIdx(0);
        setViewMode(canShowMatchMaking ? 'match' : 'chart');
        setMatchData(null);
        setMatchError("");
        setIsEditing(false);
    }, [isOpen, canShowMatchMaking]);

    const activeProfile = profiles.length > 0 ? (profiles[selectedProfileIdx] || profiles[0]) : null;
    const activeProfileKey = activeProfile
        ? `${selectedProfileIdx}|${normalizeProfileDate(activeProfile.date)}|${activeProfile.time || ""}|${activeProfile.lat ?? ""}|${activeProfile.lng ?? ""}|${activeProfile.timezone ?? ""}|${activeProfile.place || ""}`
        : `self|${normalizeProfileDate(chatUser?.birthDetails?.date || chatUser?.birthDetails?.dob)}|${chatUser?.birthDetails?.time || chatUser?.birthDetails?.tob || ""}|${chatUser?.birthDetails?.lat ?? chatUser?.birthDetails?.latitude ?? ""}|${chatUser?.birthDetails?.lng ?? chatUser?.birthDetails?.longitude ?? ""}`;

    useEffect(() => {
        if (!isOpen) return;
        if (activeProfile) {
            setBirthDetails({
                date: normalizeProfileDate(activeProfile.date),
                time: activeProfile.time || "",
                lat: activeProfile.lat ?? 28.6139,
                lng: activeProfile.lng ?? 77.2090,
                timezone: activeProfile.timezone ? parseFloat(activeProfile.timezone) : 5.5,
                place: activeProfile.place || "New Delhi, India"
            });
            setIsEditing(false);
        } else if (chatUser?.birthDetails) {
            const bd = chatUser.birthDetails;
            const formattedDate = normalizeProfileDate(bd.date || bd.dob);
            
            setBirthDetails({
                date: formattedDate,
                time: bd.time || bd.tob || "",
                lat: bd.lat || bd.latitude || 28.6139,
                lng: bd.lng || bd.longitude || 77.2090,
                timezone: bd.timezone ? parseFloat(bd.timezone) : 5.5,
                place: bd.place || bd.pob || "New Delhi, India"
            });
            
            setIsEditing(false);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, activeProfileKey]);

    useEffect(() => {
        if (isOpen && viewMode === 'chart' && birthDetails.date && birthDetails.time && !isEditing) {
            fetchKundli(birthDetails);
        }
    }, [isOpen, viewMode, birthDetails, isEditing]);

    useEffect(() => {
        if (!isOpen || !canShowMatchMaking || viewMode !== 'match') return;
        if (matchData) return;

        let cancelled = false;
        const fetchMatch = async () => {
            setMatchLoading(true);
            setMatchError("");
            try {
                const payload = {
                    boy: {
                        date: normalizeProfileDate(boyProfile.date),
                        time: boyProfile.time,
                        lat: boyProfile.lat ?? 28.6139,
                        lng: boyProfile.lng ?? 77.2090,
                        timezone: boyProfile.timezone ? parseFloat(boyProfile.timezone) : 5.5
                    },
                    girl: {
                        date: normalizeProfileDate(girlProfile.date),
                        time: girlProfile.time,
                        lat: girlProfile.lat ?? 28.6139,
                        lng: girlProfile.lng ?? 77.2090,
                        timezone: girlProfile.timezone ? parseFloat(girlProfile.timezone) : 5.5
                    }
                };
                const res = await api.post('/astro/match', payload);
                if (!cancelled) {
                    if (res.data?.success && res.data?.data) {
                        setMatchData(res.data.data);
                    } else {
                        setMatchError("Failed to calculate Match Making.");
                    }
                }
            } catch (err) {
                if (!cancelled) {
                    console.error(err);
                    setMatchError("Could not calculate Gun Milan results.");
                }
            } finally {
                if (!cancelled) setMatchLoading(false);
            }
        };

        fetchMatch();
        return () => { cancelled = true; };
    }, [isOpen, canShowMatchMaking, viewMode, boyProfile, girlProfile, matchData]);

    const fetchKundli = async (details) => {
        setLoading(true);
        setError("");
        try {
            const payload = {
                date: details.date,
                time: details.time,
                lat: details.lat,
                lng: details.lng,
                timezone: details.timezone
            };
            const res = await api.post('/astro/kundli', payload);
            if (res.data.success) {
                setKundliData(res.data.data);
            } else {
                setError("Failed to generate Kundali.");
            }
        } catch (err) {
            console.error(err);
            setError("Could not calculate celestial map.");
        } finally {
            setLoading(false);
        }
    };


    const handleUpdate = (e) => {
        e.preventDefault();
        setIsEditing(false);
        fetchKundli(birthDetails);
    };

    if (!isOpen) return null;

    const SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
    const NAKSHATRAS = [
        "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", 
        "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", 
        "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", 
        "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", 
        "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"
    ];

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0, y: "100%" }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="absolute inset-x-0 bottom-0 top-20 z-50 bg-cosmic-indigo/95 backdrop-blur-md flex flex-col rounded-t-[2rem] overflow-hidden shadow-[0_-10px_40px_rgba(0,0,0,0.5)]"
            >
                {/* Header */}
                <div className="flex items-center justify-between px-3 pb-3 pt-[calc(env(safe-area-inset-top)+1rem)] border-b border-white/10 glass-panel shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-electric-violet/20 flex items-center justify-center border border-electric-violet/30">
                            <Star size={20} className="text-solar-gold" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-white font-black text-sm truncate">
                                {viewMode === 'match' && canShowMatchMaking
                                    ? "Gun Milan / Match Making"
                                    : (() => {
                                        const rawName = activeProfile?.name || chatUser?.name || "Seeker";
                                        const displayName = (user?.role === 'astrologer' && !canShowMatchMaking)
                                            ? maskUserName(rawName)
                                            : rawName;
                                        return `${displayName}'s Kundali`;
                                    })()}
                            </h2>
                            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider truncate">
                                {isEditing
                                    ? "Update Details"
                                    : viewMode === 'match' && canShowMatchMaking
                                        ? `${boyProfile.name} & ${girlProfile.name}`
                                        : activeProfile
                                            ? `${activeProfile.isSelf ? "Self" : "Saved Profile"}${activeProfile.gender ? ` • ${activeProfile.gender === 'male' ? 'Boy' : activeProfile.gender === 'female' ? 'Girl' : activeProfile.gender}` : ""}`
                                            : "Live Horoscope Map"}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 mr-2">
                        <select 
                            value={chartLanguage}
                            onChange={(e) => setChartLanguage(e.target.value)}
                            className="bg-white/10 text-white text-xs border border-white/20 rounded-lg px-2 py-1 outline-none appearance-none"
                        >
                            <option value="English" className="text-black">En</option>
                            <option value="Telugu" className="text-black">తెలు</option>
                            <option value="Hindi" className="text-black">हिं</option>
                            <option value="Kannada" className="text-black">ಕನ್ನ</option>
                            <option value="Tamil" className="text-black">தமிழ்</option>
                            <option value="Malayalam" className="text-black">മല</option>
                        </select>
                    </div>
                    <button onClick={onClose} className="p-2 bg-white/5 rounded-full text-slate-400">
                        <X size={20} />
                    </button>
                </div>

                {/* Multi-Profile / Match Making Switcher Bar */}
                {(canShowMatchMaking || hasMultipleProfiles) && !isEditing && (
                    <div className="px-3 pt-2.5 pb-2 border-b border-white/10 bg-black/20 shrink-0">
                        <div className="flex items-center gap-1.5 bg-white/5 p-1 rounded-xl">
                            {canShowMatchMaking && (
                                <button
                                    type="button"
                                    onClick={() => setViewMode('match')}
                                    className={`flex-1 py-2 px-2 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all ${
                                        viewMode === 'match'
                                            ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-md'
                                            : 'text-slate-300 hover:text-white'
                                    }`}
                                >
                                    <Heart size={11} />
                                    <span className="truncate">Gun Milan</span>
                                </button>
                            )}
                            {profiles.map((prof, idx) => {
                                const isActiveProf = viewMode === 'chart' && selectedProfileIdx === idx;
                                const labelName = canShowMatchMaking
                                    ? (prof.name || `Profile ${idx + 1}`)
                                    : (user?.role === 'astrologer' ? maskUserName(prof.name || `Profile ${idx + 1}`) : (prof.name || `Profile ${idx + 1}`));
                                return (
                                    <button
                                        key={`${prof.name}-${idx}`}
                                        type="button"
                                        onClick={() => {
                                            setSelectedProfileIdx(idx);
                                            setViewMode('chart');
                                        }}
                                        className={`flex-1 py-2 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-all min-w-0 ${
                                            isActiveProf
                                                ? 'bg-electric-violet text-white shadow-md'
                                                : 'text-slate-300 hover:text-white'
                                        }`}
                                    >
                                        <Users size={11} className="shrink-0" />
                                        <span className="truncate">{labelName}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Content */}
                <div className="flex-1 overflow-y-auto overscroll-y-none p-2 pb-20">
                    {viewMode === 'match' && canShowMatchMaking ? (
                        <div className="space-y-3 p-1">
                            {matchLoading ? (
                                <div className="py-20 flex justify-center">
                                    <CosmicLoader size="md" message="Calculating Gun Milan..." />
                                </div>
                            ) : matchError ? (
                                <div className="text-center py-10">
                                    <p className="text-rose-400 text-sm">{matchError}</p>
                                </div>
                            ) : matchData?.score ? (
                                (() => {
                                    const scoreObj = matchData.score;
                                    const total = scoreObj.total ?? 0;
                                    const minPass = scoreObj.minPass ?? 18;
                                    const verdict = getMatchVerdict(total);
                                    const details = scoreObj.details || {};
                                    const boyInfo = matchData.boy || scoreObj.boy || {};
                                    const girlInfo = matchData.girl || scoreObj.girl || {};

                                    const handleShareMatch = () => {
                                        if (!onShareMatchResult) return;
                                        const payload = {
                                            boyName: boyProfile.name,
                                            girlName: girlProfile.name,
                                            boyDate: normalizeProfileDate(boyProfile.date),
                                            boyTime: boyProfile.time || "",
                                            girlDate: normalizeProfileDate(girlProfile.date),
                                            girlTime: girlProfile.time || "",
                                            total,
                                            maxTotal: 36,
                                            minPass,
                                            verdict: verdict.label,
                                            details,
                                            boy: {
                                                rasi: boyInfo.bhakoot || boyInfo.rasi || boyInfo.sign || "",
                                                nakshatra: boyInfo.tara || boyInfo.nakshatra || "",
                                                varna: boyInfo.varna || "",
                                                vashya: boyInfo.vashya || "",
                                                yoni: boyInfo.yoni || "",
                                                gana: boyInfo.gana || "",
                                                nadi: boyInfo.nadi || ""
                                            },
                                            girl: {
                                                rasi: girlInfo.bhakoot || girlInfo.rasi || girlInfo.sign || "",
                                                nakshatra: girlInfo.tara || girlInfo.nakshatra || "",
                                                varna: girlInfo.varna || "",
                                                vashya: girlInfo.vashya || "",
                                                yoni: girlInfo.yoni || "",
                                                gana: girlInfo.gana || "",
                                                nadi: girlInfo.nadi || ""
                                            }
                                        };
                                        onShareMatchResult(payload);
                                    };

                                    return (
                                        <>
                                            {/* Total Score Card */}
                                            <div className="glass-panel p-4 rounded-3xl border border-pink-400/25 bg-gradient-to-br from-pink-500/15 via-violet-500/10 to-transparent text-center">
                                                <p className="text-[10px] font-black uppercase tracking-widest text-pink-200/80 mb-1">
                                                    Ashta Koot Gun Milan
                                                </p>
                                                <div className="flex items-baseline justify-center gap-1 my-1">
                                                    <span className="text-4xl font-black text-white">{total}</span>
                                                    <span className="text-base font-bold text-slate-400">/ 36</span>
                                                </div>
                                                <span className={`inline-block mt-1 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${verdict.color}`}>
                                                    {verdict.label}
                                                </span>
                                                <p className="text-[10px] text-slate-400 mt-2">
                                                    Minimum passing score: {minPass}/36
                                                </p>

                                                {isLive && onShareMatchResult && (
                                                    <button
                                                        type="button"
                                                        onClick={handleShareMatch}
                                                        className="mt-3 w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-electric-violet text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-pink-500/25 active:scale-[0.98] transition-all"
                                                    >
                                                        <Share2 size={14} />
                                                        <span>Share Match Result in Chat</span>
                                                    </button>
                                                )}
                                            </div>

                                            {/* Couple Details (Full Unmasked Names) */}
                                            <div className="grid grid-cols-2 gap-2.5">
                                                <div className="glass-panel p-3 rounded-2xl border border-sky-400/20 bg-sky-500/5">
                                                    <span className="text-[9px] font-black uppercase tracking-wider text-sky-300">Boy</span>
                                                    <p className="text-xs font-black text-white mt-0.5 break-words">{boyProfile.name}</p>
                                                    <p className="text-[10px] text-slate-400 mt-1">
                                                        {normalizeProfileDate(boyProfile.date)} • {boyProfile.time}
                                                    </p>
                                                    <div className="mt-2 space-y-0.5 text-[10px]">
                                                        {(boyInfo.bhakoot || boyInfo.rasi || boyInfo.sign) && (
                                                            <p className="text-slate-300"><span className="text-slate-500">Rashi:</span> {translateSign(boyInfo.bhakoot || boyInfo.rasi || boyInfo.sign, chartLanguage)}</p>
                                                        )}
                                                        {(boyInfo.tara || boyInfo.nakshatra) && (
                                                            <p className="text-slate-300"><span className="text-slate-500">Nak:</span> {translateNakshatra(boyInfo.tara || boyInfo.nakshatra, chartLanguage)}</p>
                                                        )}
                                                        {boyInfo.nadi && (
                                                            <p className="text-slate-300"><span className="text-slate-500">Nadi:</span> {boyInfo.nadi}</p>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="glass-panel p-3 rounded-2xl border border-pink-400/20 bg-pink-500/5">
                                                    <span className="text-[9px] font-black uppercase tracking-wider text-pink-300">Girl</span>
                                                    <p className="text-xs font-black text-white mt-0.5 break-words">{girlProfile.name}</p>
                                                    <p className="text-[10px] text-slate-400 mt-1">
                                                        {normalizeProfileDate(girlProfile.date)} • {girlProfile.time}
                                                    </p>
                                                    <div className="mt-2 space-y-0.5 text-[10px]">
                                                        {(girlInfo.bhakoot || girlInfo.rasi || girlInfo.sign) && (
                                                            <p className="text-slate-300"><span className="text-slate-500">Rashi:</span> {translateSign(girlInfo.bhakoot || girlInfo.rasi || girlInfo.sign, chartLanguage)}</p>
                                                        )}
                                                        {(girlInfo.tara || girlInfo.nakshatra) && (
                                                            <p className="text-slate-300"><span className="text-slate-500">Nak:</span> {translateNakshatra(girlInfo.tara || girlInfo.nakshatra, chartLanguage)}</p>
                                                        )}
                                                        {girlInfo.nadi && (
                                                            <p className="text-slate-300"><span className="text-slate-500">Nadi:</span> {girlInfo.nadi}</p>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 8 Kootas Breakdown */}
                                            <div className="glass-panel p-3 rounded-2xl border border-white/10">
                                                <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2.5">
                                                    8 Koota Breakdown
                                                </h3>
                                                <div className="space-y-1.5">
                                                    {KOOTA_META.map((k) => {
                                                        const pts = details[k.key] ?? 0;
                                                        const pct = Math.min(100, Math.round((pts / k.max) * 100));
                                                        return (
                                                            <div key={k.key} className="bg-white/5 rounded-xl px-3 py-2">
                                                                <div className="flex items-center justify-between text-xs mb-1">
                                                                    <span className="font-bold text-slate-200">{k.label}</span>
                                                                    <span className={`font-black ${pts === 0 ? 'text-rose-400' : pts === k.max ? 'text-emerald-300' : 'text-amber-300'}`}>
                                                                        {pts} / {k.max}
                                                                    </span>
                                                                </div>
                                                                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                                                                    <div
                                                                        className={`h-full rounded-full ${pts === 0 ? 'bg-rose-500' : pts === k.max ? 'bg-emerald-400' : 'bg-amber-400'}`}
                                                                        style={{ width: `${pct}%` }}
                                                                    />
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        </>
                                    );
                                })()
                            ) : (
                                <div className="text-center py-10 opacity-60">
                                    <p className="text-xs text-slate-400">Match Making data unavailable.</p>
                                </div>
                            )}
                        </div>
                    ) : isEditing ? (
                        <form onSubmit={handleUpdate} className="space-y-4">
                            <div className="glass-panel p-4 rounded-2xl border-white/10">
                                <h3 className="text-xs font-black text-electric-violet uppercase tracking-widest mb-4">Birth Details</h3>
                                
                                <div className="space-y-4">
                                    <div>
                                        <label className="text-[10px] text-slate-400 uppercase font-bold tracking-widest flex items-center gap-2 mb-1">
                                            <Calendar size={12} /> Date of Birth
                                        </label>
                                        <input 
                                            type="date" 
                                            value={birthDetails.date}
                                            onChange={e => setBirthDetails({...birthDetails, date: e.target.value})}
                                            required
                                            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-electric-violet transition-colors"
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] text-slate-400 uppercase font-bold tracking-widest flex items-center gap-2 mb-1">
                                            <Clock size={12} /> Time of Birth
                                        </label>
                                        <input 
                                            type="time" 
                                            value={birthDetails.time}
                                            onChange={e => setBirthDetails({...birthDetails, time: e.target.value})}
                                            required
                                            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-electric-violet transition-colors"
                                        />
                                    </div>

                                    <div className="relative">
                                        <label className="text-[10px] text-slate-400 uppercase font-bold tracking-widest flex items-center gap-2 mb-1">
                                            <MapPin size={12} /> Place of Birth
                                        </label>
                                        <LocationSearch 
                                            onLocationSelect={(loc) => {
                                                setBirthDetails(prev => ({
                                                    ...prev,
                                                    place: loc.formattedAddress || loc.city,
                                                    lat: loc.lat,
                                                    lng: loc.lng,
                                                    timezone: loc.timezone || 5.5
                                                }));
                                            }}
                                            defaultValue={birthDetails.place}
                                            placeholder="Search city..."
                                            showLeftIcon={true}
                                        />
                                    </div>
                                </div>
                            </div>
                            
                            <button type="submit" className="w-full py-3.5 bg-gradient-to-r from-electric-violet to-purple-600 text-white font-black uppercase tracking-widest text-sm rounded-xl shadow-lg shadow-electric-violet/20">
                                Recalculate Chart
                            </button>
                            <button type="button" onClick={() => setIsEditing(false)} className="w-full py-3 bg-white/5 text-slate-300 font-bold text-sm rounded-xl">
                                Cancel
                            </button>
                        </form>
                    ) : (
                        <div>
                            {/* Chart Overview */}
                            <div className="glass-panel p-4 rounded-3xl border-white/10 mb-3 flex items-center justify-between">
                                <div>
                                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-1">{birthDetails.date} • {birthDetails.time}</p>
                                    <p className="text-xs text-white font-medium">{birthDetails.place}</p>
                                </div>
                                <button onClick={() => setIsEditing(true)} className="p-2 bg-white/5 rounded-xl text-slate-400 flex items-center gap-1">
                                    <Edit2 size={14} />
                                    <span className="text-[10px] font-black uppercase">Edit</span>
                                </button>
                            </div>

                            {loading ? (
                                <div className="py-20 flex justify-center">
                                    <CosmicLoader size="md" message="Mapping the Stars..." />
                                </div>
                            ) : error ? (
                                <div className="text-center py-10">
                                    <p className="text-red-400 text-sm">{error}</p>
                                </div>
                            ) : kundliData ? (
                                <div>
                                    {/* Tabs and Controls */}
                                    <div className="flex items-center gap-2 mb-2">
                                        <div className="flex flex-1 bg-white/5 p-1 rounded-xl">
                                            {['kundali', 'D9', 'D10', 'dasha'].map(t => (
                                                <button 
                                                    key={t}
                                                    onClick={() => setActiveTab(t)}
                                                    className={`flex-1 py-1.5 rounded-lg text-[9px] font-bold uppercase transition-colors ${activeTab === t ? 'bg-electric-violet text-white shadow-md' : 'text-slate-400 hover:text-white'}`}
                                                >
                                                    {t}
                                                </button>
                                            ))}
                                        </div>
                                        {activeTab !== 'dasha' && (
                                            <div className="bg-black/50 backdrop-blur-md rounded-xl p-1 border border-white/10 flex shadow-lg shadow-black/20 items-center shrink-0">
                                                <button onClick={() => setChartStyle('north')} className={`w-7 h-7 flex items-center justify-center rounded-lg text-[10px] font-black uppercase transition-all duration-300 ${chartStyle === 'north' ? 'bg-solar-gold text-slate-900 shadow-[0_0_12px_rgba(250,204,21,0.4)]' : 'text-slate-400 hover:text-slate-200'}`}>N</button>
                                                <button onClick={() => setChartStyle('south')} className={`w-7 h-7 flex items-center justify-center rounded-lg text-[10px] font-black uppercase transition-all duration-300 ${chartStyle === 'south' ? 'bg-solar-gold text-slate-900 shadow-[0_0_12px_rgba(250,204,21,0.4)]' : 'text-slate-400 hover:text-slate-200'}`}>S</button>
                                            </div>
                                        )}
                                    </div>

                                    {activeTab !== 'dasha' && (
                                        <>
                                            {/* Chart */}
                                            <div className="glass-panel p-2 rounded-3xl border-white/5 bg-gradient-to-br from-white/5 to-transparent mb-4 relative">
                                                {isLive && (
                                                    <div className="absolute top-2 left-2 z-10 bg-black/50 backdrop-blur-md rounded-full p-1 border border-white/10 flex">
                                                        <button 
                                                            onClick={() => {
                                                                const svgElement = document.querySelector('#kundli-chart-container svg');
                                                                if (svgElement && onShareChart) {
                                                                    const svgString = new XMLSerializer().serializeToString(svgElement);
                                                                    const chartName = activeTab === 'kundali' ? 'Birth' : activeTab;
                                                                    onShareChart(svgString, `Astrologer shared a ${chartName} chart.`);
                                                                }
                                                            }} 
                                                            className="px-3 py-1.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-electric-violet text-white flex items-center gap-1.5 hover:bg-electric-violet/80 transition-colors shadow-lg shadow-electric-violet/20"
                                                        >
                                                            <Share2 size={10} /> Share
                                                        </button>
                                                    </div>
                                                )}
                                                
                                                <div id="kundli-chart-container" className="aspect-square w-full max-w-[320px] mx-auto pb-2">
                                                    <KundliChart 
                                                        planets={activeTab === 'kundali' ? kundliData.planets : kundliData.charts?.[activeTab] || kundliData.planets} 
                                                        ascendantSign={Math.floor(kundliData.houses.ascendant / 30) + 1} 
                                                        style={chartStyle}
                                                        ascendantDegree={kundliData.houses.ascendant % 30}
                                                        chartLanguage={chartLanguage}
                                                        sav={activeTab === 'kundali' ? kundliData.ashtakavarga?.sav : null}
                                                    />
                                                </div>
                                            </div>

                                            {/* Quick Info */}
                                            <div className="grid grid-cols-2 gap-3 mb-6">
                                                <div className="glass-panel p-3 rounded-2xl border-white/5">
                                                    <p className="text-[9px] text-slate-500 uppercase font-black tracking-widest mb-1">Lagna</p>
                                                    <p className="text-sm text-white font-bold">{translateSign(SIGNS[Math.floor(kundliData.houses.ascendant / 30)], chartLanguage)}</p>
                                                </div>
                                                <div className="glass-panel p-3 rounded-2xl border-white/5">
                                                    <p className="text-[9px] text-slate-500 uppercase font-black tracking-widest mb-1">Rashi</p>
                                                    <p className="text-sm text-white font-bold">{translateSign(SIGNS[kundliData.planets.Moon.sign - 1], chartLanguage)}</p>
                                                </div>
                                                <div className="glass-panel p-3 rounded-2xl border-white/5">
                                                    <p className="text-[9px] text-slate-500 uppercase font-black tracking-widest mb-1">Nakshatra</p>
                                                    <p className="text-sm text-white font-bold truncate">{translateNakshatra(kundliData.dashas?.birthNakshatra, chartLanguage)}</p>
                                                </div>
                                                <div className="glass-panel p-3 rounded-2xl border-white/5">
                                                    <p className="text-[9px] text-slate-500 uppercase font-black tracking-widest mb-1">Current Dasha</p>
                                                    <p className="text-sm text-white font-bold">
                                                        {(() => { const lord = kundliData.dashas?.list?.find(d => new Date() >= new Date(d.start) && new Date() <= new Date(d.end))?.lord; return lord ? (chartLanguage === "English" ? lord : translatePlanetFull(lord, chartLanguage)) : "-"; })()}
                                                    </p>
                                                </div>
                                            </div>
                                            
                                            {/* Simplified Planets */}
                                            <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-3 ml-2">Planetary Positions ({activeTab})</h3>
                                            <div className="space-y-2">
                                                {['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'].map(p => {
                                                    const planetData = activeTab === 'kundali' ? kundliData.planets[p] : kundliData.charts?.[activeTab]?.[p];
                                                    const sunLong = kundliData.planets['Sun']?.longitude;
                                                    let degreeStr = '';
                                                    let sym = '';
                                                    
                                                    if (planetData && planetData.longitude !== undefined) {
                                                        const deg = Math.floor(planetData.longitude % 30).toString().padStart(2, '0');
                                                        const min = Math.floor((planetData.longitude % 1) * 60).toString().padStart(2, '0');
                                                        degreeStr = `${deg}° ${min}'`;
                                                        
                                                        if (planetData.retrograde) sym += '(R) ';
                                                        
                                                        if (sunLong && !['Sun', 'Moon', 'Rahu', 'Ketu'].includes(p)) {
                                                            let diff = Math.abs(planetData.longitude - sunLong);
                                                            if (diff > 180) diff = 360 - diff;
                                                            let isCombust = false;
                                                            switch (p) {
                                                                case 'Mars': isCombust = diff <= 17; break;
                                                                case 'Mercury': isCombust = diff <= (planetData.retrograde ? 12 : 14); break;
                                                                case 'Jupiter': isCombust = diff <= 11; break;
                                                                case 'Venus': isCombust = diff <= (planetData.retrograde ? 8 : 10); break;
                                                                case 'Saturn': isCombust = diff <= 15; break;
                                                            }
                                                            if (isCombust) sym += '(C)';
                                                        }
                                                    }
                                                    let savScore = null;
                                                    if (activeTab === 'kundali' && kundliData.ashtakavarga?.sav && planetData) {
                                                        savScore = kundliData.ashtakavarga.sav[SIGNS[planetData.sign - 1]];
                                                    }
                                                    
                                                    return (
                                                        <div key={p} className="flex items-center justify-between p-3 bg-white/5 rounded-xl">
                                                            <div className="flex items-center gap-1.5 w-[30%]">
                                                                <span className="text-xs font-bold text-white">{chartLanguage === "English" ? p : translatePlanetFull(p, chartLanguage)}</span>
                                                                {sym && <span className="text-[10px] text-pink-400 font-black">{sym}</span>}
                                                            </div>
                                                            <div className="w-[40%] text-center">
                                                                {degreeStr && <span className="text-[11px] text-slate-300 font-mono font-medium block">{degreeStr}</span>}
                                                                {savScore !== null && (
                                                                    <span className="text-[9px] text-emerald-400 font-bold block mt-0.5">SAV: {savScore}</span>
                                                                )}
                                                            </div>
                                                            <div className="w-[30%] text-right">
                                                                <span className="text-xs text-solar-gold font-medium block leading-tight">{planetData ? translateSign(SIGNS[planetData.sign - 1], chartLanguage) : '-'}</span>
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>

                                            <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mt-6 mb-3 ml-2">Planetary Nakshatras</h3>
                                            <div className="space-y-2">
                                                {['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'].map(p => {
                                                    const planetData = activeTab === 'kundali' ? kundliData.planets[p] : kundliData.charts?.[activeTab]?.[p];
                                                    
                                                    if (!planetData || planetData.longitude === undefined) return null;
                                                    
                                                    const absLong = planetData.longitude;
                                                    const nakshatraDeg = 13 + 1/3;
                                                    const nakshatraIndex = Math.floor(absLong / nakshatraDeg);
                                                    const nakshatraName = NAKSHATRAS[nakshatraIndex];
                                                    
                                                    const degInNakshatra = absLong % nakshatraDeg;
                                                    const deg = Math.floor(degInNakshatra).toString().padStart(2, '0');
                                                    const min = Math.floor((degInNakshatra % 1) * 60).toString().padStart(2, '0');
                                                    const pada = Math.floor(degInNakshatra / (3 + 1/3)) + 1;
                                                    
                                                    return (
                                                        <div key={p} className="flex items-center justify-between p-3 bg-white/5 rounded-xl">
                                                            <div className="flex items-center w-[30%]">
                                                                <span className="text-xs font-bold text-white">{chartLanguage === "English" ? p : translatePlanetFull(p, chartLanguage)}</span>
                                                            </div>
                                                            <div className="w-[40%] text-center">
                                                                <span className="text-xs text-indigo-300 font-bold block">{translateNakshatra(nakshatraName, chartLanguage)}</span>
                                                                <span className="text-[9px] text-slate-400 font-bold block mt-0.5">Pada {pada}</span>
                                                            </div>
                                                            <div className="w-[30%] text-right">
                                                                <span className="text-[11px] text-slate-300 font-mono font-medium block">{deg}° {min}'</span>
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </>
                                    )}

                                    {activeTab === 'dasha' && (
                                        <div className="space-y-2">
                                            <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-3 ml-2">Vimshottari Dasha</h3>
                                            {kundliData.dashas?.list?.map((md, idx) => (
                                                <DashaNode key={`${md.lord}-${idx}`} dasha={md} level={0} chartLanguage={chartLanguage} />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="text-center py-10 opacity-50">
                                    <p className="text-xs text-slate-400">Update birth details to generate Kundali.</p>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </motion.div>
        </AnimatePresence>
    );
}
