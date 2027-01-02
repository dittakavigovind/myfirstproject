"use client";

import { useState, useEffect, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
    Send, ArrowLeft, Clock, Wallet,
    MoreVertical, Info, AlertCircle, X,
    Calendar, User, Shield, Sparkles, Grid,
    Check, CheckCheck, Paperclip, Star,
    MessageSquare, Phone, Reply, Smile, Hand
} from "lucide-react";
import { io } from "socket.io-client";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import api from "@/lib/api";
import CosmicLoader from "@/components/CosmicLoader";
import UserKundliModal from "./UserKundliModal";
import AIInsightsPanel from "@/components/AIInsightsPanel";
import PalmSessionModal from "@/components/PalmSessionModal";
import SelectProfileSheet from "@/components/SelectProfileSheet";
import { maskUserName, containsContactInfo, getContactViolationType, containsAbusiveLanguage } from "@/utils/maskUtils";
import { motion, AnimatePresence } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { Keyboard } from '@capacitor/keyboard';
import { Checkout } from 'capacitor-razorpay';
import toast from 'react-hot-toast';
import { getImageUrl } from "@/lib/utils";

import { auth, db, storage } from "@/lib/firebase";
import { signInWithCustomToken } from "firebase/auth";
import { collection, doc, onSnapshot, query, orderBy, setDoc, updateDoc, addDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";

const ASTRO_EMOJIS = [
    "⭐", "🌟", "✨", "🌙", "☀️", "🪐", "🔮", "🕉️",
    "🪔", "🙏", "📿", "🧿", "♈", "♉", "♊", "♋",
    "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"
];

const EXPRESSION_EMOJIS = [
    "😊", "😇", "🥰", "😍", "🤩", "🤔", "🤫", "🥺",
    "🤍", "❤️", "💖", "💐", "🌺", "👍", "👏", "🙌"
];

export default function ChatRoomClient() {
    const searchParams = useSearchParams();
    const roomId = searchParams.get("roomId") || searchParams.get("id");
    const { user, loading: authLoading, checkUser } = useAuth();
    const { socket } = useSocket();
    const router = useRouter();

    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState("");
    const [sessionActive, setSessionActive] = useState(false);
    const serverSessionActiveRef = useRef(false);
    const [duration, setDuration] = useState(0);
    const [remainingBalance, setRemainingBalance] = useState(null);
    const [viewportHeight, setViewportHeight] = useState('100dvh');

    // Ref to track status transitions for robust end-session detection
    const previousStatusRef = useRef(null);

    useEffect(() => {
        if (typeof window !== 'undefined' && window.visualViewport) {
            const handleResize = () => {
                setViewportHeight(`${window.visualViewport.height}px`);
            };
            window.visualViewport.addEventListener('resize', handleResize);
            handleResize();
            return () => window.visualViewport.removeEventListener('resize', handleResize);
        }
    }, []);
    const [isAstroTyping, setIsAstroTyping] = useState(false);
    const [astrologer, setAstrologer] = useState(null);
    const [chatUser, setChatUser] = useState(null);
    const [sessionProfiles, setSessionProfiles] = useState([]);
    const [sessionIsMatchMaking, setSessionIsMatchMaking] = useState(false);
    const [reconnectProfileRequest, setReconnectProfileRequest] = useState(null); // { mode: 'chat'|'call', keepHistory?: boolean }
    const [showKundli, setShowKundli] = useState(false);
    const [showAIInsights, setShowAIInsights] = useState(false);
    const [palmImages, setPalmImages] = useState([]);
    const [showPalmModal, setShowPalmModal] = useState(false);
    const [hasUnreadPalm, setHasUnreadPalm] = useState(false);
    const [selectedImage, setSelectedImage] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showLeavePrompt, setShowLeavePrompt] = useState(false);
    const [showEndedPopup, setShowEndedPopup] = useState(false);
    const [showReviewModal, setShowReviewModal] = useState(false);
    const [reviewForm, setReviewForm] = useState({ rating: 5, comment: "" });
    const [submittingReview, setSubmittingReview] = useState(false);

    const [showAstroLeavePrompt, setShowAstroLeavePrompt] = useState(false);
    const [astroEndReason, setAstroEndReason] = useState("");
    const [customAstroReason, setCustomAstroReason] = useState("");
    const [sessionTerminationReason, setSessionTerminationReason] = useState(null);

    // Reconnect / New Consultation from History
    const [showConnectModal, setShowConnectModal] = useState(false);
    const [connectLoading, setConnectLoading] = useState(false);
    const [connectType, setConnectType] = useState('chat'); // 'chat' or 'call'

    // Low Balance
    const [showLowBalanceModal, setShowLowBalanceModal] = useState(false);
    const [lowBalanceMinutes, setLowBalanceMinutes] = useState(2);
    const hasShown2MinPromptRef = useRef(false);
    const hasShown1MinPromptRef = useRef(false);
    const [rechargeProcessing, setRechargeProcessing] = useState(false);

    const isEndingSessionRef = useRef(false);
    const [isReadOnly, setIsReadOnly] = useState(false);
    
    const [firebaseReady, setFirebaseReady] = useState(false);

    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showReportModal, setShowReportModal] = useState(false);
    const [showBlockModal, setShowBlockModal] = useState(false);
    const [reportForm, setReportForm] = useState({ reason: '', description: '' });

    // Reply / Quote state
    const [replyingTo, setReplyingTo] = useState(null);
    // Emoji Picker state
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);

    const getSenderLabel = (senderModel, fallbackName = "") => {
        const myModel = user?.role === 'astrologer' ? 'Astrologer' : 'User';
        if (senderModel && senderModel === myModel) return 'You';
        if (senderModel === 'Astrologer') return astrologer?.displayName || (fallbackName && fallbackName !== 'You' ? fallbackName : 'Astrologer');
        if (senderModel === 'User') return chatUser?.name || (fallbackName && fallbackName !== 'You' ? fallbackName : 'Seeker');
        return fallbackName || 'Message';
    };

    const handleStartReply = (msg) => {
        if (isReadOnly) return;
        const myModel = user?.role === 'astrologer' ? 'Astrologer' : 'User';
        const isTargetMe = msg.senderId === (user?.astrologerId || user?._id || user?.id) || msg.senderModel === myModel;
        const targetSenderModel = msg.senderModel || (isTargetMe ? myModel : (user?.role === 'astrologer' ? 'User' : 'Astrologer'));
        const storedSenderName = targetSenderModel === 'Astrologer'
            ? (astrologer?.displayName || 'Astrologer')
            : (chatUser?.name || 'Seeker');
        
        let snippet = msg.content || '';
        if (!snippet && msg.mediaUrl) {
            snippet = msg.mediaType?.startsWith('image/') ? '📷 Image' : '📄 File';
        }

        setReplyingTo({
            id: msg._id,
            content: snippet,
            senderModel: targetSenderModel,
            senderName: storedSenderName,
            mediaUrl: msg.mediaUrl || null,
            mediaType: msg.mediaType || null
        });

        setShowEmojiPicker(false);
        setTimeout(() => {
            if (inputRef.current) {
                inputRef.current.focus();
            }
        }, 50);
    };

    const handleEmojiSelect = (emoji) => {
        setNewMessage(prev => prev + emoji);
        if (inputRef.current) {
            inputRef.current.focus();
            setTimeout(() => {
                if (inputRef.current) {
                    inputRef.current.style.height = 'inherit';
                    inputRef.current.style.height = `${inputRef.current.scrollHeight}px`;
                }
            }, 10);
        }
    };

    const messagesEndRef = useRef(null);
    const scrollContainerRef = useRef(null);
    const inputRef = useRef(null);
    const fileInputRef = useRef(null);
    const localStartTimeRef = useRef(null);
    const isReadOnlyRef = useRef(false);

    const scrollToBottom = () => {
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }
    };

    const handleBack = () => {
        if (sessionActive) {
            if (user?.role === 'astrologer') {
                router.back();
            } else {
                setShowLeavePrompt(true);
            }
        } else {
            router.back();
        }
    };

    const handleEndClick = () => {
        if (user?.role === 'astrologer') {
            if (duration < 180) {
                toast.error("You cannot end the session before 3 minutes.");
                return;
            }
            setShowAstroLeavePrompt(true);
        } else {
            setShowLeavePrompt(true);
        }
    };

    const confirmEndSession = async () => {
        isEndingSessionRef.current = true;
        try {
            // Update Firestore first so the user sees it immediately
            const roomRef = doc(db, 'chat_sessions', roomId);
            await updateDoc(roomRef, {
                status: 'completed',
                endedAt: Date.now(),
                endedByRole: user.role
            });
        } catch (e) {
            console.error("Failed to update firestore status:", e);
        }

        try {
            let payload = {};
            if (user?.role === 'astrologer') {
                const finalReason = astroEndReason === 'Other' ? customAstroReason : astroEndReason;
                payload.astrologerEndReason = finalReason || 'Session completed';
            }
            await api.post(`/chat/session/${roomId}/end`, payload);
        } catch (err) {
            console.error("API end session error:", err);
        }

        if (socket) {
            socket.emit("end_chat_session", { roomId });
        }
        
        setShowLeavePrompt(false);
        setShowAstroLeavePrompt(false);
        if (checkUser) checkUser();

        if (user.role !== 'astrologer') {
            setShowReviewModal(true);
        } else {
            router.replace('/history');
        }
    };

    useEffect(() => {
        if (!authLoading && !user) {
            router.push("/auth/login");
        }
    }, [user, authLoading, router]);

    // 1. Firebase Auth
    useEffect(() => {
        let isMounted = true;
        const authWithFirebase = async () => {
            try {
                const { data } = await api.get('/auth/firebase-token');
                if (data.success && isMounted) {
                    await signInWithCustomToken(auth, data.customToken);
                    setFirebaseReady(true);
                } else if (!data.success && isMounted) {
                    toast.error(`Firebase Auth Error: ${data.message}`);
                }
            } catch (error) {
                console.error("Firebase auth error:", error);
                if (isMounted) {
                    const errorMsg = error.response?.data?.message || error.message;
                    toast.error(`Chat Init Error: ${errorMsg}`);
                }
            }
        };

        if (user && !firebaseReady) {
            authWithFirebase();
        }

        return () => { isMounted = false; };
    }, [user, firebaseReady]);

    useEffect(() => {
        if (user && roomId) {
            fetchSessionData();
        } else if (!authLoading && !roomId) {
            setLoading(false);
        }
    }, [user, roomId, authLoading]);

    const refreshAstroStatus = async (astroId) => {
        try {
            if (!astroId) return;
            const res = await api.get(`/astro/astrologers/${astroId}`);
            if (res.data) {
                setAstrologer(prev => ({ ...(prev || {}), ...res.data }));
            }
        } catch (e) {
            // keep existing populated astrologer data
        }
    };

    const fetchSessionData = async () => {
        try {
            const { data } = await api.get(`/chat/session/${roomId}/messages`);
            if (data.success) {
                if (data.messages && data.messages.length > 0) {
                    setMessages(data.messages);
                }
                if (data.session) {
                    const rawAstro = data.session.astrologerId || data.session.astrologer;
                    setAstrologer(rawAstro);
                    setChatUser(data.session.userId);
                    setSessionProfiles(Array.isArray(data.session.selectedProfiles) ? data.session.selectedProfiles : []);
                    setSessionIsMatchMaking(Boolean(data.session.isMatchMaking));
                    if (Array.isArray(data.session.palmImages)) {
                        setPalmImages(data.session.palmImages);
                    }

                    const astroId = rawAstro?._id || rawAstro?.id;
                    if (astroId && typeof astroId === 'string') {
                        refreshAstroStatus(astroId);
                    }
                    
                    if (data.session.status === 'active') {
                        serverSessionActiveRef.current = true;
                        setSessionActive(true);
                        if (data.session.startTime) {
                            const start = new Date(data.session.startTime).getTime();
                            const elapsed = Math.floor((Date.now() - start) / 1000);
                            setDuration(elapsed > 0 ? elapsed : 0);
                            localStartTimeRef.current = Date.now() - (elapsed * 1000);
                        } else if (data.session.totalDuration) {
                            setDuration(data.session.totalDuration);
                            localStartTimeRef.current = Date.now() - (data.session.totalDuration * 1000);
                        }
                    }

                    // If session is already finished, set to read-only
                    if (['completed', 'terminated', 'failed', 'missed', 'declined'].includes(data.session.status)) {
                        setIsReadOnly(true);
                        isReadOnlyRef.current = true;
                        setSessionActive(false);
                        
                        let endMsg = "THIS SESSION HAS ENDED";
                        const canSee = data.showSessionEndedBy 
                            ? (user.role === 'astrologer' ? data.showSessionEndedBy.toAstrologer : data.showSessionEndedBy.toUser)
                            : true; // fallback

                        if (data.session.status === 'declined' || data.session.terminationReason === 'declined_by_astrologer') {
                            endMsg = "THIS SESSION HAS BEEN DECLINED BY ASTROLOGER";
                            setSessionTerminationReason('declined_by_astrologer');
                        } else if (data.session.status === 'missed' || (typeof data.session.terminationReason === 'string' && data.session.terminationReason.includes('not answer')) || data.session.terminationReason === 'astrologer_no_answer') {
                            endMsg = "ASTROLOGER DID NOT RESPOND IN TIME";
                            setSessionTerminationReason('astrologer_no_answer');
                        } else if (canSee && data.session.endedBy) {
                            endMsg = `THIS SESSION HAS ENDED BY ${data.session.endedBy === 'user' ? 'USER' : data.session.endedBy === 'astrologer' ? 'ASTROLOGER' : 'SYSTEM'}`;
                        } else if (data.session.terminationReason) {
                            endMsg = data.session.terminationReason;
                        }
                        setShowEndedPopup(endMsg);
                    } else {
                        setIsReadOnly(false);
                        isReadOnlyRef.current = false;
                        setShowEndedPopup(false);
                        setSessionTerminationReason(null);
                    }
                }
            }
        } catch (err) {
            console.error("Failed to fetch session data", err);
        } finally {
            setLoading(false);
        }
    };

    // 3. Firebase Firestore Listeners (Messages, Read Receipts, Typing)
    useEffect(() => {
        if (!firebaseReady || !roomId || !user) return;

        const messagesRef = collection(db, 'chat_sessions', roomId, 'messages');
        const q = query(messagesRef, orderBy('createdAt', 'asc'));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const msgs = [];
            snapshot.forEach(document => {
                const data = document.data();
                let ts = data.createdAt;
                if (ts && typeof ts === 'object') {
                    if (typeof ts.toMillis === 'function') ts = ts.toMillis();
                    else if (typeof ts.toDate === 'function') ts = ts.toDate().getTime();
                    else if (ts._seconds !== undefined) ts = ts._seconds * 1000 + Math.floor((ts._nanoseconds || 0) / 1000000);
                    else if (ts.seconds !== undefined) ts = ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1000000);
                } else if (typeof ts === 'string') {
                    const parsed = new Date(ts).getTime();
                    if (!isNaN(parsed)) ts = parsed;
                }
                msgs.push({ _id: document.id, ...data, createdAt: typeof ts === 'number' ? ts : Date.now() });
            });
            msgs.sort((a, b) => a.createdAt - b.createdAt);
            
            // Only update messages if Firebase has them, or if it's an active session
            if (msgs.length > 0 || !isReadOnlyRef.current) {
                setMessages(msgs);
            }

            // Mark unread messages as seen if they belong to the partner
            msgs.forEach(msg => {
                if (msg.senderId !== (user?.astrologerId || user?._id) && msg.status !== 'seen') {
                    updateDoc(doc(db, 'chat_sessions', roomId, 'messages', msg._id), { status: 'seen' })
                        .catch(err => console.error("Failed to update message status:", err));
                }
            });

            // If we see an astrologer message that is NOT history and NOT divider, the session is active!
            const hasAstroMessage = msgs.some(m => 
                (m.senderModel === 'Astrologer' || m.senderRole === 'astrologer') && 
                !m.isHistory && 
                !m.isDivider
            );
            if (hasAstroMessage && !isReadOnlyRef.current) {
                if (!serverSessionActiveRef.current && user?.role === 'astrologer') {
                    if (socket) socket.emit("start_chat_session", { roomId });
                    api.post(`/chat/session/${roomId}/start`).catch(() => {});
                }
                setSessionActive(prev => {
                    if (!prev && !isReadOnlyRef.current) {
                        localStartTimeRef.current = Date.now();
                        setDuration(0);
                        return true;
                    }
                    return prev;
                });
            }

        }, (error) => {
            console.error("Firebase messages snapshot error:", error);
        });

        const roomRef = doc(db, 'chat_sessions', roomId);
        const unsubRoom = onSnapshot(roomRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                const currentStatus = data.status;
                
                // Real-time status update from Firestore
                if (currentStatus === 'active') {
                    serverSessionActiveRef.current = true;
                    setSessionActive(true);
                    if (data.startTime) {
                        const start = typeof data.startTime === 'number' ? data.startTime : new Date(data.startTime).getTime();
                        const elapsed = Math.floor((Date.now() - start) / 1000);
                        setDuration(elapsed > 0 ? elapsed : 0);
                        localStartTimeRef.current = Date.now() - (elapsed * 1000);
                    }
                } else if (currentStatus === 'completed' || currentStatus === 'terminated' || currentStatus === 'missed' || currentStatus === 'declined') {
                    setIsReadOnly(true);
                    isReadOnlyRef.current = true;
                    setSessionActive(false);
                    
                    let endMsg = "THIS SESSION HAS ENDED";
                    if (currentStatus === 'declined' || data.terminationReason === 'declined_by_astrologer') {
                        endMsg = "THIS SESSION HAS BEEN DECLINED BY ASTROLOGER";
                    } else if (currentStatus === 'missed' || (typeof data.terminationReason === 'string' && data.terminationReason.includes('not answer')) || data.terminationReason === 'astrologer_no_answer') {
                        endMsg = "ASTROLOGER DID NOT RESPOND IN TIME";
                    }
                    setShowEndedPopup(endMsg);
                    
                    // Fallback: If it transitioned from active/initiated to completed/missed while we were watching, navigate away
                    if (previousStatusRef.current === 'active' || previousStatusRef.current === 'initiated') {
                        if (!isEndingSessionRef.current) {
                            if (checkUser) checkUser();
                            if (user.role !== 'astrologer') {
                                setTimeout(() => {
                                    setShowEndedPopup(false);
                                    if (currentStatus === 'missed' || currentStatus === 'declined') {
                                        router.replace('/explore');
                                    } else {
                                        setShowReviewModal(true);
                                    }
                                }, 3000);
                            } else {
                                setTimeout(() => {
                                    router.replace('/history');
                                }, 3000);
                            }
                        }
                    }
                }

                previousStatusRef.current = currentStatus;

                const partnerRole = user.role === 'astrologer' ? 'User' : 'Astrologer';
                if (data.typing && data.typing[partnerRole]) {
                    setIsAstroTyping(true);
                } else {
                    setIsAstroTyping(false);
                }

                if (Array.isArray(data.palmImages)) {
                    setPalmImages(data.palmImages);
                }
            }
        }, (error) => {
            console.error("Firebase room snapshot error:", error);
        });

        // Set online status
        updateDoc(roomRef, {
            [`online.${user.role === 'astrologer' ? 'Astrologer' : 'User'}`]: true
        }).catch(err => {
            // Document might not exist if started quickly, ensure backend initializes it
            setDoc(roomRef, { [`online.${user.role === 'astrologer' ? 'Astrologer' : 'User'}`]: true }, { merge: true })
                .catch(e => console.error("Firebase setDoc failed:", e));
        });

        return () => {
            unsubscribe();
            unsubRoom();
            // Optional: Set offline
            updateDoc(doc(db, 'chat_sessions', roomId), {
                [`online.${user.role === 'astrologer' ? 'Astrologer' : 'User'}`]: false
            }).catch(() => {});
        };
    }, [firebaseReady, roomId, user]);

    // 3.5 Prevent Body Scroll to Keep Header Fixed on Keyboard Open
    useEffect(() => {
        const originalBodyOverflow = document.body.style.overflow;
        const originalBodyPosition = document.body.style.position;
        const originalBodyHeight = document.body.style.height;
        const originalHtmlOverflow = document.documentElement.style.overflow;
        const originalOverscroll = document.body.style.overscrollBehavior;

        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        document.body.style.position = 'fixed';
        document.body.style.height = '100%';
        document.body.style.width = '100%';
        document.body.style.overscrollBehavior = 'none';

        return () => {
            document.documentElement.style.overflow = originalHtmlOverflow;
            document.body.style.overflow = originalBodyOverflow;
            document.body.style.position = originalBodyPosition;
            document.body.style.height = originalBodyHeight;
            document.body.style.width = '';
            document.body.style.overscrollBehavior = originalOverscroll;
        };
    }, []);

    // 4. Socket Listeners for Timer and Session Status ONLY
    useEffect(() => {
        if (user && roomId && socket) {
            const joinRoom = () => {
                if (socket.connected) {
                    socket.emit("join_chat_session", { roomId });
                }
            };
            
            joinRoom();
            socket.on("connect", joinRoom);

            const handleSessionStarted = ({ startTime }) => {
                serverSessionActiveRef.current = true;
                setSessionActive(true);
                setDuration(0); // Always 0 when it just starts
                localStartTimeRef.current = Date.now();
            };

            const handleSessionRestored = ({ startTime, duration: d, actualElapsedSeconds }) => {
                serverSessionActiveRef.current = true;
                setSessionActive(true);
                let currentDuration = d;
                if (actualElapsedSeconds !== undefined) {
                    currentDuration = actualElapsedSeconds;
                } else if (startTime) {
                    // Fallback just in case
                    const elapsed = Math.floor((new Date() - new Date(startTime)) / 1000);
                    currentDuration = elapsed > d ? elapsed : d;
                }
                setDuration(currentDuration);
                localStartTimeRef.current = Date.now() - (currentDuration * 1000);
            };

            const handleTimerUpdate = ({ duration: d, remainingBalance: bal, pricePerMinute: ppm }) => {
                setDuration(d); // Always trust the server's elapsed time
                localStartTimeRef.current = Date.now() - (d * 1000); // Resync local reference
                setRemainingBalance(bal);
                
                if (user?.role === 'user' && ppm) {
                    if (bal <= ppm && !hasShown1MinPromptRef.current) {
                        setLowBalanceMinutes(1);
                        setShowLowBalanceModal(true);
                        hasShown1MinPromptRef.current = true;
                    } else if (bal <= ppm * 2 && bal > ppm && !hasShown2MinPromptRef.current) {
                        setLowBalanceMinutes(2);
                        setShowLowBalanceModal(true);
                        hasShown2MinPromptRef.current = true;
                    }
                }
            };

            const handleSessionEnded = ({ reason, status, endedBy, showSessionEndedBy }) => {
                if (isEndingSessionRef.current) return;
                setSessionActive(false);
                if (checkUser) checkUser();
                setIsReadOnly(true);
                isReadOnlyRef.current = true;
                
                let endMsg = "THIS SESSION HAS ENDED";
                const canSee = showSessionEndedBy 
                    ? (user.role === 'astrologer' ? showSessionEndedBy.toAstrologer : showSessionEndedBy.toUser)
                    : true; // fallback

                if (reason === 'Astrologer declined the session' || reason === 'declined_by_astrologer' || status === 'declined') {
                    endMsg = "THIS SESSION HAS BEEN DECLINED BY ASTROLOGER";
                    setSessionTerminationReason('declined_by_astrologer');
                } else if (status === 'missed' || (typeof reason === 'string' && (reason.includes('did not answer') || reason.includes('not respond')))) {
                    endMsg = "ASTROLOGER DID NOT RESPOND IN TIME";
                    setSessionTerminationReason('astrologer_no_answer');
                } else if (canSee && endedBy) {
                    endMsg = `THIS SESSION HAS ENDED BY ${endedBy === 'user' ? 'USER' : endedBy === 'astrologer' ? 'ASTROLOGER' : 'SYSTEM'}`;
                } else if (reason) {
                    endMsg = reason;
                }
                setShowEndedPopup(endMsg);
                
                if (user.role !== 'astrologer') {
                    setTimeout(() => {
                        setShowEndedPopup(false);
                        if (status === 'missed' || status === 'declined' || (typeof reason === 'string' && reason.includes('did not answer')) || reason === 'declined_by_astrologer') {
                            router.replace('/explore');
                        } else {
                            setShowReviewModal(true);
                        }
                    }, 3500);
                } else {
                    setTimeout(() => {
                        router.replace('/history');
                    }, 3500);
                }
            };

            const handleSessionReadOnly = ({ status }) => {
                setSessionActive(false);
                setIsReadOnly(true);
                isReadOnlyRef.current = true;
            };

            const handlePalmImagesUpdated = (data) => {
                if (data?.roomId === roomId && Array.isArray(data.palmImages)) {
                    setPalmImages(data.palmImages);
                    if (user?.role === 'astrologer') {
                        setHasUnreadPalm(true);
                        toast.success("Seeker uploaded a palm photo! Tap the Palm icon to view.", { id: 'palm_uploaded_toast' });
                    }
                }
            };

            socket.on("session_started", handleSessionStarted);
            socket.on("session_restored", handleSessionRestored);
            socket.on("timer_update", handleTimerUpdate);
            socket.on("session_ended", handleSessionEnded);
            socket.on("session_declined", handleSessionEnded);
            socket.on("session_read_only", handleSessionReadOnly);
            socket.on("palm_images_updated", handlePalmImagesUpdated);

            return () => {
                socket.off("connect", joinRoom);
                socket.off("session_started", handleSessionStarted);
                socket.off("session_restored", handleSessionRestored);
                socket.off("timer_update", handleTimerUpdate);
                socket.off("session_ended", handleSessionEnded);
                socket.off("session_declined", handleSessionEnded);
                socket.off("session_read_only", handleSessionReadOnly);
                socket.off("palm_images_updated", handlePalmImagesUpdated);
            };
        }
    }, [user, authLoading, roomId, socket]);
    
    useEffect(() => {
        let interval;
        if (sessionActive) {
            if (!localStartTimeRef.current) {
                // Initial fallback if not set by handlers
                localStartTimeRef.current = Date.now();
            }
            interval = setInterval(() => {
                const now = Date.now();
                const elapsed = Math.floor((now - localStartTimeRef.current) / 1000);
                setDuration(elapsed);
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [sessionActive]);

    useEffect(scrollToBottom, [messages, isAstroTyping]);

    // Listen for live status changes of the astrologer (must remain before any early return)
    useEffect(() => {
        if (!socket || !astrologer) return;
        const astroId = astrologer._id || astrologer.id;
        if (!astroId) return;

        const handleStatusChange = (data) => {
            if (data.astrologerId === astroId) {
                setAstrologer(prev => prev ? { ...prev, ...data } : null);
            }
        };

        socket.on("astrologer_status_changed", handleStatusChange);
        return () => {
            socket.off("astrologer_status_changed", handleStatusChange);
        };
    }, [socket, astrologer?._id, astrologer?.id]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (isReadOnly) {
            toast.error("This session has ended.");
            return;
        }
        if (!newMessage.trim()) return;
        
        if (!firebaseReady) {
            toast.error("Chat connection is still initializing. Please wait...");
            return;
        }

        const content = newMessage;

        // Check recent messages combined to prevent "govind at" ... "gmail" circumvention
        const myRecentMessages = messages
            .filter(m => m.senderId === (user.astrologerId || user._id || user.id))
            .slice(-3)
            .map(m => m.content)
            .join(' ');
            
        const combinedContent = myRecentMessages + ' ' + content;

        const sendWarning = (type) => {
            const endpoint = user.role === 'astrologer' ? '/astro/me/warning' : '/users/warning';
            try {
                api.post(endpoint, { type }).catch(e => console.error("Warning log error", e));
            } catch (e) {
                console.error("Failed to log warning", e);
            }
        };

        if (containsAbusiveLanguage(content) || containsAbusiveLanguage(combinedContent)) {
            toast.error("Please refrain from using abusive language on this platform.", {
                icon: '⚠️',
                duration: 4000
            });
            sendWarning('abusive');
            return;
        }

        if (containsContactInfo(content) || containsContactInfo(combinedContent)) {
            toast.error("Sharing contact details like phone numbers or emails is strictly prohibited.", {
                icon: '🛡️',
                duration: 4000
            });
            const violationType = getContactViolationType(content) || getContactViolationType(combinedContent) || 'unknown';
            sendWarning(violationType);
            return;
        }

        setNewMessage("");
        if (inputRef.current) {
            inputRef.current.style.height = 'inherit';
            inputRef.current.focus(); // Synchronously ensure focus remains
        }

        const currentReply = replyingTo ? {
            id: replyingTo.id || null,
            content: replyingTo.content || '',
            senderModel: replyingTo.senderModel || '',
            senderName: replyingTo.senderName || '',
            mediaUrl: replyingTo.mediaUrl || null,
            mediaType: replyingTo.mediaType || null
        } : null;
        setReplyingTo(null);
        setShowEmojiPicker(false);

        try {
            const messagesRef = collection(db, 'chat_sessions', roomId, 'messages');
            const messagePayload = {
                content: content,
                senderId: user.astrologerId || user._id || user.id || "unknown",
                senderModel: user.role === 'astrologer' ? 'Astrologer' : 'User',
                status: 'sent',
                createdAt: Date.now()
            };
            if (currentReply) {
                messagePayload.replyTo = currentReply;
            }
            await addDoc(messagesRef, messagePayload);

            const roomRef = doc(db, 'chat_sessions', roomId);
            await setDoc(roomRef, {
                typing: {
                    [user.role === 'astrologer' ? 'Astrologer' : 'User']: false
                }
            }, { merge: true });

            // Emit to backend to start the timer if session is not active on server ONLY when Astrologer sends message
            if (user?.role === 'astrologer' && !serverSessionActiveRef.current) {
                if (socket) {
                    socket.emit("start_chat_session", { roomId });
                }
                api.post(`/chat/session/${roomId}/start`).catch(err => {
                    console.log("Start session API fallback:", err?.message);
                });
                serverSessionActiveRef.current = true;
                // Optimistically start the timer locally for astrologer
                setSessionActive(true);
                localStartTimeRef.current = Date.now();
                setDuration(0);
                // The timer interval will now kick in automatically
            }

        } catch (error) {
            console.error("Error sending message:", error);
            toast.error("Failed to send: " + (error.message || "Unknown error"));
        }
    };

    let typingTimeout = useRef(null);
    const handleTyping = (e) => {
        setNewMessage(e.target.value);
        if (firebaseReady && user) {
            const roomRef = doc(db, 'chat_sessions', roomId);
            setDoc(roomRef, {
                typing: {
                    [user.role === 'astrologer' ? 'Astrologer' : 'User']: true
                }
            }, { merge: true });

            if (typingTimeout.current) clearTimeout(typingTimeout.current);
            typingTimeout.current = setTimeout(() => {
                setDoc(roomRef, {
                    typing: {
                        [user.role === 'astrologer' ? 'Astrologer' : 'User']: false
                    }
                }, { merge: true });
            }, 2000);
        }
    };

    const handleFileUpload = async (e) => {
        const file = e.target.files[0];
        if (!file || !firebaseReady) return;
        
        const fileRef = ref(storage, `chat_media/${roomId}/${Date.now()}_${file.name}`);
        const uploadTask = uploadBytesResumable(fileRef, file);
        
        uploadTask.on('state_changed', 
            (snapshot) => {
                // You could add upload progress UI here
            },
            (error) => console.error("Upload error:", error),
            async () => {
                const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
                const messagesRef = collection(db, 'chat_sessions', roomId, 'messages');
                const filePayload = {
                    content: file.type.startsWith('image/') ? '📷 Image attached' : '📄 File attached',
                    mediaUrl: downloadURL,
                    mediaType: file.type,
                    senderId: user.astrologerId || user._id || user.id,
                    senderModel: user.role === 'astrologer' ? 'Astrologer' : 'User',
                    status: 'sent',
                    createdAt: Date.now()
                };
                if (replyingTo) {
                    filePayload.replyTo = {
                        id: replyingTo.id || null,
                        content: replyingTo.content || '',
                        senderModel: replyingTo.senderModel || '',
                        senderName: replyingTo.senderName || '',
                        mediaUrl: replyingTo.mediaUrl || null,
                        mediaType: replyingTo.mediaType || null
                    };
                    setReplyingTo(null);
                }
                await addDoc(messagesRef, filePayload);
                
                // Emit to backend to start the timer if session is not active on server ONLY when Astrologer uploads
                if (user?.role === 'astrologer' && !serverSessionActiveRef.current) {
                    if (socket) {
                        socket.emit("start_chat_session", { roomId });
                    }
                    api.post(`/chat/session/${roomId}/start`).catch(err => {
                        console.log("Start session API fallback:", err?.message);
                    });
                    serverSessionActiveRef.current = true;
                    setSessionActive(true);
                    localStartTimeRef.current = Date.now();
                    setDuration(0);
                }
            }
        );
    };

    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, "0")}`;
    };

    const formatMsgTime = (timestamp) => {
        if (!timestamp) return '';
        let ts = timestamp;
        if (typeof ts === 'object') {
            if (typeof ts.toMillis === 'function') ts = ts.toMillis();
            else if (typeof ts.toDate === 'function') ts = ts.toDate().getTime();
            else if (ts._seconds !== undefined) ts = ts._seconds * 1000 + Math.floor((ts._nanoseconds || 0) / 1000000);
            else if (ts.seconds !== undefined) ts = ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1000000);
        }
        const d = new Date(ts);
        return isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const formatDividerDateTime = (timestamp) => {
        if (!timestamp) return '';
        let ts = timestamp;
        if (typeof ts === 'object') {
            if (typeof ts.toMillis === 'function') ts = ts.toMillis();
            else if (typeof ts.toDate === 'function') ts = ts.toDate().getTime();
            else if (ts._seconds !== undefined) ts = ts._seconds * 1000 + Math.floor((ts._nanoseconds || 0) / 1000000);
            else if (ts.seconds !== undefined) ts = ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1000000);
        }
        const d = new Date(ts);
        if (isNaN(d.getTime())) return '';
        
        const now = new Date();
        const isToday = d.toDateString() === now.toDateString();
        
        const yesterday = new Date();
        yesterday.setDate(now.getDate() - 1);
        const isYesterday = d.toDateString() === yesterday.toDateString();

        const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        if (isToday) {
            return `Today, ${timeStr}`;
        } else if (isYesterday) {
            return `Yesterday, ${timeStr}`;
        } else {
            const dateStr = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
            return `${dateStr}, ${timeStr}`;
        }
    };

    const handleShareChart = async (svgNodeString, messageContent = "Astrologer shared a Birth chart.") => {
        if (!firebaseReady || !roomId) return;
        try {
            const base64SVG = btoa(unescape(encodeURIComponent(svgNodeString)));
            const mediaUrl = `data:image/svg+xml;base64,${base64SVG}`;
            
            const messagesRef = collection(db, 'chat_sessions', roomId, 'messages');
            const chartPayload = {
                content: messageContent,
                mediaUrl: mediaUrl,
                mediaType: 'image/svg+xml',
                senderId: user.astrologerId || user._id || user.id,
                senderModel: user.role === 'astrologer' ? 'Astrologer' : 'User',
                status: 'sent',
                createdAt: Date.now()
            };
            if (replyingTo) {
                chartPayload.replyTo = {
                    id: replyingTo.id || null,
                    content: replyingTo.content || '',
                    senderModel: replyingTo.senderModel || '',
                    senderName: replyingTo.senderName || ''
                };
                setReplyingTo(null);
            }
            await addDoc(messagesRef, chartPayload);
            toast.success("Kundali chart shared!");
            setShowKundli(false); // Optionally close modal
        } catch (error) {
            console.error("Error sharing chart:", error);
            toast.error("Failed to share chart");
        }
    };

    const handleShareMatchResult = async (matchPayload) => {
        if (!firebaseReady || !roomId || !matchPayload) return;
        try {
            const messagesRef = collection(db, 'chat_sessions', roomId, 'messages');
            const msgPayload = {
                content: `Gun Milan / Match Making: ${matchPayload.boyName} & ${matchPayload.girlName} — ${matchPayload.total}/${matchPayload.maxTotal || 36} (${matchPayload.verdict})`,
                mediaType: 'matchmaking_card',
                matchData: matchPayload,
                senderId: user.astrologerId || user._id || user.id,
                senderModel: user.role === 'astrologer' ? 'Astrologer' : 'User',
                status: 'sent',
                createdAt: Date.now()
            };
            await addDoc(messagesRef, msgPayload);
            toast.success("Match Making result shared!");
            setShowKundli(false);
        } catch (error) {
            console.error("Error sharing match result:", error);
            toast.error("Failed to share match result");
        }
    };

    if (loading || authLoading) return <CosmicLoader message="Opening the cosmic portal..." />;

    const partner = user?.role === 'astrologer' ? chatUser : astrologer;
    const isPalmistrySession = Boolean(
        astrologer?.skills?.some(s => String(s).toLowerCase().includes('palm')) || palmImages.length > 0
    );

    const handlePalmUploaded = async ({ url, hand }) => {
        if (!firebaseReady || !roomId || isReadOnly) return;
        try {
            const handLabel = hand === 'left' ? 'Left Palm' : hand === 'right' ? 'Right Palm' : 'Palm Photo';
            const messagesRef = collection(db, 'chat_sessions', roomId, 'messages');
            await addDoc(messagesRef, {
                content: `🖐️ Shared ${handLabel}`,
                mediaUrl: getImageUrl(url),
                mediaType: 'image/webp',
                senderId: user?.astrologerId || user?._id || user?.id,
                senderModel: user?.role === 'astrologer' ? 'Astrologer' : 'User',
                status: 'sent',
                createdAt: Date.now()
            });
        } catch (err) {
            console.error("Error posting palm message to chat:", err);
        }
    };

    

    const handlePartnerClick = () => {
        if (user?.role !== 'astrologer' && partner) {
            const partnerId = partner._id || partner.id;
            if (partnerId) {
                router.push(`/astrologer?id=${partnerId}`);
            }
        }
    };

    const handleReviewSubmit = async () => {
        setSubmittingReview(true);
        try {
            const astrologerId = partner?._id || partner?.id || partner;
            await api.post('/reviews', {
                astrologerId: typeof astrologerId === 'object' ? astrologerId._id : astrologerId,
                rating: reviewForm.rating,
                comment: reviewForm.comment,
                isAnonymous: false
            });
        } catch (error) {
            console.error("Failed to submit review:", error);
        } finally {
            setSubmittingReview(false);
            setShowReviewModal(false);
            router.replace('/history');
        }
    };

    const closeReviewModal = () => {
        setShowReviewModal(false);
        router.replace('/history');
    };

    const handleReportSubmit = async () => {
        try {
            const targetId = user?.role === 'astrologer' ? chatUser?._id : astrologer?._id;
            await api.post('/moderation/report', {
                reportedId: targetId,
                reportedModel: user?.role === 'astrologer' ? 'User' : 'Astrologer',
                reason: reportForm.reason,
                description: reportForm.description
            });
            toast.success("Report submitted successfully.");
            setShowReportModal(false);
            setReportForm({ reason: '', description: '' });
        } catch (error) {
            toast.error("Failed to submit report.");
        }
    };

    const handleBlockUser = async () => {
        try {
            const targetId = user?.role === 'astrologer' ? chatUser?._id : astrologer?._id;
            await api.post('/moderation/block', {
                blockedId: targetId,
                blockedModel: user?.role === 'astrologer' ? 'User' : 'Astrologer',
                roomId: roomId || null
            });
            toast.success("User blocked.");
            setShowBlockModal(false);
            
            if (sessionActive) {
                if (user?.role === 'astrologer') {
                    setAstroEndReason('Other');
                    setCustomAstroReason('Blocked User');
                }
                await confirmEndSession();
            } else {
                router.back();
            }
        } catch (error) {
            toast.error("Failed to block user.");
        }
    };

    const isDeclined = sessionTerminationReason === 'declined_by_astrologer' || 
                       (typeof showEndedPopup === 'string' && showEndedPopup.includes('DECLINED'));
    const isMissed = sessionTerminationReason === 'astrologer_no_answer' || 
                     (typeof showEndedPopup === 'string' && showEndedPopup.includes('NOT RESPOND'));

    const isAstroOnline = Boolean(astrologer?.isOnline && (astrologer?.isChatOnline || astrologer?.isVoiceOnline));
    const isAstroAvailable = Boolean(isAstroOnline && !astrologer?.isBusy);
    const isAstroBusy = Boolean(astrologer?.isBusy);

    const handleStartNewConsultation = async (keepHistory = true, profileOptions = null) => {
        if (!user || user.isGuest) {
            setShowConnectModal(false);
            toast.error("Please sign in to start a consultation.");
            router.push("/auth");
            return;
        }
        const astroId = astrologer?._id || astrologer?.id;
        if (!astroId) return;

        const chatRate = astrologer.charges?.chatPerMinute || 10;
        const minRequired = chatRate * 3;
        if ((user?.walletBalance || 0) < minRequired) {
            toast.error(`Minimum ₹${minRequired} (3 mins) required. Please recharge.`);
            setShowConnectModal(false);
            router.push('/wallet');
            return;
        }

        // Open Select Profile sheet only when astrologer is online & available
        if (!profileOptions) {
            if (!astrologer?.isChatOnline || astrologer?.isBusy) {
                toast.error(astrologer?.isBusy ? 'Astrologer is currently busy.' : 'Astrologer is currently offline for chat.');
                return;
            }
            setShowConnectModal(false);
            setReconnectProfileRequest({ mode: 'chat', keepHistory });
            return;
        }

        setConnectLoading(true);
        try {
            const payload = {
                astrologerId: astroId,
                sessionType: 'chat',
                selectedProfiles: profileOptions.selectedProfiles || [],
                isMatchMaking: Boolean(profileOptions.isMatchMaking)
            };
            if (keepHistory && roomId) {
                payload.previousRoomId = roomId;
            }

            const { data } = await api.post('/chat/start-paid', payload);
            if (data.success && data.roomId) {
                setReconnectProfileRequest(null);
                setShowConnectModal(false);
                toast.success('Consultation initiated! Connecting...');
                setIsReadOnly(false);
                isReadOnlyRef.current = false;
                setDuration(0);
                setSessionActive(false);
                setShowEndedPopup(false);
                setSessionTerminationReason(null);
                router.replace(`/chat/room?id=${data.roomId}`);
            } else {
                toast.error(data.message || 'Failed to start consultation.');
            }
        } catch (err) {
            console.warn('Start consultation notice:', err);
            toast.error(err.response?.data?.message || 'Failed to initiate consultation.');
        } finally {
            setConnectLoading(false);
        }
    };

    const handleStartCall = async (profileOptions = null) => {
        if (!user || user.isGuest) {
            setShowConnectModal(false);
            toast.error("Please sign in to start a consultation.");
            router.push("/auth");
            return;
        }
        const astroId = astrologer?._id || astrologer?.id;
        if (!astroId) return;

        const callRate = astrologer.charges?.callPerMinute || 20;
        const minRequired = callRate * 3;
        if ((user?.walletBalance || 0) < minRequired) {
            toast.error(`Minimum ₹${minRequired} (3 mins) required. Please recharge.`);
            setShowConnectModal(false);
            router.push('/wallet');
            return;
        }

        // Open Select Profile sheet only when astrologer is online & available
        if (!profileOptions) {
            if (!astrologer?.isVoiceOnline || astrologer?.isBusy) {
                toast.error(astrologer?.isBusy ? 'Astrologer is currently busy.' : 'Astrologer is currently offline for calls.');
                return;
            }
            setShowConnectModal(false);
            setReconnectProfileRequest({ mode: 'call' });
            return;
        }

        setConnectLoading(true);
        try {
            const { data } = await api.post('/chat/start-paid', {
                astrologerId: astroId,
                sessionType: 'audio',
                selectedProfiles: profileOptions.selectedProfiles || [],
                isMatchMaking: Boolean(profileOptions.isMatchMaking)
            });
            if (data.success && data.roomId) {
                setReconnectProfileRequest(null);
                setShowConnectModal(false);
                toast.success('Call initiated!');
                window.dispatchEvent(new CustomEvent('start-global-call', { detail: { roomId: data.roomId } }));
            } else {
                toast.error(data.message || 'Failed to start call.');
            }
        } catch (err) {
            console.warn('Start call notice:', err);
            toast.error(err.response?.data?.message || 'Failed to initiate call.');
        } finally {
            setConnectLoading(false);
        }
    };

    return (
        <div 
            className="fixed top-0 left-0 w-full z-50 flex flex-col mx-auto bg-cosmic-indigo overflow-hidden sm:max-w-md sm:left-1/2 sm:-translate-x-1/2"
            style={{ height: viewportHeight }}
        >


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
                            <button onClick={() => setShowReportModal(false)} className="absolute top-4 right-4 text-slate-500 hover:text-white">
                                <X size={20} />
                            </button>
                            <h3 className="text-xl font-bold text-white mb-4">Report Content</h3>
                            
                            <select 
                                value={reportForm.reason} 
                                onChange={(e) => setReportForm({...reportForm, reason: e.target.value})}
                                className="w-full bg-slate-900 border border-slate-700 text-white rounded-xl p-3 mb-4 focus:ring-2 focus:ring-electric-violet/50 outline-none"
                            >
                                <option value="" disabled>Select a reason...</option>
                                <option value="Abusive Language">Abusive Language</option>
                                <option value="Harassment">Harassment</option>
                                <option value="Spam">Spam</option>
                                <option value="Inappropriate Content">Inappropriate Content</option>
                                <option value="Other">Other</option>
                            </select>

                            <textarea
                                value={reportForm.description}
                                onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
                                placeholder="Additional details (optional)..."
                                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-white text-sm focus:outline-none focus:border-electric-violet/50 mb-6 min-h-[100px] resize-none"
                            ></textarea>

                            <button 
                                onClick={handleReportSubmit}
                                disabled={!reportForm.reason}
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
                            <h3 className="text-xl font-bold text-white mb-2">Block User?</h3>
                            <p className="text-sm text-slate-400 mb-6">
                                Are you sure you want to block this person? You will not be able to interact with them anymore. This session will also end immediately.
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

            {/* Review Modal */}
            <AnimatePresence>
                {showReviewModal && (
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
                            <button onClick={closeReviewModal} className="absolute top-4 right-4 text-slate-500 hover:text-white">
                                <X size={20} />
                            </button>
                            <div className="flex flex-col items-center mb-6">
                                <div className="w-16 h-16 rounded-full overflow-hidden mb-4 border border-white/10">
                                    <img src={getImageUrl(partner?.image || partner?.profileImage, partner?.gender)} alt="Astrologer" className="w-full h-full object-cover" />
                                </div>
                                <h3 className="text-xl font-bold text-white mb-1">Rate your session</h3>
                                <p className="text-sm text-slate-400">with {partner?.displayName || partner?.name || "Astrologer"}</p>
                            </div>

                            <div className="flex justify-center gap-2 mb-6">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button 
                                        key={star} 
                                        onClick={() => setReviewForm(prev => ({ ...prev, rating: star }))}
                                        className="focus:outline-none transition-transform active:scale-90"
                                    >
                                        <Star size={32} className={`${star <= reviewForm.rating ? "text-solar-gold fill-solar-gold" : "text-slate-600"} drop-shadow-md`} />
                                    </button>
                                ))}
                            </div>

                            <textarea
                                value={reviewForm.comment}
                                onChange={(e) => setReviewForm(prev => ({ ...prev, comment: e.target.value }))}
                                placeholder="How was your experience?"
                                className="w-full bg-black/40 border border-white/10 rounded-xl p-4 text-white text-sm focus:outline-none focus:border-electric-violet/50 mb-6 min-h-[100px] resize-none"
                            ></textarea>

                            <button 
                                onClick={handleReviewSubmit}
                                disabled={submittingReview}
                                className="w-full py-3.5 bg-electric-violet hover:bg-electric-violet/90 text-[#ffffff] font-bold rounded-xl active:scale-95 transition flex items-center justify-center gap-2 shadow-lg shadow-electric-violet/20 disabled:opacity-50"
                            >
                                {submittingReview ? "Submitting..." : "Submit Review"}
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Header */}
            <div className="flex-none z-30 glass-panel border-b border-white/5 px-3 pb-3 pt-safe flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <button onClick={handleBack} className="text-slate-400 p-1 shrink-0">
                        <ArrowLeft size={20} />
                    </button>
                    <div 
                        className={`w-9 h-9 rounded-full bg-electric-violet/20 border border-electric-violet/30 flex items-center justify-center overflow-hidden shrink-0 ${user?.role !== 'astrologer' ? 'cursor-pointer hover:opacity-80' : ''}`}
                        onClick={handlePartnerClick}
                    >
                        <img src={getImageUrl(partner?.image || partner?.profileImage, partner?.gender)} alt="Avatar" className="w-full h-full object-cover" />
                    </div>
                    <div 
                        className={`min-w-0 flex flex-col justify-center ${user?.role !== 'astrologer' ? 'cursor-pointer hover:opacity-80' : ''}`}
                        onClick={handlePartnerClick}
                    >
                        <h2 className="text-white font-bold text-xs leading-tight truncate">
                            {user?.role === 'astrologer' 
                                ? maskUserName(partner?.displayName || partner?.name || partner?.phone || partner?.mobileNumber || "Seeker")
                                : (partner?.displayName || partner?.name || partner?.phone || partner?.mobileNumber || "Astrologer Guide")}
                        </h2>
                        <div className="flex items-center gap-1 mt-0.5">
                            <span className={`w-1.5 h-1.5 rounded-full ${sessionActive ? 'bg-green-500 animate-pulse' : (isDeclined || isMissed) ? 'bg-rose-500' : isReadOnly ? 'bg-slate-500' : 'bg-amber-400 animate-pulse'}`} />
                            <span className="text-[8px] text-slate-300 font-bold uppercase tracking-wider">
                                {sessionActive 
                                    ? 'Live' 
                                    : isDeclined 
                                        ? 'Declined' 
                                        : isMissed
                                            ? 'Missed'
                                            : isReadOnly 
                                                ? 'Ended' 
                                                : (user?.role === 'astrologer' ? 'Reply to Start' : 'Waiting for Astrologer...')}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {user?.role === 'astrologer' && chatUser && (
                        <>
                            {isPalmistrySession && (
                                <button
                                    onClick={() => { setShowPalmModal(true); setHasUnreadPalm(false); }}
                                    className="relative text-amber-300 bg-amber-500/15 p-2 rounded-lg border border-amber-400/35 flex items-center justify-center active:scale-95 transition-transform shadow-sm"
                                    title="View Palm Photos"
                                >
                                    <Hand size={18} />
                                    {palmImages.length > 0 && (
                                        <span className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center ${hasUnreadPalm ? 'bg-emerald-400 text-slate-950 animate-bounce' : 'bg-amber-400 text-slate-950'}`}>
                                            {palmImages.length}
                                        </span>
                                    )}
                                </button>
                            )}
                            <button onClick={() => setShowAIInsights(true)} className="text-electric-violet bg-electric-violet/10 p-2 rounded-lg border border-electric-violet/30 flex items-center justify-center active:scale-95 transition-transform shadow-sm">
                                <Sparkles size={18} />
                            </button>
                            <button onClick={() => setShowKundli(true)} className="text-electric-violet bg-electric-violet/10 p-2 rounded-lg border border-electric-violet/30 flex items-center justify-center active:scale-95 transition-transform shadow-sm">
                                <Grid size={18} />
                            </button>
                        </>
                    )}
                    
                    {isReadOnly ? (
                        user?.role !== 'astrologer' ? (
                            isAstroAvailable ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setConnectType('chat');
                                        setShowConnectModal(true);
                                    }}
                                    className="flex items-center gap-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 px-2.5 py-1 rounded-full border border-emerald-500/40 active:scale-95 transition-all shadow-sm"
                                    title="Astrologer is online. Tap to connect!"
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    <span className="text-[10px] font-black uppercase tracking-wider">Available</span>
                                </button>
                            ) : isAstroBusy ? (
                                <div className="flex items-center gap-1.5 bg-amber-500/20 text-amber-400 px-2.5 py-1 rounded-full border border-amber-500/40">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                                    <span className="text-[10px] font-black uppercase tracking-wider">Busy</span>
                                </div>
                            ) : (
                                <div className="flex items-center gap-1.5 bg-white/5 text-slate-400 px-2.5 py-1 rounded-full border border-white/10">
                                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                                    <span className="text-[10px] font-black uppercase tracking-wider">Offline</span>
                                </div>
                            )
                        ) : (
                            <div className="flex items-center gap-1 text-slate-400 bg-white/5 px-2 py-0.5 rounded-full border border-white/10">
                                <Clock size={10} />
                                <span className="text-[10px] font-mono font-bold tabular-nums">Ended</span>
                            </div>
                        )
                    ) : (
                        <div className="flex flex-col items-end mr-1">
                            <div className="flex items-center gap-1 text-[#d97706] bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                                <Clock size={10} className={sessionActive ? "animate-pulse" : ""} />
                                <span className="text-[11px] font-mono font-black tabular-nums">
                                    {sessionActive ? formatTime(duration) : (user?.role === 'astrologer' ? '0:00' : 'Waiting...')}
                                </span>
                            </div>
                            {remainingBalance !== null && (
                                <span className="text-[7px] text-slate-500 font-bold uppercase">₹{remainingBalance.toFixed(0)}</span>
                            )}
                        </div>
                    )}
                    
                    {!isReadOnly && (
                        <button 
                            onClick={handleEndClick}
                            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-tighter transition-all ${user?.role === 'astrologer' && duration < 180 ? 'bg-slate-700 text-slate-400 cursor-not-allowed' : 'bg-rose-500 text-[#ffffff] active:scale-95 shadow-lg shadow-rose-500/20'}`}
                        >
                            End
                        </button>
                    )}

                    <div className="relative">
                        <button onClick={() => setShowMoreMenu(!showMoreMenu)} className="text-slate-400 p-1.5 hover:bg-white/5 rounded-lg ml-1">
                            <MoreVertical size={18} />
                        </button>
                        {showMoreMenu && (
                            <>
                                <div className="fixed inset-0 z-[100]" onClick={() => setShowMoreMenu(false)} />
                                <div className="absolute right-0 top-full mt-2 w-40 bg-slate-900 border border-white/10 rounded-xl shadow-2xl z-[101] overflow-hidden">
                                    <button 
                                        onClick={() => { setShowMoreMenu(false); setShowReportModal(true); }}
                                        className="w-full text-left px-4 py-3 text-sm text-slate-300 hover:bg-white/5 border-b border-white/5"
                                    >
                                        Report
                                    </button>
                                    <button 
                                        onClick={() => { setShowMoreMenu(false); setShowBlockModal(true); }}
                                        className="w-full text-left px-4 py-3 text-sm text-rose-500 hover:bg-rose-500/10 font-medium"
                                    >
                                        Block User
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>
            
            <AnimatePresence>
                {showLeavePrompt && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="bg-cosmic-indigo border border-white/10 rounded-3xl p-6 w-full max-w-sm shadow-2xl relative overflow-hidden"
                        >
                            <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-rose-500/20 blur-[50px] rounded-full pointer-events-none" />
                            <div className="relative z-10 text-center">
                                <div className="w-16 h-16 bg-rose-500/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-rose-500/30">
                                    <AlertCircle size={28} className="text-rose-400" />
                                </div>
                                <h3 className="text-xl font-bold text-white mb-2">End Consultation?</h3>
                                <p className="text-sm text-slate-400 mb-6 font-medium">
                                    Leaving this screen will permanently end the current consultation. Are you sure you want to leave?
                                </p>
                                <div className="space-y-3">
                                    <button
                                        onClick={confirmEndSession}
                                        className="w-full py-3.5 rounded-xl bg-rose-500 text-[#ffffff] font-bold text-sm shadow-lg shadow-rose-500/30 active:scale-95 transition-transform"
                                    >
                                        Yes, End Consultation
                                    </button>
                                    <button
                                        onClick={() => setShowLeavePrompt(false)}
                                        className="w-full py-3.5 rounded-xl bg-white/5 text-slate-300 font-bold text-sm border border-white/10 hover:bg-white/10 active:scale-95 transition-all"
                                    >
                                        Cancel, Stay Here
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showAstroLeavePrompt && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="bg-cosmic-indigo border border-white/10 rounded-3xl p-6 w-full max-w-sm shadow-2xl relative overflow-hidden flex flex-col max-h-[90vh]"
                        >
                            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500" />
                            <h3 className="text-xl font-bold text-white mb-2">End Consultation?</h3>
                            <p className="text-xs text-slate-400 mb-4">Please specify the reason for ending this session. This will be recorded for quality purposes.</p>
                            
                            <div className="space-y-2 mb-6 overflow-y-auto pr-1 flex-1">
                                {["Session completed", "Abusive Language", "User not Responding", "Low internet speed at me", "Other"].map(reason => (
                                    <label key={reason} className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${astroEndReason === reason ? 'bg-blue-500/10 border-blue-500/50' : 'bg-slate-900 border-slate-800 hover:bg-slate-800'}`}>
                                        <input 
                                            type="radio" 
                                            name="astroReason" 
                                            value={reason}
                                            checked={astroEndReason === reason}
                                            onChange={(e) => setAstroEndReason(e.target.value)}
                                            className="w-4 h-4 text-blue-500 bg-slate-950 border-slate-700 focus:ring-blue-500 focus:ring-2"
                                        />
                                        <span className={`text-sm font-bold ${astroEndReason === reason ? 'text-blue-400' : 'text-slate-300'}`}>{reason}</span>
                                    </label>
                                ))}
                                
                                {astroEndReason === 'Other' && (
                                    <input 
                                        type="text" 
                                        placeholder="Please specify..."
                                        value={customAstroReason}
                                        onChange={(e) => setCustomAstroReason(e.target.value)}
                                        className="w-full bg-slate-950 border border-slate-800 text-white p-3 rounded-xl focus:ring-2 focus:ring-blue-500/50 text-sm mt-2"
                                    />
                                )}
                            </div>
                            
                            <div className="space-y-3 shrink-0">
                                <button
                                    onClick={confirmEndSession}
                                    disabled={!astroEndReason || (astroEndReason === 'Other' && !customAstroReason)}
                                    className="w-full py-3.5 rounded-xl bg-blue-600 text-white font-bold text-sm shadow-lg shadow-blue-600/30 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Submit & End Session
                                </button>
                                <button
                                    onClick={() => setShowAstroLeavePrompt(false)}
                                    className="w-full py-3.5 rounded-xl bg-white/5 text-slate-300 font-bold text-sm border border-white/10 hover:bg-white/10 active:scale-95 transition-all"
                                >
                                    Cancel
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Warning Banner if balance low */}
            {remainingBalance !== null && remainingBalance < 20 && (
                <div className="bg-amber-500/20 border-b border-amber-500/20 px-4 py-1.5 flex items-center gap-2">
                    <AlertCircle size={12} className="text-amber-500" />
                    <span className="text-[10px] text-amber-200 font-bold">Low balance! Recharge soon to continue.</span>
                </div>
            )}

            {/* Messages Area */}
            <div 
                ref={scrollContainerRef} 
                onScroll={() => { if (showEmojiPicker) setShowEmojiPicker(false); }}
                className="flex-1 overflow-y-auto overscroll-none p-4 space-y-4 relative scroll-smooth" 
                style={{ WebkitOverflowScrolling: 'touch' }}
            >
                {messages.length === 0 && !isAstroTyping && (
                    <div className="text-center py-20 opacity-30 select-none">
                        <div className="w-16 h-16 bg-white/5 rounded-full mx-auto flex items-center justify-center mb-4">
                            <Shield size={24} />
                        </div>
                        <p className="text-xs font-bold uppercase tracking-widest text-white">Secure Cosmic Channel</p>
                        <p className="text-[10px] text-slate-400 mt-2 px-10">Your consultation is private and protected by the stars.</p>
                    </div>
                )}

                {messages.map((msg, i) => {
                    if (msg.isDivider || msg.senderId === 'system' || msg.senderRole === 'system') {
                        let rawText = msg.text || msg.content || '';
                        let displayText = '';

                        if (rawText && rawText.includes('•')) {
                            displayText = rawText.replace(/^━━\s*|\s*━━$/g, '').trim();
                        } else {
                            let dividerTime = msg.sessionStartTime || msg.startTime;
                            if (!dividerTime) {
                                const nextMsg = messages.slice(i + 1).find(m => !m.isHistory && !m.isDivider);
                                if (nextMsg && nextMsg.createdAt) {
                                    dividerTime = nextMsg.createdAt;
                                }
                            }
                            const formattedTime = dividerTime ? formatDividerDateTime(dividerTime) : '';
                            displayText = formattedTime 
                                ? `New Consultation • ${formattedTime}`
                                : 'New Consultation';
                        }

                        return (
                            <div key={msg.id || msg._id || i} className="flex items-center justify-center my-4">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-solar-gold bg-solar-gold/10 px-3.5 py-1 rounded-full border border-solar-gold/25 shadow-sm">
                                    ━━ {displayText} ━━
                                </span>
                            </div>
                        );
                    }
                    const isMe = msg.senderId === (user?.astrologerId || user?._id) || msg.senderModel === (user?.role === 'astrologer' ? 'Astrologer' : 'User');
                    const isSent = msg.status === 'sent';
                    const isDelivered = msg.status === 'delivered';
                    const isSeen = msg.status === 'seen';
                    
                    return (
                        <motion.div
                            key={msg._id || i}
                            id={`msg-${msg._id || i}`}
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            className={`flex items-end gap-1.5 group ${isMe ? 'justify-end' : 'justify-start'}`}
                        >
                            <div className={`flex items-center gap-1.5 max-w-[85%] ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                                <motion.div
                                    drag={!isReadOnly ? "x" : false}
                                    dragDirectionLock={true}
                                    dragConstraints={{ left: 0, right: 0 }}
                                    dragElastic={0.25}
                                    onDragEnd={(e, info) => {
                                        if (Math.abs(info.offset.x) > 35) {
                                            handleStartReply(msg);
                                        }
                                    }}
                                    className={`min-w-0 px-4 py-2.5 rounded-2xl relative shadow-2xl transition-all ${isMe
                                        ? 'bg-gradient-to-br from-electric-violet to-purple-600 text-[#ffffff] rounded-tr-none border border-white/10'
                                        : 'glass-panel bg-white/5 border border-white/10 text-slate-100 rounded-tl-none'
                                    }`}
                                >
                                    {/* Quoted Message Preview inside bubble */}
                                    {msg.replyTo && (
                                        <div 
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (msg.replyTo.id) {
                                                    const el = document.getElementById(`msg-${msg.replyTo.id}`);
                                                    if (el) {
                                                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                        el.classList.add('ring-2', 'ring-solar-gold');
                                                        setTimeout(() => el.classList.remove('ring-2', 'ring-solar-gold'), 1500);
                                                    }
                                                }
                                            }}
                                            className={`mb-2 p-2 rounded-xl text-left cursor-pointer transition-colors border-l-4 ${
                                                isMe 
                                                    ? 'bg-black/25 hover:bg-black/35 border-solar-gold text-white' 
                                                    : 'bg-white/10 hover:bg-white/15 border-electric-violet text-slate-100'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-1 mb-0.5">
                                                <span className={`text-[10px] font-bold tracking-tight truncate ${isMe ? 'text-solar-gold' : 'text-purple-300'}`}>
                                                    {getSenderLabel(msg.replyTo.senderModel, msg.replyTo.senderName)}
                                                </span>
                                                <Reply size={10} className="opacity-60 shrink-0" />
                                            </div>
                                            <p className="text-[11px] opacity-80 truncate line-clamp-1 select-none">
                                                {msg.replyTo.content || (msg.replyTo.mediaUrl ? 'Attachment' : '')}
                                            </p>
                                        </div>
                                    )}

                                    {msg.mediaType === 'matchmaking_card' && msg.matchData ? (
                                        <div className="mb-2 rounded-2xl border border-pink-400/35 bg-[#121636]/90 p-3 min-w-[230px] text-white">
                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                <span className="text-[9px] font-black uppercase tracking-widest text-pink-300">
                                                    Gun Milan Report
                                                </span>
                                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-pink-500/20 text-pink-200 border border-pink-400/30">
                                                    {msg.matchData.total}/{msg.matchData.maxTotal || 36}
                                                </span>
                                            </div>
                                            <div className="text-[11px] font-bold text-white leading-snug mb-1.5">
                                                <span className="text-sky-300">{msg.matchData.boyName}</span>
                                                <span className="mx-1.5 text-pink-400">♥</span>
                                                <span className="text-pink-300">{msg.matchData.girlName}</span>
                                            </div>
                                            {msg.matchData.verdict && (
                                                <p className="text-[10px] font-bold text-emerald-300 mb-2">
                                                    {msg.matchData.verdict} (Min {msg.matchData.minPass || 18}/36)
                                                </p>
                                            )}
                                            {msg.matchData.details && (
                                                <div className="grid grid-cols-2 gap-1 text-[9px]">
                                                    {[
                                                        { k: 'varna', l: 'Varna', m: 1 },
                                                        { k: 'vashya', l: 'Vashya', m: 2 },
                                                        { k: 'tara', l: 'Tara', m: 3 },
                                                        { k: 'yoni', l: 'Yoni', m: 4 },
                                                        { k: 'maitri', l: 'Maitri', m: 5 },
                                                        { k: 'gana', l: 'Gana', m: 6 },
                                                        { k: 'bhakoot', l: 'Bhakoot', m: 7 },
                                                        { k: 'nadi', l: 'Nadi', m: 8 }
                                                    ].map(({ k, l, m }) => (
                                                        <div key={k} className="flex items-center justify-between bg-white/5 rounded-md px-1.5 py-1">
                                                            <span className="text-slate-300">{l}</span>
                                                            <span className="font-black text-white">{msg.matchData.details[k] ?? 0}/{m}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <>
                                            {msg.mediaUrl && (
                                                <div className="mb-2 rounded-xl overflow-hidden">
                                                    {msg.mediaType?.startsWith('image/') ? (
                                                        <img 
                                                            src={msg.mediaUrl} 
                                                            alt="attachment" 
                                                            className="w-full h-auto max-h-48 object-cover rounded-lg cursor-pointer hover:opacity-90 transition-opacity" 
                                                            onClick={() => setSelectedImage(msg.mediaUrl)}
                                                        />
                                                    ) : (
                                                        <a href={msg.mediaUrl} target="_blank" rel="noopener noreferrer" className="text-sm underline flex items-center gap-1">
                                                            <Paperclip size={14} /> Download File
                                                        </a>
                                                    )}
                                                </div>
                                            )}
                                            <p className="text-[13px] font-medium leading-relaxed mb-1">{msg.content}</p>
                                        </>
                                    )}
                                    <div className={`flex items-center ${isMe ? 'justify-end' : 'justify-start'} gap-1.5 opacity-60`}>
                                        <span className="text-[8px] font-black uppercase tracking-tighter">
                                            {formatMsgTime(msg.createdAt)}
                                        </span>
                                        {isMe && (
                                            <span className="flex items-center">
                                                {isSeen ? (
                                                    <CheckCheck size={12} className="text-sky-300" />
                                                ) : isDelivered ? (
                                                    <CheckCheck size={12} className="text-white/70" />
                                                ) : (
                                                    <Check size={12} className="text-white/50" />
                                                )}
                                            </span>
                                        )}
                                    </div>
                                </motion.div>

                                {!isReadOnly && (
                                    <button
                                        type="button"
                                        onClick={() => handleStartReply(msg)}
                                        title="Reply"
                                        aria-label="Reply to message"
                                        className="opacity-70 hover:opacity-100 active:scale-90 transition-all p-1.5 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white shrink-0 self-center"
                                    >
                                        <Reply size={13} />
                                    </button>
                                )}
                            </div>
                        </motion.div>
                    );
                })}

                {/* Typing Indicator */}
                <AnimatePresence>
                    {isAstroTyping && (
                        <motion.div
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -10 }}
                            className="flex justify-start"
                        >
                            <div className="bg-white/5 border border-white/10 px-4 py-3 rounded-2xl rounded-tl-none">
                                <div className="flex gap-1">
                                    <span className="w-1.5 h-1.5 bg-electric-violet rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                    <span className="w-1.5 h-1.5 bg-electric-violet rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                    <span className="w-1.5 h-1.5 bg-electric-violet rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                <div ref={messagesEndRef} className="h-4" />
            </div>

            {/* Input Bar - WhatsApp Style */}
            <div className="flex-none z-30 px-3 pt-2 pb-safe bg-cosmic-indigo/90 backdrop-blur-xl border-t border-white/5">
                {isReadOnly ? (
                    user?.role !== 'astrologer' && isAstroAvailable ? (
                        <div className="py-2 px-1 flex flex-col gap-2 max-w-md mx-auto">
                            <div className="flex items-center justify-between text-[11px] px-1 text-slate-300">
                                <span className="flex items-center gap-1.5 font-bold">
                                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                    <span className="text-emerald-400 uppercase tracking-wider">
                                        {astrologer?.displayName || 'Astrologer'} is Available
                                    </span>
                                </span>
                                <span className="text-solar-gold font-bold">
                                    ₹{astrologer?.charges?.chatPerMinute || 10}/min
                                </span>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setConnectType('chat');
                                        setShowConnectModal(true);
                                    }}
                                    className="flex-1 py-3 px-4 bg-gradient-to-r from-electric-violet to-purple-600 hover:from-purple-600 hover:to-electric-violet text-white font-black text-xs uppercase tracking-wider rounded-2xl shadow-lg shadow-electric-violet/25 flex items-center justify-center gap-2 active:scale-98 transition-all"
                                >
                                    <MessageSquare size={16} />
                                    <span>Chat Again</span>
                                </button>
                                {astrologer?.isVoiceOnline && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setConnectType('call');
                                            setShowConnectModal(true);
                                        }}
                                        className="py-3 px-4 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-400 font-black text-xs uppercase tracking-wider rounded-2xl flex items-center justify-center gap-1.5 active:scale-98 transition-all"
                                    >
                                        <Phone size={16} />
                                        <span>Call</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : user?.role !== 'astrologer' && isAstroBusy ? (
                        <div className="py-3.5 px-3 flex items-center justify-between text-slate-400 text-xs max-w-md mx-auto">
                            <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                                <span className="text-amber-300 font-bold text-[11px] uppercase tracking-wider">
                                    {astrologer?.displayName || 'Astrologer'} is in another session
                                </span>
                            </div>
                            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Session Ended</span>
                        </div>
                    ) : (
                        <div className="text-center py-4 text-slate-400 font-bold uppercase tracking-widest text-[10px]">
                            {typeof showEndedPopup === 'string' ? showEndedPopup : "THIS SESSION HAS ENDED"}
                        </div>
                    )
                ) : (
                    <div className="max-w-md mx-auto mb-2">
                        {/* Replying Preview Banner */}
                        <AnimatePresence>
                            {replyingTo && (
                                <motion.div
                                    initial={{ opacity: 0, y: 8, height: 0 }}
                                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                                    exit={{ opacity: 0, y: 8, height: 0 }}
                                    className="mb-2 bg-slate-900/90 border border-white/10 rounded-2xl p-2.5 flex items-center justify-between gap-3 shadow-xl backdrop-blur-md"
                                >
                                    <div className="flex items-center gap-2.5 overflow-hidden flex-1 border-l-4 border-solar-gold pl-2.5">
                                        <Reply size={15} className="text-solar-gold shrink-0" />
                                        <div className="overflow-hidden flex-1 text-left">
                                            <p className="text-[11px] font-bold text-solar-gold leading-tight">
                                                Replying to {getSenderLabel(replyingTo.senderModel, replyingTo.senderName)}
                                            </p>
                                            <p className="text-xs text-slate-300 truncate leading-snug">
                                                {replyingTo.content}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setReplyingTo(null)}
                                        className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                                    >
                                        <X size={15} />
                                    </button>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* Quick Emoji Picker Drawer */}
                        <AnimatePresence>
                            {showEmojiPicker && (
                                <motion.div
                                    initial={{ opacity: 0, y: 10, scale: 0.98 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: 10, scale: 0.98 }}
                                    className="mb-2 bg-slate-900/95 border border-white/15 rounded-2xl p-3 shadow-2xl backdrop-blur-xl"
                                >
                                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-solar-gold flex items-center gap-1.5">
                                            <Sparkles size={13} /> Emojis & Astro Icons
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setShowEmojiPicker(false)}
                                            className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10"
                                        >
                                            <X size={14} />
                                        </button>
                                    </div>
                                    <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                                        <div>
                                            <p className="text-[9px] text-slate-400 font-bold mb-1 uppercase tracking-wider">Astro & Cosmic</p>
                                            <div className="grid grid-cols-8 gap-1 text-xl">
                                                {ASTRO_EMOJIS.map((emoji) => (
                                                    <button
                                                        key={emoji}
                                                        type="button"
                                                        onClick={() => handleEmojiSelect(emoji)}
                                                        className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-white/10 active:scale-90 transition transform"
                                                    >
                                                        {emoji}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-[9px] text-slate-400 font-bold mb-1 uppercase tracking-wider">Expressions & Blessings</p>
                                            <div className="grid grid-cols-8 gap-1 text-xl">
                                                {EXPRESSION_EMOJIS.map((emoji) => (
                                                    <button
                                                        key={emoji}
                                                        type="button"
                                                        onClick={() => handleEmojiSelect(emoji)}
                                                        className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-white/10 active:scale-90 transition transform"
                                                    >
                                                        {emoji}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        <div className="flex items-end gap-2">
                            <div className="flex-1 glass-panel border-white/10 rounded-[24px] p-1.5 flex items-center shadow-2xl min-h-[48px] overflow-hidden">
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="p-2 text-slate-400 hover:text-white transition-colors"
                                    title="Attach File"
                                >
                                    <Paperclip size={20} />
                                </button>
                                {user?.role !== 'astrologer' && isPalmistrySession && (
                                    <button
                                        type="button"
                                        onClick={() => setShowPalmModal(true)}
                                        className="relative p-2 text-amber-300 hover:text-amber-200 transition-colors"
                                        title="Share Palm Photo"
                                    >
                                        <Hand size={20} />
                                        {palmImages.length > 0 && (
                                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400" />
                                        )}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setShowEmojiPicker(prev => !prev)}
                                    className={`p-2 transition-colors ${showEmojiPicker ? 'text-solar-gold' : 'text-slate-400 hover:text-white'}`}
                                    title="Emojis"
                                >
                                    <Smile size={20} />
                                </button>
                                <input
                                    type="file"
                                    ref={fileInputRef}
                                    className="hidden"
                                    onChange={handleFileUpload}
                                    accept="image/*,.pdf,.doc,.docx"
                                />
                                <textarea
                                    ref={inputRef}
                                    rows={1}
                                    value={newMessage}
                                    onChange={(e) => {
                                        handleTyping(e);
                                        e.target.style.height = 'inherit';
                                        e.target.style.height = `${e.target.scrollHeight}px`;
                                    }}
                                    placeholder="Ask the stars..."
                                    className="flex-1 bg-transparent border-none outline-none text-white px-2 py-2 text-sm placeholder:text-slate-500 font-medium resize-none max-h-32"
                                    onFocus={() => {
                                        setTimeout(() => scrollToBottom(), 100);
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSend(e);
                                        }
                                    }}
                                />
                            </div>
                            <button
                                type="button"
                                disabled={!newMessage.trim()}
                                onPointerDown={(e) => {
                                    e.preventDefault(); // Prevents input from losing focus
                                    if (newMessage.trim()) handleSend(e);
                                }}
                                className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${newMessage.trim()
                                    ? 'bg-electric-violet text-white shadow-lg shadow-electric-violet/40 scale-100 rotate-0'
                                    : 'bg-white/10 text-slate-600 scale-90 -rotate-12'
                                    }`}
                            >
                                <Send size={20} className={newMessage.trim() ? "translate-x-0.5" : ""} />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Astrologer Kundali Modal */}
            <UserKundliModal 
                isOpen={showKundli} 
                onClose={() => setShowKundli(false)} 
                chatUser={chatUser}
                selectedProfiles={sessionProfiles}
                isMatchMaking={sessionIsMatchMaking}
                onShareChart={handleShareChart}
                onShareMatchResult={handleShareMatchResult}
                isLive={sessionActive}
            />

            {/* Select Profile Sheet for Reconnect Chat / Call */}
            <SelectProfileSheet
                isOpen={Boolean(reconnectProfileRequest)}
                onClose={() => { if (!connectLoading) setReconnectProfileRequest(null); }}
                mode={reconnectProfileRequest?.mode === 'call' ? 'call' : 'chat'}
                astrologerName={astrologer?.displayName || ""}
                submitting={connectLoading}
                onConfirm={(opts) => {
                    if (reconnectProfileRequest?.mode === 'call') {
                        handleStartCall(opts);
                    } else {
                        handleStartNewConsultation(reconnectProfileRequest?.keepHistory ?? true, opts);
                    }
                }}
            />

            {/* Palmistry Photo Upload & Inspector Modal */}
            <PalmSessionModal
                isOpen={showPalmModal}
                onClose={() => setShowPalmModal(false)}
                roomId={roomId}
                userRole={user?.role}
                palmImages={palmImages}
                onPalmImagesChange={setPalmImages}
                onPalmUploaded={handlePalmUploaded}
                isReadOnly={isReadOnly}
            />

            {/* AI Insights Modal */}
            <AIInsightsPanel
                isOpen={showAIInsights}
                onClose={() => setShowAIInsights(false)}
                userId={chatUser}
                onTipSelect={(tip) => {
                    setNewMessage(tip);
                    setShowAIInsights(false);
                    // optionally, focus the input if possible
                    if (inputRef.current) {
                        inputRef.current.focus();
                    }
                }}
            />

            {/* Low Balance Recharge Modal */}
            <AnimatePresence>
                {showLowBalanceModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-cosmic-indigo border border-white/10 p-6 rounded-2xl w-full max-w-sm shadow-2xl relative"
                        >
                            <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-amber-500 rounded-full p-3 shadow-lg">
                                <Wallet size={24} className="text-white" />
                            </div>
                            
                            <h3 className="text-xl font-bold text-white text-center mt-6 mb-2">Low Balance Warning</h3>
                            <p className="text-slate-300 text-sm text-center mb-6">
                                Your balance will be empty in about {lowBalanceMinutes} minute{lowBalanceMinutes > 1 ? 's' : ''}. Quick recharge now to continue your cosmic connection without interruption!
                            </p>
                            
                            <div className="space-y-3">
                                <button
                                    onClick={async () => {
                                        setRechargeProcessing(true);
                                        try {
                                            const res = await api.post('/wallet/recharge', { amount: 500 });
                                            if (res.data.success) {
                                                alert(`Razorpay Order Created: ${res.data.order_id}\nReady for Native Checkout Plugin Integration.`);
                                                setShowLowBalanceModal(false);
                                            } else {
                                                alert('Recharge initialization failed: ' + (res.data.message || 'Unknown error'));
                                            }
                                        } catch(e) {
                                            console.error('Recharge Error:', e);
                                            alert('Recharge initialization failed');
                                        } finally {
                                            setRechargeProcessing(false);
                                        }
                                    }}
                                    disabled={rechargeProcessing}
                                    className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                                >
                                    {rechargeProcessing ? 'Processing...' : 'Quick Recharge'}
                                </button>
                                
                                <button
                                    onClick={() => setShowLowBalanceModal(false)}
                                    className="w-full py-3 bg-white/5 hover:bg-white/10 text-slate-300 font-bold rounded-xl transition-colors"
                                >
                                    Close & Continue Chat
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Reconnect / New Consultation Modal */}
            <AnimatePresence>
                {showConnectModal && astrologer && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
                        onClick={() => setShowConnectModal(false)}
                    >
                        <motion.div
                            initial={{ y: 100, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 100, opacity: 0 }}
                            transition={{ type: "spring", damping: 25, stiffness: 350 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-cosmic-indigo border border-white/10 p-6 rounded-t-3xl sm:rounded-3xl w-full max-w-md shadow-2xl relative overflow-hidden"
                        >
                            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-electric-violet via-purple-500 to-solar-gold" />
                            
                            {/* Close Button */}
                            <button
                                onClick={() => setShowConnectModal(false)}
                                className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-full transition-colors"
                            >
                                <X size={18} />
                            </button>

                            {/* Astrologer Header */}
                            <div className="flex items-center gap-3.5 mb-5">
                                <img
                                    src={getImageUrl(astrologer.image)}
                                    alt={astrologer.displayName || "Astrologer"}
                                    className="w-14 h-14 rounded-2xl object-cover border-2 border-electric-violet/40 shadow-md"
                                />
                                <div>
                                    <div className="flex items-center gap-1.5">
                                        <h3 className="text-base font-black text-white">{astrologer.displayName}</h3>
                                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                    </div>
                                    <p className="text-xs text-solar-gold font-bold mt-0.5">
                                        {connectType === 'call' ? 'Audio Consultation' : 'Chat Consultation'} • ₹{connectType === 'call' ? (astrologer.charges?.callPerMinute || 20) : (astrologer.charges?.chatPerMinute || 10)}/min
                                    </p>
                                </div>
                            </div>

                            {/* Balance Info */}
                            <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 mb-5 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Wallet size={18} className="text-solar-gold" />
                                    <span className="text-xs text-slate-300 font-medium">Your Wallet Balance</span>
                                </div>
                                <span className="text-sm font-black text-white">₹{(user?.walletBalance || 0).toFixed(0)}</span>
                            </div>

                            {/* Low balance check */}
                            {(() => {
                                const rate = connectType === 'call' 
                                    ? (astrologer.charges?.callPerMinute || 20) 
                                    : (astrologer.charges?.chatPerMinute || 10);
                                const minRequired = rate * 3;
                                const hasLowBalance = (user?.walletBalance || 0) < minRequired;

                                if (hasLowBalance) {
                                    return (
                                        <div className="space-y-3">
                                            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-200">
                                                Minimum balance of ₹{minRequired} (3 minutes) is required to start this consultation.
                                            </div>
                                            <button
                                                onClick={() => {
                                                    setShowConnectModal(false);
                                                    router.push('/wallet');
                                                }}
                                                className="w-full py-3.5 bg-solar-gold hover:bg-yellow-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all active:scale-98"
                                            >
                                                Recharge Wallet Now
                                            </button>
                                        </div>
                                    );
                                }

                                if (connectType === 'call') {
                                    return (
                                        <div className="space-y-2.5">
                                            <button
                                                onClick={() => handleStartCall()}
                                                disabled={connectLoading}
                                                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-50"
                                            >
                                                <Phone size={16} />
                                                <span>{connectLoading ? 'Connecting...' : `Call Astro ${astrologer.displayName}`}</span>
                                            </button>
                                            <p className="text-[10px] text-slate-400 text-center">
                                                Timer & billing start only after the astrologer answers the call.
                                            </p>
                                        </div>
                                    );
                                }

                                return (
                                    <div className="space-y-3">
                                        <button
                                            onClick={() => handleStartNewConsultation(true)}
                                            disabled={connectLoading}
                                            className="w-full py-3.5 bg-electric-violet hover:bg-purple-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-electric-violet/30 flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-50"
                                        >
                                            <MessageSquare size={16} />
                                            <span>{connectLoading ? 'Starting...' : 'Continue Chat (Keep History)'}</span>
                                        </button>
                                        <p className="text-[10px] text-slate-400 text-center px-2">
                                            A new session will be created (0:00 timer & standard billing). Previous messages will remain visible for context.
                                        </p>

                                        <button
                                            onClick={() => handleStartNewConsultation(false)}
                                            disabled={connectLoading}
                                            className="w-full py-3 bg-white/5 hover:bg-white/10 text-slate-300 font-bold text-xs uppercase tracking-wider rounded-xl border border-white/10 transition-all active:scale-98 disabled:opacity-50"
                                        >
                                            Start Fresh Chat (Clear Window)
                                        </button>
                                    </div>
                                );
                            })()}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Image Viewer Modal */}
            <AnimatePresence>
                {selectedImage && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
                        onClick={() => setSelectedImage(null)}
                    >
                        <button 
                            className="absolute top-4 right-4 p-2 bg-white/10 rounded-full text-white hover:bg-white/20 transition-colors"
                            onClick={(e) => { e.stopPropagation(); setSelectedImage(null); }}
                        >
                            <X size={24} />
                        </button>
                        <motion.img 
                            initial={{ scale: 0.9 }}
                            animate={{ scale: 1 }}
                            exit={{ scale: 0.9 }}
                            src={selectedImage} 
                            alt="Zoomed attachment" 
                            className="max-w-full max-h-full object-contain rounded-xl cursor-default"
                            onClick={(e) => e.stopPropagation()} 
                        />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
