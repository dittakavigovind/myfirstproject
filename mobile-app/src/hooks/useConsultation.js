"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import api from "@/lib/api";

export function useConsultation() {
    const { user } = useAuth();
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [pendingRequest, setPendingRequest] = useState(null); // { astrologerId, rate, mode, astrologerName }

    const openProfileSelector = useCallback((astrologerId, rate, mode, astrologerName = "") => {
        if (!user || user.isGuest) {
            router.push("/auth");
            return;
        }

        const minBalanceRequired = (rate || (mode === 'audio' ? 20 : 10)) * 3;
        if ((user.walletBalance || 0) < minBalanceRequired) {
            setError(`Insufficient balance. Minimum ₹${minBalanceRequired} (3 mins) required.`);
            setTimeout(() => router.push("/wallet"), 2000);
            return;
        }

        setError("");
        setPendingRequest({
            astrologerId,
            rate,
            mode, // 'chat' | 'audio'
            astrologerName: astrologerName || ""
        });
    }, [user, router]);

    const startChat = useCallback((astrologerId, chatRate, astrologerName = "") => {
        openProfileSelector(astrologerId, chatRate, 'chat', astrologerName);
    }, [openProfileSelector]);

    const startCall = useCallback((astrologerId, callRate, astrologerName = "") => {
        openProfileSelector(astrologerId, callRate, 'audio', astrologerName);
    }, [openProfileSelector]);

    const closeProfileSheet = useCallback(() => {
        if (loading) return;
        setPendingRequest(null);
        setError("");
    }, [loading]);

    const confirmConsultation = useCallback(async ({ selectedProfiles = [], isMatchMaking = false } = {}) => {
        if (!pendingRequest) return;
        const { astrologerId, rate, mode } = pendingRequest;
        const isCall = mode === 'audio';

        setLoading(true);
        setError("");

        try {
            // Re-verify balance before hitting the server
            const minBalanceRequired = (rate || (isCall ? 20 : 10)) * 3;
            if ((user?.walletBalance || 0) < minBalanceRequired) {
                setError(`Insufficient balance. Minimum ₹${minBalanceRequired} (3 mins) required.`);
                setPendingRequest(null);
                setTimeout(() => router.push("/wallet"), 2000);
                return;
            }

            const payload = {
                astrologerId,
                ...(isCall ? { sessionType: 'audio' } : {}),
                selectedProfiles,
                isMatchMaking: Boolean(isMatchMaking)
            };

            const { data } = await api.post("/chat/start-paid", payload);

            if (data.success) {
                setPendingRequest(null);
                if (isCall) {
                    window.dispatchEvent(new CustomEvent('start-global-call', { detail: { roomId: data.roomId } }));
                } else {
                    router.push(`/chat/room?id=${data.roomId}`);
                }
            } else {
                setError(data.message || (isCall ? "Failed to start call." : "Failed to start consultation."));
            }
        } catch (err) {
            console.warn(isCall ? "Start Call Warning:" : "Start Consultation Warning:", err);
            setError(err.response?.data?.message || "Cosmic connection failed. Please try again.");
        } finally {
            setLoading(false);
        }
    }, [pendingRequest, user, router]);

    const profileSheetProps = {
        isOpen: Boolean(pendingRequest),
        onClose: closeProfileSheet,
        mode: pendingRequest?.mode === 'audio' ? 'call' : 'chat',
        astrologerName: pendingRequest?.astrologerName || "",
        onConfirm: confirmConsultation,
        submitting: loading,
        errorMessage: error
    };

    return {
        startChat,
        startCall,
        loading,
        error,
        profileSheetProps
    };
}
