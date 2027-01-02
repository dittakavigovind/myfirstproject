"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import {
    ChevronLeft,
    Share2,
    Star,
    Clock,
    MessageCircle,
    Phone,
    Heart,
    Shield,
    X,
    MoreVertical,
    Ban,
    Flag,
    Unlock,
    AlertCircle,
    CornerDownRight,
    BadgeCheck
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import CosmicLoader from "@/components/CosmicLoader";
import { useConsultation } from "@/hooks/useConsultation";
import SelectProfileSheet from "@/components/SelectProfileSheet";
import toast from "react-hot-toast";
import { getImageUrl } from "@/lib/utils";

const formatCompactCount = (num) => {
    const n = Number(num) || 0;
    if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
    return `${n}`;
};

const getTruncatedBio = (text, maxLength = 140) => {
    if (!text || text.length <= maxLength) return { preview: text, isTruncated: false };
    const sliced = text.slice(0, maxLength);
    const lastSpace = sliced.lastIndexOf(" ");
    const cleanCut = lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced;
    return { preview: cleanCut.replace(/[,;.\s]+$/, ""), isTruncated: true };
};

export default function AstrologerProfileClient() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const astrologerId = searchParams.get("id");
    const { user, setUser } = useAuth();
    const { socket } = useSocket();
    const { startChat, startCall, loading: initiating, error: consultError, profileSheetProps } = useConsultation();

    const [isScrolled, setIsScrolled] = useState(false);
    useEffect(() => {
        const scrollContainer = document.getElementById("main-scroll-container");
        if (!scrollContainer) {
            const handleScroll = () => setIsScrolled(window.scrollY > 20);
            window.addEventListener("scroll", handleScroll);
            return () => window.removeEventListener("scroll", handleScroll);
        }

        const handleScroll = () => setIsScrolled(scrollContainer.scrollTop > 20);
        scrollContainer.addEventListener("scroll", handleScroll);
        return () => scrollContainer.removeEventListener("scroll", handleScroll);
    }, []);

    const [astrologer, setAstrologer] = useState(null);
    const [loading, setLoading] = useState(true);
    const [selectedImage, setSelectedImage] = useState(null);
    const [reviews, setReviews] = useState([]);
    const [showAllReviews, setShowAllReviews] = useState(false);
    const [followLoading, setFollowLoading] = useState(false);
    const [isBioExpanded, setIsBioExpanded] = useState(false);
    const [isBlockedByMe, setIsBlockedByMe] = useState(false);
    const [isBlockedByThem, setIsBlockedByThem] = useState(false);
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showBlockModal, setShowBlockModal] = useState(false);
    const [showReportModal, setShowReportModal] = useState(false);
    const [reportReason, setReportReason] = useState("");

    const isFollowing = useMemo(() => {
        if (!user || !user.following || !astrologer?._id) return false;
        return user.following.some((f) => {
            const fId = typeof f === "object" ? f._id : f;
            return fId === astrologer._id;
        });
    }, [user, astrologer?._id]);

    useEffect(() => {
        if (user?.role === "astrologer") {
            router.replace("/");
            return;
        }
        if (astrologerId) {
            fetchAstrologer();
        }
    }, [astrologerId, user]);

    useEffect(() => {
        const actualId = astrologer?._id;
        if (!actualId) return;

        fetchReviews(actualId);

        if (socket) {
            const handleStatusChange = (data) => {
                if (data.astrologerId === actualId) {
                    setAstrologer((prev) => (prev ? { ...prev, ...data } : null));
                }
            };
            const handleFollowerUpdate = (data) => {
                if (data.astrologerId === actualId) {
                    setAstrologer((prev) => (prev ? { ...prev, followersCount: data.followersCount } : null));
                }
            };

            socket.on("astrologer_status_changed", handleStatusChange);
            socket.on("astrologer_follower_update", handleFollowerUpdate);

            return () => {
                socket.off("astrologer_status_changed", handleStatusChange);
                socket.off("astrologer_follower_update", handleFollowerUpdate);
            };
        }
    }, [astrologer?._id, user, socket]);

    const handleBlockUser = async () => {
        try {
            await api.post("/moderation/block", {
                blockedId: astrologer._id,
                blockedModel: "Astrologer"
            });
            setIsBlockedByMe(true);
            setShowBlockModal(false);
        } catch (error) {
            console.error("Failed to block:", error);
        }
    };

    const handleUnblockUser = async () => {
        try {
            await api.post("/moderation/unblock", {
                blockedId: astrologer._id
            });
            setIsBlockedByMe(false);
        } catch (error) {
            console.error("Failed to unblock:", error);
        }
    };

    const handleReportUser = async () => {
        if (!reportReason.trim()) return;
        try {
            await api.post("/moderation/report", {
                reportedId: astrologer._id,
                reportedModel: "Astrologer",
                reason: reportReason
            });
            setShowReportModal(false);
            setReportReason("");
            toast.success("Astrologer reported successfully.");
        } catch (error) {
            console.error("Failed to report:", error);
        }
    };

    const fetchAstrologer = async () => {
        try {
            const { data } = await api.get(`/astro/astrologers/${astrologerId}`);
            setAstrologer(data.data);
            setIsBlockedByMe(data.isBlockedByMe || false);
            setIsBlockedByThem(data.isBlockedByThem || false);
        } catch (error) {
            console.error("Failed to fetch astrologer", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchReviews = async (actualId = astrologer?._id) => {
        if (!actualId) return;
        try {
            const { data } = await api.get(`/reviews/astrologer/${actualId}`);
            if (data.success) {
                setReviews(data.data);
            }
        } catch (error) {
            console.error("Failed to fetch reviews", error);
        }
    };

    const handleFollowToggle = async () => {
        if (!user || user.isGuest) {
            toast.error("Please login to follow this astrologer.");
            router.push("/auth");
            return;
        }
        const actualId = astrologer?._id;
        if (!actualId) return;

        setFollowLoading(true);
        try {
            const { data } = await api.post(`/users/follow/${actualId}`);
            if (data.success) {
                if (setUser) {
                    setUser((prev) => {
                        if (!prev) return prev;
                        const following = prev.following || [];
                        return {
                            ...prev,
                            following: data.isFollowing
                                ? [...following, actualId]
                                : following.filter((id) => {
                                      const fId = typeof id === "object" ? id._id : id;
                                      return fId !== actualId;
                                  })
                        };
                    });
                }
                setAstrologer((prev) => ({
                    ...prev,
                    followersCount: data.isFollowing
                        ? (prev.followersCount || 0) + 1
                        : Math.max(0, (prev.followersCount || 0) - 1)
                }));
            }
        } catch (e) {
            console.error("Failed to toggle follow", e);
        } finally {
            setFollowLoading(false);
        }
    };

    const handleShare = () => {
        if (!astrologer) return;
        const name = (astrologer.displayName || astrologer.name || "this astrologer").trim();
        const shareText = `Check out ${name} on Way2Astro!`;
        const envUrl = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
        const baseUrl = envUrl && !envUrl.includes("localhost") ? envUrl : "https://way2astro.com";
        const cleanIdentifier = (astrologer.slug || astrologer._id || "")
            .toString()
            .trim()
            .replace(/-+/g, "-")
            .replace(/^-+|-+$/g, "");
        const shareUrl = `${baseUrl}/astrologers/details?id=${encodeURIComponent(cleanIdentifier)}`;

        const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText + "\n" + shareUrl)}`;

        if (navigator.share) {
            navigator
                .share({
                    title: name,
                    text: shareText,
                    url: shareUrl
                })
                .catch(() => {
                    window.open(whatsappUrl, "_blank");
                });
        } else {
            window.open(whatsappUrl, "_blank");
        }
    };

    if (loading) return <CosmicLoader />;
    if (!astrologer)
        return (
            <div className="p-10 text-center text-slate-400 font-bold uppercase tracking-widest">
                Astrologer not found
            </div>
        );

    const rating = Math.min(5, Math.max(0, parseFloat(astrologer.rating) || 4.9));
    const filledStars = Math.round(rating);
    const chatRate = astrologer.charges?.chatPerMinute || astrologer.chatRate || 25;
    const callRate = astrologer.charges?.callPerMinute || astrologer.callRate || 25;
    const originalChatRate = parseFloat(astrologer.charges?.originalChatPerMinute) || 0;
    const originalCallRate = parseFloat(astrologer.charges?.originalCallPerMinute) || 0;
    const hasChatDiscount = originalChatRate > chatRate;
    const hasCallDiscount = originalCallRate > callRate;

    const showChat =
        user?.globalFeatures?.chatEnabled !== false && astrologer?.features?.chatEnabled !== false;
    const showCall =
        user?.globalFeatures?.voiceEnabled !== false && astrologer?.features?.voiceEnabled !== false;

    const isAnyOnline = Boolean(
        astrologer.isChatOnline || astrologer.isVoiceOnline || astrologer.isVideoOnline
    );
    const overallStatus = astrologer.isBusy ? "Busy" : isAnyOnline ? "Available" : "Offline";
    const chatStatus = astrologer.isBusy
        ? "Busy"
        : astrologer.isChatOnline
        ? "Available"
        : "Offline";
    const callStatus = astrologer.isBusy
        ? "Busy"
        : astrologer.isVoiceOnline
        ? "Available"
        : "Offline";

    const statusRingClass =
        overallStatus === "Available"
            ? "from-emerald-400 to-teal-500 shadow-emerald-500/25"
            : overallStatus === "Busy"
            ? "from-amber-400 to-orange-500 shadow-amber-500/25"
            : "from-slate-500/70 to-slate-600/70 shadow-black/30";

    const statusDotClass =
        overallStatus === "Available"
            ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
            : overallStatus === "Busy"
            ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
            : "bg-slate-500";

    const skillsText = Array.isArray(astrologer.skills)
        ? astrologer.skills.filter(Boolean).join(", ")
        : astrologer.skills || "Vedic Astrology";

    const languagesText = Array.isArray(astrologer.languages)
        ? astrologer.languages.filter(Boolean).join(", ")
        : astrologer.languages || "";

    const experienceYears = Number(astrologer.experienceYears) || 0;
    const totalFollowers = (astrologer.followersCount || 0) + (astrologer.fakeFollowers || 0);

    const bioText =
        astrologer.bio ||
        `${astrologer.displayName || astrologer.name} is an experienced cosmic guide offering insights on career, marriage, relationships, and sacred remedies.`;
    const { preview: bioPreview, isTruncated: canExpandBio } = getTruncatedBio(bioText, 140);

    const galleryImages =
        astrologer.gallery && astrologer.gallery.length > 0
            ? astrologer.gallery
            : [astrologer.image || astrologer.profileImage].filter(Boolean);

    const visibleReviews = showAllReviews ? reviews : reviews.slice(0, 2);

    const renderActionButton = (type) => {
        const isChat = type === "chat";
        const status = isChat ? chatStatus : callStatus;
        const rate = isChat ? chatRate : callRate;
        const originalRate = isChat ? originalChatRate : originalCallRate;
        const hasDiscount = isChat ? hasChatDiscount : hasCallDiscount;
        const Icon = isChat ? MessageCircle : Phone;
        const label = isChat ? "Chat" : "Call";

        let buttonStyle = "";
        let dotStyle = "";
        let subTextStyle = "";

        if (status === "Available") {
            buttonStyle = isChat
                ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white border border-white/15 shadow-lg shadow-indigo-600/25"
                : "bg-gradient-to-r from-emerald-500 to-teal-500 text-white border border-white/15 shadow-lg shadow-emerald-500/25";
            dotStyle = "bg-emerald-300 animate-pulse";
            subTextStyle = "text-white/90";
        } else if (status === "Busy") {
            buttonStyle =
                "bg-amber-500/15 text-amber-100 border border-amber-400/35 shadow-md shadow-amber-950/30";
            dotStyle = "bg-amber-400";
            subTextStyle = "text-amber-200/90";
        } else {
            buttonStyle = "bg-white/10 text-slate-200 border border-white/15";
            dotStyle = "bg-slate-500";
            subTextStyle = "text-slate-400";
        }

        const isAvailable = status === "Available";

        return (
            <button
                disabled={initiating || !isAvailable}
                onClick={() => {
                    if (!isAvailable) return;
                    isChat
                        ? startChat(astrologer._id, rate, astrologer.displayName || "")
                        : startCall(astrologer._id, rate, astrologer.displayName || "");
                }}
                className={`flex-1 py-2.5 px-3 rounded-2xl flex flex-col items-center justify-center transition-all ${
                    isAvailable
                        ? "active:scale-95 disabled:opacity-50"
                        : "opacity-60 cursor-not-allowed"
                } ${buttonStyle}`}
            >
                <div className="flex items-center gap-1.5 leading-none">
                    <Icon size={15} className="shrink-0" />
                    <span className="text-sm font-bold tracking-tight">{label}</span>
                </div>
                <div className={`flex items-center justify-center gap-1.5 mt-1 text-[10px] leading-none ${subTextStyle}`}>
                    <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap">
                        {hasDiscount && (
                            <span className="line-through opacity-60 font-normal">
                                ₹{originalRate}
                            </span>
                        )}
                        <span>₹{rate}/min</span>
                    </span>
                    <span className="opacity-40">•</span>
                    <span className="inline-flex items-center gap-1 font-bold uppercase tracking-wider text-[9px]">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotStyle}`} />
                        {status}
                    </span>
                </div>
            </button>
        );
    };

    return (
        <div
            className="min-h-screen animate-in fade-in duration-500 text-white"
            style={{ paddingBottom: "calc(var(--safe-area-inset-bottom) + 6.5rem)" }}
        >
            {/* Image Modal Popup */}
            <AnimatePresence>
                {selectedImage && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setSelectedImage(null)}
                        className="fixed inset-0 z-[200] bg-black/95 flex items-center justify-center p-6 backdrop-blur-xl"
                    >
                        <button
                            onClick={() => setSelectedImage(null)}
                            className="absolute top-10 right-6 w-11 h-11 rounded-full bg-white/10 flex items-center justify-center text-white active:scale-95 transition-all"
                        >
                            <X size={24} />
                        </button>
                        <motion.img
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            src={getImageUrl(selectedImage)}
                            className="max-w-full max-h-[85vh] rounded-[2rem] object-contain shadow-2xl shadow-electric-violet/30"
                            onError={(e) => {
                                e.target.onerror = null;
                                e.target.src = getImageUrl(null, astrologer?.gender);
                            }}
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Error Banner for Consultation */}
            {consultError && (
                <div
                    className="fixed left-4 right-4 max-w-md mx-auto z-[100] bg-rose-500/25 backdrop-blur-xl border border-rose-500/40 text-rose-200 px-4 py-3 rounded-2xl flex items-center gap-3 shadow-xl animate-in slide-in-from-top duration-300"
                    style={{ top: "calc(var(--safe-area-inset-top) + 4rem)" }}
                >
                    <MessageCircle size={18} className="text-rose-400 shrink-0" />
                    <span className="text-xs font-bold tracking-tight">{consultError}</span>
                </div>
            )}

            {/* Top Navigation - Clean Single-Line Sticky Header */}
            <header
                className={`fixed top-0 left-0 right-0 max-w-md mx-auto z-[60] px-4 flex items-center justify-between transition-all duration-300 ${
                    isScrolled
                        ? "bg-[#050716]/90 backdrop-blur-2xl border-b border-white/10"
                        : "bg-transparent"
                }`}
                style={{
                    paddingTop: "calc(var(--safe-area-inset-top) + 0.75rem)",
                    paddingBottom: "0.75rem"
                }}
            >
                <div className="flex items-center gap-3 min-w-0">
                    <button
                        onClick={() => router.back()}
                        className="w-9 h-9 rounded-full flex items-center justify-center bg-white/10 backdrop-blur-xl border border-white/10 active:scale-90 transition-all shrink-0"
                        aria-label="Back"
                    >
                        <ChevronLeft size={19} className="text-white" />
                    </button>
                    <span className="text-white font-bold text-base tracking-tight whitespace-nowrap">
                        Profile
                    </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <div className="relative">
                        <button
                            onClick={() => setShowMoreMenu(!showMoreMenu)}
                            className="w-9 h-9 rounded-full flex items-center justify-center bg-white/[0.06] hover:bg-white/10 backdrop-blur-xl border border-white/10 active:scale-90 transition-all"
                            aria-label="More options"
                        >
                            <MoreVertical size={17} className="text-white" />
                        </button>
                        {showMoreMenu && (
                            <>
                                <div
                                    className="fixed inset-0 z-[100]"
                                    onClick={() => setShowMoreMenu(false)}
                                />
                                <div className="absolute right-0 top-11 w-44 bg-[#0d122e]/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl z-[101] overflow-hidden">
                                    <button
                                        onClick={() => {
                                            setShowMoreMenu(false);
                                            setShowReportModal(true);
                                        }}
                                        className="w-full text-left px-4 py-3 text-xs font-medium text-slate-200 hover:bg-white/5 border-b border-white/5 flex items-center gap-2.5"
                                    >
                                        <Flag size={14} /> Report
                                    </button>
                                    <button
                                        onClick={() => {
                                            setShowMoreMenu(false);
                                            setShowBlockModal(true);
                                        }}
                                        className="w-full text-left px-4 py-3 text-xs text-rose-400 hover:bg-rose-500/10 font-semibold flex items-center gap-2.5"
                                    >
                                        <Ban size={14} /> Block
                                    </button>
                                </div>
                            </>
                        )}
                    </div>

                    <button
                        onClick={handleShare}
                        className="h-9 px-3.5 rounded-full flex items-center gap-1.5 bg-solar-gold/15 text-solar-gold border border-solar-gold/30 font-semibold text-xs active:scale-95 transition-all"
                    >
                        <Share2 size={14} />
                        <span>Share</span>
                    </button>
                </div>
            </header>

            {/* Main Content */}
            <div
                className="space-y-4"
                style={{ paddingTop: "calc(var(--safe-area-inset-top) + 4.25rem)" }}
            >
                {/* Unified Hero Profile Card */}
                <section className="rounded-[24px] bg-white/[0.04] backdrop-blur-2xl border border-white/10 shadow-[0_12px_36px_rgba(0,0,0,0.35)] overflow-hidden">
                    <div className="p-4 flex items-start gap-3.5">
                        {/* Avatar + Stars */}
                        <div className="flex flex-col items-center shrink-0">
                            <div className="relative shrink-0">
                                <div
                                    className={`w-20 h-20 rounded-full p-0.5 bg-gradient-to-br shadow-lg shrink-0 ${statusRingClass}`}
                                    style={{ width: 80, height: 80 }}
                                >
                                    <div className="w-full h-full rounded-full overflow-hidden border border-[#050716] bg-[#0c102a]">
                                        <img
                                            src={getImageUrl(
                                                astrologer.image || astrologer.profileImage
                                            )}
                                            alt={astrologer.displayName || astrologer.name}
                                            className="w-full h-full object-cover object-top"
                                            onError={(e) => {
                                                e.target.onerror = null;
                                                e.target.src = getImageUrl(
                                                    null,
                                                    astrologer?.gender
                                                );
                                            }}
                                        />
                                    </div>
                                </div>
                                <span
                                    className={`absolute bottom-0 right-0 w-4 h-4 rounded-full border-2 border-[#050716] ${statusDotClass}`}
                                    title={overallStatus}
                                />
                            </div>

                            <div className="flex items-center gap-0.5 mt-2">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <Star
                                        key={star}
                                        size={10}
                                        className={
                                            star <= filledStars
                                                ? "text-solar-gold fill-solar-gold"
                                                : "text-slate-600"
                                        }
                                    />
                                ))}
                            </div>
                            <span className="text-[11px] font-bold text-white mt-0.5 leading-none">
                                {rating.toFixed(1)}
                            </span>
                        </div>

                        {/* Details */}
                        <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1 min-w-0">
                                    <h1 className="text-base font-bold text-white leading-snug truncate">
                                        {astrologer.displayName || astrologer.name}
                                    </h1>
                                    <BadgeCheck
                                        size={16}
                                        className="text-emerald-400 shrink-0"
                                    />
                                </div>

                                <button
                                    onClick={handleFollowToggle}
                                    disabled={followLoading}
                                    className={`px-3 py-1 rounded-full text-[10px] font-bold tracking-wide active:scale-95 transition-all shrink-0 ${
                                        isFollowing
                                            ? "bg-white/10 text-slate-200 border border-white/15"
                                            : "bg-solar-gold text-black shadow-md shadow-solar-gold/20"
                                    }`}
                                >
                                    {followLoading ? "..." : isFollowing ? "Following" : "Follow"}
                                </button>
                            </div>

                            {/* Skills (no truncation) */}
                            <p className="text-xs font-medium text-violet-300 leading-snug mt-1">
                                {skillsText}
                            </p>

                            {/* Languages */}
                            {languagesText && (
                                <p className="text-xs text-slate-400 leading-snug mt-0.5">
                                    {languagesText}
                                </p>
                            )}

                            {/* Experience */}
                            {experienceYears > 0 && (
                                <p className="text-xs text-slate-400 leading-snug mt-0.5">
                                    Exp: {experienceYears} {experienceYears === 1 ? "Year" : "Years"}
                                </p>
                            )}

                            {/* Inline Rates with Optional Strikethrough Discount */}
                            {(showChat || showCall) && (
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-2">
                                    {showChat && (
                                        <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap">
                                            <MessageCircle
                                                size={12}
                                                className="text-blue-400 shrink-0"
                                            />
                                            {hasChatDiscount && (
                                                <span className="line-through text-slate-500 font-normal">
                                                    ₹{originalChatRate}
                                                </span>
                                            )}
                                            <span className="font-bold text-white">
                                                ₹{chatRate}
                                                <span className="text-[10px] font-normal text-slate-400">
                                                    /min
                                                </span>
                                            </span>
                                        </span>
                                    )}
                                    {showChat && showCall && (
                                        <span className="text-white/20 text-[10px]">•</span>
                                    )}
                                    {showCall && (
                                        <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap">
                                            <Phone
                                                size={12}
                                                className="text-emerald-400 shrink-0"
                                            />
                                            {hasCallDiscount && (
                                                <span className="line-through text-slate-500 font-normal">
                                                    ₹{originalCallRate}
                                                </span>
                                            )}
                                            <span className="font-bold text-white">
                                                ₹{callRate}
                                                <span className="text-[10px] font-normal text-slate-400">
                                                    /min
                                                </span>
                                            </span>
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 3-Column Stats Footer */}
                    <div className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 py-2.5 bg-white/[0.02]">
                        <div className="flex flex-col items-center justify-center px-1">
                            <div className="flex items-center gap-1">
                                <Shield size={12} className="text-electric-violet shrink-0" />
                                <span className="text-[13px] font-bold text-white leading-none">
                                    10k+
                                </span>
                            </div>
                            <span className="text-[9.5px] text-slate-400 mt-1 leading-none">
                                Consults
                            </span>
                        </div>

                        <div className="flex flex-col items-center justify-center px-1">
                            <div className="flex items-center gap-1">
                                <Clock size={12} className="text-solar-gold shrink-0" />
                                <span className="text-[13px] font-bold text-white leading-none">
                                    100k+
                                </span>
                            </div>
                            <span className="text-[9.5px] text-slate-400 mt-1 leading-none">
                                Mins
                            </span>
                        </div>

                        <div className="flex flex-col items-center justify-center px-1">
                            <div className="flex items-center gap-1">
                                <Heart size={12} className="text-rose-400 shrink-0" />
                                <span className="text-[13px] font-bold text-white leading-none">
                                    {formatCompactCount(totalFollowers)}
                                </span>
                            </div>
                            <span className="text-[9.5px] text-slate-400 mt-1 leading-none">
                                Followers
                            </span>
                        </div>
                    </div>
                </section>

                {/* Compact Bio Card with Inline show more / show less */}
                <section className="rounded-[20px] bg-white/[0.04] backdrop-blur-2xl border border-white/10 px-4 py-3.5 shadow-[0_6px_24px_rgba(0,0,0,0.22)]">
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                        {isBioExpanded || !canExpandBio ? bioText : `${bioPreview}...`}{" "}
                        {canExpandBio && (
                            <button
                                onClick={() => setIsBioExpanded(!isBioExpanded)}
                                className="text-electric-violet font-semibold hover:text-violet-300 transition-colors inline"
                            >
                                {isBioExpanded ? "show less" : "show more"}
                            </button>
                        )}
                    </p>
                </section>

                {/* Compact Square Gallery Strip */}
                {galleryImages.length > 0 && (
                    <section>
                        <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x no-scrollbar -mx-4 px-4">
                            {galleryImages.map((img, i) => (
                                <button
                                    key={i}
                                    type="button"
                                    onClick={() => setSelectedImage(img)}
                                    className="w-24 h-24 shrink-0 rounded-2xl bg-white/[0.04] border border-white/10 overflow-hidden snap-start active:scale-95 transition-transform shadow-lg shadow-black/25"
                                    style={{ width: 92, height: 92 }}
                                    aria-label={`Gallery photo ${i + 1}`}
                                >
                                    <img
                                        src={getImageUrl(img)}
                                        alt={`${astrologer.displayName || "Astrologer"} gallery ${i + 1}`}
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                            e.target.onerror = null;
                                            e.target.src = getImageUrl(null, astrologer?.gender);
                                        }}
                                    />
                                </button>
                            ))}
                        </div>
                    </section>
                )}

                {/* User Reviews Section */}
                <section className="pt-1">
                    <div className="flex items-center justify-between mb-2.5 px-0.5">
                        <h2 className="text-[15px] font-bold text-white tracking-tight">
                            User Reviews
                        </h2>
                        {reviews.length > 2 ? (
                            <button
                                onClick={() => setShowAllReviews(!showAllReviews)}
                                className="text-xs font-semibold text-electric-violet hover:text-violet-300 transition-colors"
                            >
                                {showAllReviews ? "Show Less" : `View All (${reviews.length})`}
                            </button>
                        ) : (
                            reviews.length > 0 && (
                                <span className="text-[11px] text-slate-400 font-medium">
                                    {reviews.length} Verified
                                </span>
                            )
                        )}
                    </div>

                    <div className="space-y-2.5">
                        {reviews.length === 0 ? (
                            <div className="rounded-[20px] px-4 py-5 bg-white/[0.03] border border-white/[0.07] text-center">
                                <p className="text-xs text-slate-400">No reviews yet.</p>
                            </div>
                        ) : (
                            visibleReviews.map((rev) => {
                                const revRating = Math.min(5, Math.max(0, Number(rev.rating) || 5));
                                return (
                                    <div
                                        key={rev._id}
                                        className="rounded-[20px] p-3.5 bg-white/[0.04] backdrop-blur-2xl border border-white/10 shadow-[0_4px_18px_rgba(0,0,0,0.2)]"
                                    >
                                        <div className="flex items-center gap-2.5 mb-2">
                                            {rev.reviewerGender === "Male" ? (
                                                <img
                                                    src="https://cdn-icons-png.flaticon.com/512/4140/4140048.png"
                                                    alt={rev.reviewerName}
                                                    className="w-8 h-8 rounded-full object-cover border border-white/10 shrink-0"
                                                />
                                            ) : rev.reviewerGender === "Female" ? (
                                                <img
                                                    src="https://cdn-icons-png.flaticon.com/512/4140/4140047.png"
                                                    alt={rev.reviewerName}
                                                    className="w-8 h-8 rounded-full object-cover border border-white/10 shrink-0"
                                                />
                                            ) : rev.profileImage ? (
                                                <img
                                                    src={getImageUrl(rev.profileImage)}
                                                    alt={rev.reviewerName}
                                                    className="w-8 h-8 rounded-full object-cover border border-white/10 shrink-0"
                                                />
                                            ) : (
                                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-fuchsia-500/80 to-violet-600/80 flex items-center justify-center text-white text-xs font-bold shrink-0 border border-white/15">
                                                    {(rev.reviewerName || "U").charAt(0).toUpperCase()}
                                                </div>
                                            )}

                                            <div className="min-w-0">
                                                <p className="text-[12.5px] font-semibold text-white truncate leading-tight">
                                                    {rev.reviewerName}
                                                </p>
                                                <div className="flex items-center gap-0.5 mt-0.5">
                                                    {[1, 2, 3, 4, 5].map((star) => (
                                                        <Star
                                                            key={star}
                                                            size={10}
                                                            className={
                                                                star <= revRating
                                                                    ? "text-solar-gold fill-solar-gold"
                                                                    : "text-slate-600"
                                                            }
                                                        />
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        <p className="text-[12.5px] text-slate-300 leading-relaxed">
                                            {rev.comment}
                                        </p>

                                        {rev.reply && rev.reply.comment && (
                                            <div className="mt-2.5 bg-white/[0.03] border border-white/[0.06] border-l-2 border-l-electric-violet rounded-r-xl px-3 py-2">
                                                <div className="flex items-center justify-between mb-0.5">
                                                    <span className="text-[10.5px] font-semibold text-electric-violet flex items-center gap-1">
                                                        <CornerDownRight size={11} />
                                                        {astrologer.displayName || astrologer.name}
                                                    </span>
                                                    {rev.reply.isEdited && (
                                                        <span className="text-[9px] text-slate-500 italic">
                                                            (Edited)
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11.5px] text-slate-300 leading-relaxed">
                                                    {rev.reply.comment}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </section>
            </div>

            {/* Sticky Bottom Consultation Bar */}
            {(showChat || showCall || isBlockedByMe || isBlockedByThem) && (
                <div
                    className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-[60] px-4 pt-3 bg-[#050716]/95 backdrop-blur-2xl border-t border-white/10 shadow-[0_-10px_30px_rgba(0,0,0,0.45)]"
                    style={{
                        backgroundColor: "rgba(5, 7, 22, 0.95)",
                        paddingBottom: "calc(var(--safe-area-inset-bottom) + 0.75rem)"
                    }}
                >
                    {isBlockedByMe ? (
                        <button
                            onClick={handleUnblockUser}
                            className="w-full py-3.5 rounded-2xl bg-white/10 flex items-center justify-center gap-2 active:scale-95 transition-all border border-white/15"
                        >
                            <Unlock size={15} className="text-slate-200" />
                            <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                                Unblock to Interact
                            </span>
                        </button>
                    ) : isBlockedByThem ? (
                        <button
                            disabled
                            className="w-full py-3.5 rounded-2xl bg-rose-500/10 flex items-center justify-center gap-2 border border-rose-500/20 opacity-80"
                        >
                            <Ban size={15} className="text-rose-400" />
                            <span className="text-xs font-bold text-rose-400 uppercase tracking-wider">
                                Unavailable
                            </span>
                        </button>
                    ) : (
                        <div className="flex gap-3">
                            {showChat && renderActionButton("chat")}
                            {showCall && renderActionButton("call")}
                        </div>
                    )}
                </div>
            )}

            {/* Tailwind utility for hidden scrollbar */}
            <style jsx global>{`
                .no-scrollbar::-webkit-scrollbar {
                    display: none;
                }
                .no-scrollbar {
                    -ms-overflow-style: none;
                    scrollbar-width: none;
                }
            `}</style>

            {/* Report Modal */}
            <AnimatePresence>
                {showReportModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.9, y: 20, opacity: 0 }}
                            className="bg-cosmic-indigo border border-white/10 rounded-[2rem] p-6 w-full max-w-sm shadow-2xl relative"
                        >
                            <button
                                onClick={() => setShowReportModal(false)}
                                className="absolute top-4 right-4 text-slate-400 hover:text-white transition"
                            >
                                <X size={20} />
                            </button>
                            <div className="w-12 h-12 bg-rose-500/20 rounded-full flex items-center justify-center mb-4 border border-rose-500/30">
                                <Flag size={20} className="text-rose-400" />
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">Report Astrologer</h3>
                            <p className="text-sm text-slate-400 mb-4">
                                Please describe the issue with this astrologer.
                            </p>
                            <textarea
                                value={reportReason}
                                onChange={(e) => setReportReason(e.target.value)}
                                placeholder="Why are you reporting them?"
                                className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-white text-sm mb-4 focus:outline-none focus:border-rose-500/50 resize-none h-24"
                            />
                            <button
                                onClick={handleReportUser}
                                disabled={!reportReason.trim()}
                                className="w-full py-3.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl active:scale-95 transition flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                            >
                                Submit Report
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Block Modal */}
            <AnimatePresence>
                {showBlockModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20, opacity: 0 }}
                            animate={{ scale: 1, y: 0, opacity: 1 }}
                            exit={{ scale: 0.9, y: 20, opacity: 0 }}
                            className="bg-cosmic-indigo border border-white/10 rounded-[2rem] p-6 w-full max-w-sm shadow-2xl relative text-center"
                        >
                            <div className="w-16 h-16 bg-rose-500/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-rose-500/30">
                                <AlertCircle size={28} className="text-rose-400" />
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">Block Astrologer?</h3>
                            <p className="text-sm text-slate-400 mb-6">
                                Are you sure you want to block this astrologer? You will not be able
                                to interact with them anymore.
                            </p>
                            <div className="space-y-3">
                                <button
                                    onClick={handleBlockUser}
                                    className="w-full py-3.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl active:scale-95 transition"
                                >
                                    Yes, Block
                                </button>
                                <button
                                    onClick={() => setShowBlockModal(false)}
                                    className="w-full py-3.5 bg-white/5 border border-white/10 text-slate-300 font-bold rounded-xl active:scale-95 transition hover:bg-white/10"
                                >
                                    Cancel
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <SelectProfileSheet {...profileSheetProps} />
        </div>
    );
}
