"use client";

import React, { useState, useEffect, useRef } from "react";
import {
    X, Hand, ZoomIn, ZoomOut, RotateCw, Upload, Camera,
    Sun, RefreshCw, CheckCircle2, Loader2
} from "lucide-react";
import api from "@/lib/api";
import { getImageUrl } from "@/lib/utils";
import toast from "react-hot-toast";

const HAND_OPTIONS = [
    { id: "left", label: "Left Palm" },
    { id: "right", label: "Right Palm" },
    { id: "other", label: "Other / Close-up" }
];

const HAND_LABELS = {
    left: "Left Palm",
    right: "Right Palm",
    other: "Palm Photo"
};

export default function PalmSessionModal({
    isOpen,
    onClose,
    roomId,
    userRole,
    palmImages = [],
    onPalmImagesChange,
    onPalmUploaded,
    isReadOnly = false
}) {
    const isAstrologer = userRole === "astrologer";
    const [selectedHand, setSelectedHand] = useState("left");
    const [activeIndex, setActiveIndex] = useState(0);
    const [uploading, setUploading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    // Inspector controls
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [enhanceLines, setEnhanceLines] = useState(false);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const draggingRef = useRef(false);
    const dragStartRef = useRef({ x: 0, y: 0 });
    const panStartRef = useRef({ x: 0, y: 0 });

    const galleryInputRef = useRef(null);
    const cameraInputRef = useRef(null);

    // Select newest image automatically when list grows
    useEffect(() => {
        if (palmImages.length > 0 && activeIndex >= palmImages.length) {
            setActiveIndex(palmImages.length - 1);
        }
    }, [palmImages.length, activeIndex]);

    // Reset zoom/pan when switching image or opening
    const resetView = () => {
        setZoom(1);
        setRotation(0);
        setPan({ x: 0, y: 0 });
    };

    useEffect(() => {
        if (isOpen) {
            if (palmImages.length > 0) {
                setActiveIndex(palmImages.length - 1);
            }
            resetView();
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const activeImage = palmImages[activeIndex] || null;

    const handleRefresh = async () => {
        if (!roomId || refreshing) return;
        setRefreshing(true);
        try {
            const { data } = await api.get(`/chat/session/${roomId}/palm-images`);
            if (data?.success && Array.isArray(data.palmImages)) {
                onPalmImagesChange?.(data.palmImages);
                if (data.palmImages.length > 0) {
                    setActiveIndex(data.palmImages.length - 1);
                }
            }
        } catch (err) {
            console.error("Failed to refresh palm images:", err);
            toast.error("Could not refresh palm photos");
        } finally {
            setRefreshing(false);
        }
    };

    const handleFileSelect = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = ""; // allow re-selecting the same file
        if (!file || !roomId || isReadOnly) return;

        if (!file.type.startsWith("image/")) {
            toast.error("Please select a valid image file.");
            return;
        }

        setUploading(true);
        try {
            const formData = new FormData();
            formData.append("file", file);

            const uploadRes = await api.post("/upload?purpose=palm", formData, {
                headers: { "Content-Type": "multipart/form-data" },
                timeout: 30000
            });

            if (!uploadRes.data?.success || !uploadRes.data?.filePath) {
                throw new Error(uploadRes.data?.message || "Upload failed");
            }

            const uploadedUrl = uploadRes.data.filePath;
            const saveRes = await api.post(`/chat/session/${roomId}/palm-image`, {
                url: uploadedUrl,
                hand: selectedHand
            });

            if (saveRes.data?.success && Array.isArray(saveRes.data.palmImages)) {
                onPalmImagesChange?.(saveRes.data.palmImages);
                setActiveIndex(saveRes.data.palmImages.length - 1);
                resetView();
            }

            onPalmUploaded?.({ url: uploadedUrl, hand: selectedHand });
            toast.success(`${HAND_LABELS[selectedHand] || "Palm photo"} sent to astrologer!`);
        } catch (err) {
            console.error("Palm upload error:", err);
            toast.error(err?.response?.data?.message || "Failed to upload palm photo");
        } finally {
            setUploading(false);
        }
    };

    const handlePointerDown = (e) => {
        if (zoom <= 1) return;
        draggingRef.current = true;
        dragStartRef.current = { x: e.clientX, y: e.clientY };
        panStartRef.current = { ...pan };
    };

    const handlePointerMove = (e) => {
        if (!draggingRef.current || zoom <= 1) return;
        setPan({
            x: panStartRef.current.x + (e.clientX - dragStartRef.current.x),
            y: panStartRef.current.y + (e.clientY - dragStartRef.current.y)
        });
    };

    const handlePointerUp = () => {
        draggingRef.current = false;
    };

    const toggleZoomStep = () => {
        if (zoom > 1) {
            setZoom(1);
            setPan({ x: 0, y: 0 });
        } else {
            setZoom(2.5);
        }
    };

    return (
        <div
            className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5"
            onClick={onClose}
        >
            <div
                className="w-full max-w-lg max-h-[92dvh] bg-[#0a0f2c] border border-white/15 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-white"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-white/[0.03]">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
                            <Hand size={18} />
                        </div>
                        <div>
                            <h3 className="text-sm font-black tracking-tight text-white">
                                {isAstrologer ? "Seeker Palm Reading" : "Share Your Palm Photo"}
                            </h3>
                            <p className="text-[10px] text-slate-400 font-medium">
                                {palmImages.length > 0
                                    ? `${palmImages.length} photo${palmImages.length > 1 ? "s" : ""} in this session`
                                    : isAstrologer
                                        ? "Waiting for seeker to upload"
                                        : "Clear daylight photo without flash glare works best"}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={handleRefresh}
                            disabled={refreshing}
                            title="Refresh palm photos"
                            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 transition-colors disabled:opacity-50"
                        >
                            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Main Viewer Canvas */}
                <div className="flex-1 min-h-[260px] max-h-[52dvh] relative bg-black/70 flex items-center justify-center overflow-hidden select-none touch-none">
                    {activeImage ? (
                        <>
                            <div
                                className="w-full h-full flex items-center justify-center overflow-hidden"
                                onPointerDown={handlePointerDown}
                                onPointerMove={handlePointerMove}
                                onPointerUp={handlePointerUp}
                                onPointerLeave={handlePointerUp}
                                onDoubleClick={toggleZoomStep}
                                style={{ cursor: zoom > 1 ? "grab" : "zoom-in" }}
                            >
                                <img
                                    src={getImageUrl(activeImage.url)}
                                    alt={HAND_LABELS[activeImage.hand] || "Palm"}
                                    draggable={false}
                                    className="max-w-full max-h-[50dvh] object-contain transition-transform duration-150"
                                    style={{
                                        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
                                        filter: enhanceLines ? "contrast(1.28) brightness(1.06) saturate(0.95)" : "none"
                                    }}
                                />
                            </div>

                            {/* Hand Badge */}
                            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 border border-white/15 text-[10px] font-bold uppercase tracking-wider text-amber-300 backdrop-blur-md">
                                {HAND_LABELS[activeImage.hand] || "Palm Photo"} • {zoom.toFixed(1)}x
                            </div>

                            {/* Inspector Toolbar */}
                            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[#090d24]/90 border border-white/15 backdrop-blur-xl shadow-xl">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const next = Math.max(1, +(zoom - 0.5).toFixed(1));
                                        setZoom(next);
                                        if (next === 1) setPan({ x: 0, y: 0 });
                                    }}
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200"
                                    title="Zoom Out"
                                >
                                    <ZoomOut size={16} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))}
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200"
                                    title="Zoom In"
                                >
                                    <ZoomIn size={16} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRotation((r) => (r + 90) % 360)}
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200"
                                    title="Rotate 90°"
                                >
                                    <RotateCw size={16} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEnhanceLines((v) => !v)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-colors ${enhanceLines ? "bg-amber-500/25 text-amber-300 border border-amber-400/40" : "hover:bg-white/10 text-slate-300"}`}
                                    title="Enhance Palm Line Contrast"
                                >
                                    <Sun size={14} />
                                    <span>Clarity</span>
                                </button>
                            </div>
                        </>
                    ) : (
                        <div className="p-8 text-center flex flex-col items-center justify-center max-w-xs">
                            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-400/25 flex items-center justify-center text-amber-300 mb-3">
                                <Hand size={30} />
                            </div>
                            <p className="text-sm font-bold text-white mb-1">
                                {isAstrologer ? "No Palm Photo Yet" : "Upload Your Palm Photo"}
                            </p>
                            <p className="text-xs text-slate-400 leading-relaxed">
                                {isAstrologer
                                    ? "Ask the seeker to tap the Palm button on their screen to share their left or right palm photo."
                                    : "Keep your palm flat in bright natural light so your heart, head, life, and fate lines are clearly visible."}
                            </p>
                        </div>
                    )}
                </div>

                {/* Thumbnails Strip (if multiple images) */}
                {palmImages.length > 0 && (
                    <div className="px-4 py-2.5 border-t border-white/10 bg-white/[0.02] flex items-center gap-2 overflow-x-auto">
                        {palmImages.map((img, idx) => {
                            const isSelected = idx === activeIndex;
                            return (
                                <button
                                    key={img._id || `${img.url}-${idx}`}
                                    type="button"
                                    onClick={() => {
                                        setActiveIndex(idx);
                                        resetView();
                                    }}
                                    className={`relative shrink-0 rounded-xl overflow-hidden border-2 transition-all ${isSelected ? "border-amber-400 ring-2 ring-amber-400/30" : "border-white/15 opacity-70 hover:opacity-100"}`}
                                >
                                    <img
                                        src={getImageUrl(img.url)}
                                        alt={img.hand || "palm"}
                                        className="w-14 h-14 object-cover"
                                    />
                                    <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[8px] font-bold uppercase text-center py-0.5 text-amber-200">
                                        {img.hand || "palm"}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* User Upload Controls (Only for Seeker while session isn't read-only) */}
                {!isAstrologer && !isReadOnly && (
                    <div className="p-4 border-t border-white/10 bg-[#0d1338] space-y-3">
                        <div className="flex items-center gap-1.5">
                            {HAND_OPTIONS.map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setSelectedHand(opt.id)}
                                    className={`flex-1 py-2 px-2 rounded-xl text-[11px] font-bold border transition-all flex items-center justify-center gap-1 ${selectedHand === opt.id
                                        ? "bg-amber-500/20 border-amber-400 text-amber-300"
                                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                                        }`}
                                >
                                    {selectedHand === opt.id && <CheckCircle2 size={12} />}
                                    <span>{opt.label}</span>
                                </button>
                            ))}
                        </div>

                        <input
                            ref={galleryInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleFileSelect}
                        />
                        <input
                            ref={cameraInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={handleFileSelect}
                        />

                        <div className="grid grid-cols-2 gap-2.5">
                            <button
                                type="button"
                                disabled={uploading}
                                onClick={() => cameraInputRef.current?.click()}
                                className="py-3 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-all disabled:opacity-60"
                            >
                                {uploading ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
                                <span>{uploading ? "Uploading..." : "Take Photo"}</span>
                            </button>
                            <button
                                type="button"
                                disabled={uploading}
                                onClick={() => galleryInputRef.current?.click()}
                                className="py-3 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-60"
                            >
                                {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                                <span>{uploading ? "Uploading..." : "From Gallery"}</span>
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
