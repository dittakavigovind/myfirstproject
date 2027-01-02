const Chat = require('../models/Chat');
const Message = require('../models/Message');
const User = require('../models/User');
const AiInsightService = require('../services/AiInsightService');

// Get all chats for the logged-in user
exports.getChats = async (req, res) => {
    try {
        const chats = await Chat.find({
            participants: req.user.id
        })
            .populate('participants', 'name email role')
            .populate('lastMessage')
            .sort({ updatedAt: -1 });

        res.json(chats);
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

// Get messages for a specific chat
exports.getMessages = async (req, res) => {
    try {
        const messages = await Message.find({ chatId: req.params.chatId })
            .populate('sender', 'name')
            .sort({ createdAt: 1 });

        res.json(messages);
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

// Create or fetch existing chat with a user/astrologer
exports.createChat = async (req, res) => {
    const { partnerId } = req.body;

    try {
        // Check if chat already exists
        let chat = await Chat.findOne({
            participants: { $all: [req.user.id, partnerId] }
        });

        if (chat) {
            return res.json(chat);
        }

        const UserBlock = require('../models/UserBlock');
        // Because createChat uses user.id and partnerId (could be user to user, or user to astrologer)
        // For simplicity we check if any block exists between these two IDs regardless of model
        const blockExists = await UserBlock.findOne({
            $or: [
                { blockerId: req.user.id, blockedId: partnerId },
                { blockerId: partnerId, blockedId: req.user.id }
            ]
        });

        if (blockExists) {
            return res.status(403).json({ success: false, message: 'Interaction blocked by user preferences.' });
        }

        // Create new chat
        chat = new Chat({
            participants: [req.user.id, partnerId],
            status: 'active'
        });

        await chat.save();

        // Populate for frontend consistency
        chat = await Chat.findById(chat._id).populate('participants', 'name email role');

        res.json(chat);
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
};

const Session = require('../models/Session');
const Astrologer = require('../models/Astrologer');
const crypto = require('crypto');
const CryptoUtil = require('../utils/cryptoUtil');

// Map to hold 60-second timeouts for newly initiated sessions waiting for astrologer to answer
const pendingSessionTimers = new Map();

const clearPendingSessionTimer = (roomId) => {
    if (pendingSessionTimers.has(roomId)) {
        clearTimeout(pendingSessionTimers.get(roomId));
        pendingSessionTimers.delete(roomId);
        console.log(`[SessionTimeout] Cleared pending timeout for room ${roomId}`);
    }
};

const resetConsecutiveMissed = async (userId) => {
    try {
        if (userId) {
            await User.findByIdAndUpdate(userId, { consecutiveMissedSessions: 0 });
        }
    } catch (e) {
        console.error('Error resetting consecutive missed sessions:', e);
    }
};

const triggerAutoOfflineForAstrologer = async (astrologerId, astroUserId, io) => {
    try {
        console.log(`[AutoOffline] Astrologer (${astrologerId}) missed consecutive requests. Setting to OFFLINE.`);

        await Astrologer.findByIdAndUpdate(astrologerId, {
            isOnline: false,
            isChatOnline: false,
            isVoiceOnline: false,
            isVideoOnline: false,
            isBusy: false,
            'statusBackup.isChatOnline': false,
            'statusBackup.isVoiceOnline': false,
            'statusBackup.isVideoOnline': false
        });

        const updatedUser = await User.findByIdAndUpdate(
            astroUserId,
            {
                isOnline: false,
                isChatOnline: false,
                isVoiceOnline: false,
                isVideoOnline: false,
                consecutiveMissedSessions: 0
            },
            { new: true }
        );

        // Close active AstrologerOnlineSession
        const AstrologerOnlineSession = require('../models/AstrologerOnlineSession');
        const activeOnlineSession = await AstrologerOnlineSession.findOne({
            astrologerId,
            status: 'active'
        });
        if (activeOnlineSession) {
            const now = new Date();
            activeOnlineSession.logoutTime = now;
            activeOnlineSession.totalOnlineMinutes = Math.floor((now - activeOnlineSession.loginTime) / 60000);
            activeOnlineSession.status = 'auto_closed';
            await activeOnlineSession.save();
        }

        if (io) {
            io.emit('astrologer_status_changed', {
                astrologerId: astrologerId.toString(),
                status: 'offline',
                isOnline: false,
                isChatOnline: false,
                isVoiceOnline: false,
                isVideoOnline: false,
                isBusy: false
            });
        }

        // Send Push Notification to astrologer informing them
        if (updatedUser && updatedUser.fcmTokens && updatedUser.fcmTokens.length > 0) {
            try {
                const { getMessaging } = require('firebase-admin/messaging');
                const offlineNotif = {
                    notification: {
                        title: 'Switched to Offline',
                        body: 'You were set to Offline after missing 2 consecutive requests. Open the app to go Online when ready.'
                    },
                    data: {
                        actionLink: '/profile',
                        type: 'auto_offline'
                    },
                    tokens: [...new Set(updatedUser.fcmTokens)]
                };
                await getMessaging().sendEachForMulticast(offlineNotif);
            } catch (fcmErr) {
                console.error('Failed to send auto-offline FCM:', fcmErr);
            }
        }
    } catch (err) {
        console.error('Error in triggerAutoOfflineForAstrologer:', err);
    }
};

const scheduleSessionTimeout = (roomId, astrologerId, astroUserId, io) => {
    clearPendingSessionTimer(roomId);

    const timer = setTimeout(async () => {
        try {
            pendingSessionTimers.delete(roomId);
            const currentSession = await Session.findOne({ roomId, status: 'initiated' });
            if (!currentSession) return; // Answered, declined, or ended already

            // SAFETY CHECK: Verify whether the astrologer actually responded in Firestore or MongoDB before marking missed!
            let astrologerAnswered = false;
            let astroMsgTime = null;

            try {
                require('../config/firebase');
                const { getApps } = require('firebase-admin/app');
                const { getFirestore } = require('firebase-admin/firestore');
                if (getApps().length > 0) {
                    const messagesSnap = await getFirestore()
                        .collection('chat_sessions')
                        .doc(roomId)
                        .collection('messages')
                        .get();

                    if (!messagesSnap.empty) {
                        for (const doc of messagesSnap.docs) {
                            const data = doc.data();
                            const isAstro = data.senderModel === 'Astrologer' || 
                                           data.senderRole === 'astrologer' || 
                                           data.senderId === astrologerId.toString() ||
                                           data.senderId === astroUserId.toString();
                            
                            // Must NOT be a copied history message or divider
                            if (isAstro && !data.isHistory && !data.isDivider) {
                                astrologerAnswered = true;
                                astroMsgTime = data.createdAt;
                                break;
                            }
                        }
                    }
                }
            } catch (fsCheckErr) {
                console.error('[SessionTimeout] Error checking Firestore for astrologer messages:', fsCheckErr);
            }

            if (!astrologerAnswered) {
                // Also check MongoDB Message collection
                const mongoAstroMsg = await Message.findOne({
                    sessionId: currentSession._id,
                    senderModel: 'Astrologer'
                });
                if (mongoAstroMsg) {
                    astrologerAnswered = true;
                    astroMsgTime = mongoAstroMsg.createdAt;
                }
            }

            if (astrologerAnswered) {
                console.log(`[SessionTimeout] Astrologer DID respond to session ${roomId}. Rescuing session to active!`);
                const { activateSession } = require('../sockets/chatSocket');
                await activateSession(currentSession, io, astroMsgTime);
                return;
            }

            console.log(`[SessionTimeout] Astrologer did not answer session ${roomId} in 60s. Marking missed.`);

            currentSession.status = 'missed';
            currentSession.endTime = new Date();
            currentSession.terminationReason = 'astrologer_no_answer';
            currentSession.endedBy = 'system';
            await currentSession.save();

            // Update Firestore so real-time onSnapshot listeners in mobile app react immediately
            try {
                require('../config/firebase');
                const { getApps } = require('firebase-admin/app');
                const { getFirestore } = require('firebase-admin/firestore');
                if (getApps().length > 0) {
                    await getFirestore().collection('chat_sessions').doc(roomId).set({
                        status: 'missed',
                        terminationReason: 'astrologer_no_answer',
                        endedAt: Date.now()
                    }, { merge: true });
                }
            } catch (fsErr) {
                console.error('Failed to update Firestore on session timeout:', fsErr);
            }

            // Notify user and room
            if (io) {
                const timeoutPayload = {
                    roomId,
                    reason: 'Astrologer did not answer. Please try again or choose another astrologer.',
                    status: 'missed',
                    endedBy: 'system',
                    sessionType: currentSession.sessionType
                };
                io.to(roomId).emit('session_ended', timeoutPayload);
                io.to(`user_${currentSession.userId}`).emit('session_declined', timeoutPayload);
                io.to(`astro_${currentSession.astrologerId}`).emit('session_ended', timeoutPayload);
            }

            // Unset astrologer busy state
            await Astrologer.findByIdAndUpdate(astrologerId, { isBusy: false });

            // Increment missedSessions and consecutiveMissedSessions
            const updatedUser = await User.findByIdAndUpdate(
                astroUserId,
                { $inc: { missedSessions: 1, consecutiveMissedSessions: 1 } },
                { new: true }
            );

            // CIRCUIT BREAKER: Auto-offline if 2 in a row missed
            if (updatedUser && (updatedUser.consecutiveMissedSessions || 0) >= 2) {
                await triggerAutoOfflineForAstrologer(astrologerId, astroUserId, io);
            }
        } catch (err) {
            console.error('Error in session timeout timer callback:', err);
        }
    }, 60000); // 60 seconds

    pendingSessionTimers.set(roomId, timer);
};

const formatConsultationDivider = (date = new Date()) => {
    try {
        const d = new Date(date);
        const day = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
        const time = d.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();
        return `━━ New Consultation • ${day}, ${time} ━━`;
    } catch (e) {
        return '━━ New Consultation ━━';
    }
};

// @desc Start a paid chat session
// @route POST /api/chat/start-paid
exports.startPaidChat = async (req, res) => {
    try {
        const { astrologerId, sessionType = 'chat', previousRoomId, selectedProfiles, isMatchMaking } = req.body;
        const userId = req.user.id;

        const astrologer = await Astrologer.findById(astrologerId);
        if (!astrologer) return res.status(404).json({ success: false, message: 'Astrologer not found' });

        const UserBlock = require('../models/UserBlock');
        const blockExists = await UserBlock.findOne({
            $or: [
                { blockerId: userId, blockerModel: 'User', blockedId: astrologerId, blockedModel: 'Astrologer' },
                { blockerId: astrologerId, blockerModel: 'Astrologer', blockedId: userId, blockedModel: 'User' },
                // Legacy blocks support (where astrologer blocked using their User ID)
                { blockerId: astrologer.userId, blockerModel: 'Astrologer', blockedId: userId, blockedModel: 'User' }
            ]
        });

        if (blockExists) {
            return res.status(403).json({ success: false, message: 'Interaction blocked by user preferences.' });
        }

        // Ensure astrologer is active and online
        if (sessionType === 'audio') {
            if (!astrologer.isVoiceOnline) {
                console.error(`[StartPaidChat] 400 Error: Astrologer ${astrologer.displayName} is offline for voice.`);
                return res.status(400).json({ success: false, message: 'Astrologer is currently offline for calls' });
            }
        } else if (sessionType === 'video') {
            if (!astrologer.isVideoOnline) {
                console.error(`[StartPaidChat] 400 Error: Astrologer ${astrologer.displayName} is offline for video.`);
                return res.status(400).json({ success: false, message: 'Astrologer is currently offline for video' });
            }
        } else {
            if (!astrologer.isChatOnline) {
                console.error(`[StartPaidChat] 400 Error: Astrologer ${astrologer.displayName} is offline for chat.`);
                return res.status(400).json({ success: false, message: 'Astrologer is currently offline for chat' });
            }
        }

        // Ensure astrologer is not busy in another session
        const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
        const existingSession = await Session.findOne({
            astrologerId,
            $or: [
                { status: 'active' },
                { status: 'initiated', createdAt: { $gte: fiveMinsAgo } }
            ]
        });

        if (existingSession || astrologer.isBusy) {
            console.error(`[StartPaidChat] 400 Error: Astrologer ${astrologer.displayName} is currently busy.`);
            return res.status(400).json({ success: false, message: 'Astrologer is currently busy in another session' });
        }

        const pricePerMinute = sessionType === 'audio' 
            ? (astrologer.charges?.callPerMinute || 20) 
            : (sessionType === 'video' ? (astrologer.charges?.videoPerMinute || 25) : (astrologer.charges?.chatPerMinute || 10));

        const user = await User.findById(userId);
        if (user.walletBalance < (pricePerMinute * 3)) {
            console.error(`[StartPaidChat] 400 Error: Insufficient balance. User ${user.phone} has ₹${user.walletBalance}, needs ₹${pricePerMinute * 3}`);
            return res.status(400).json({ success: false, message: `Insufficient balance. Minimum 3 minutes required (₹${pricePerMinute * 3}).` });
        }

        // Sanitize optional selectedProfiles & isMatchMaking for consultation context
        let sanitizedProfiles = [];
        const usedSavedChartIds = [];
        if (Array.isArray(selectedProfiles) && selectedProfiles.length > 0) {
            sanitizedProfiles = selectedProfiles.slice(0, 2).map((p) => {
                let dateStr = '';
                if (p?.date) {
                    if (typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(p.date)) {
                        dateStr = p.date.slice(0, 10);
                    } else {
                        const d = new Date(p.date);
                        if (!isNaN(d.getTime())) {
                            dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                        }
                    }
                }
                const g = typeof p?.gender === 'string' ? p.gender.trim().toLowerCase() : '';
                if (!p?.isSelf && p?.profileId) {
                    usedSavedChartIds.push(String(p.profileId));
                }
                return {
                    name: typeof p?.name === 'string' ? p.name.trim() : '',
                    gender: ['male', 'female', 'other'].includes(g) ? g : '',
                    date: dateStr,
                    time: typeof p?.time === 'string' ? p.time.trim() : '',
                    place: typeof p?.place === 'string' ? p.place.trim() : '',
                    lat: p?.lat !== undefined && p?.lat !== null && p?.lat !== '' ? Number(p.lat) : undefined,
                    lng: p?.lng !== undefined && p?.lng !== null && p?.lng !== '' ? Number(p.lng) : undefined,
                    timezone: p?.timezone !== undefined && p?.timezone !== null && p?.timezone !== '' ? Number(p.timezone) : 5.5,
                    isSelf: Boolean(p?.isSelf)
                };
            }).filter(p => p.name || (p.date && p.time));
        }

        const genders = sanitizedProfiles.map(p => p.gender);
        const canMatchMake =
            sanitizedProfiles.length === 2 &&
            ((genders[0] === 'male' && genders[1] === 'female') ||
             (genders[0] === 'female' && genders[1] === 'male'));
        const finalIsMatchMaking = Boolean(isMatchMaking && canMatchMake);

        // Create a unique Room ID
        const roomId = crypto.randomBytes(16).toString('hex');

        const session = await Session.create({
            roomId,
            userId,
            astrologerId,
            pricePerMinute,
            sessionType: sessionType,
            status: 'initiated',
            startTime: null,
            selectedProfiles: sanitizedProfiles,
            isMatchMaking: finalIsMatchMaking
        });

        // Lock saved profile(s) used in this session so they can no longer be edited
        if (usedSavedChartIds.length > 0) {
            try {
                const mongoose = require('mongoose');
                const validObjectIds = usedSavedChartIds
                    .filter(id => mongoose.Types.ObjectId.isValid(id))
                    .map(id => new mongoose.Types.ObjectId(id));
                if (validObjectIds.length > 0) {
                    await User.updateOne(
                        { _id: userId },
                        { $set: { 'savedCharts.$[elem].hasSession': true } },
                        { arrayFilters: [{ 'elem._id': { $in: validObjectIds } }] }
                    );
                }
            } catch (lockErr) {
                console.error('[StartPaidChat] Failed to lock saved profile(s):', lockErr);
            }
        }

        // Emit Socket Event for Real-Time Foreground Alert
        const io = req.app.get('io');
        if (io) {
            io.to(`astro_${astrologerId}`).emit('incoming_session', {
                roomId,
                sessionType: sessionType,
                userId,
                userName: user.name || 'User',
                timestamp: new Date()
            });
        }

        // Send FCM Push Notification for Background Alert
        try {
            require('../config/firebase'); // ensure initialized
            const { getApps } = require('firebase-admin/app');
            const { getFirestore, FieldValue } = require('firebase-admin/firestore');
            const { getMessaging } = require('firebase-admin/messaging');
            if (getApps().length > 0) {
                // 1. Initialize Firestore Chat Room
                try {
                    const firestore = getFirestore();
                    await firestore.collection('chat_sessions').doc(roomId).set({
                        roomId: roomId,
                        astrologerId: astrologerId.toString(),
                        userId: userId.toString(),
                        status: 'initiated',
                        isMatchMaking: finalIsMatchMaking,
                        createdAt: FieldValue.serverTimestamp(),
                        updatedAt: FieldValue.serverTimestamp()
                    });
                    console.log(`[StartPaidChat] Firestore room ${roomId} initialized with status initiated`);

                    // If previousRoomId is provided, carry over prior messages into new session room
                    if (previousRoomId) {
                        try {
                            const newMessagesCol = firestore
                                .collection('chat_sessions')
                                .doc(roomId)
                                .collection('messages');

                            const prevMessagesSnap = await firestore
                                .collection('chat_sessions')
                                .doc(previousRoomId)
                                .collection('messages')
                                .orderBy('createdAt', 'asc')
                                .get();

                            if (!prevMessagesSnap.empty) {
                                const batch = firestore.batch();
                                let maxCreatedAt = 0;
                                prevMessagesSnap.docs.forEach((docSnap) => {
                                    const data = docSnap.data();
                                    let msgTime = 0;
                                    if (typeof data.createdAt === 'number') msgTime = data.createdAt;
                                    else if (data.createdAt?._seconds) msgTime = data.createdAt._seconds * 1000;
                                    else if (data.createdAt?.seconds) msgTime = data.createdAt.seconds * 1000;
                                    else if (data.createdAt) {
                                        const d = new Date(data.createdAt).getTime();
                                        if (!isNaN(d)) msgTime = d;
                                    }
                                    if (msgTime > maxCreatedAt) maxCreatedAt = msgTime;

                                    const newDocRef = newMessagesCol.doc();
                                    batch.set(newDocRef, {
                                        ...data,
                                        createdAt: msgTime || Date.now(),
                                        isHistory: true
                                    });
                                });

                                const dividerTime = maxCreatedAt > 0 ? (maxCreatedAt + 1) : (Date.now() - 1000);
                                const dividerRef = newMessagesCol.doc();
                                const dividerLabel = formatConsultationDivider(new Date());
                                batch.set(dividerRef, {
                                    senderId: 'system',
                                    senderRole: 'system',
                                    content: dividerLabel,
                                    text: dividerLabel,
                                    sessionStartTime: Date.now(),
                                    createdAt: dividerTime,
                                    isDivider: true,
                                    isHistory: true
                                });

                                await batch.commit();
                                console.log(`[StartPaidChat] Copied ${prevMessagesSnap.size} history messages to room ${roomId}`);
                            } else {
                                const prevSession = await Session.findOne({ roomId: previousRoomId });
                                if (prevSession) {
                                    const mongoMessages = await Message.find({ sessionId: prevSession._id }).sort({ createdAt: 1 });
                                    if (mongoMessages && mongoMessages.length > 0) {
                                        const batch = firestore.batch();
                                        let maxCreatedAt = 0;
                                        mongoMessages.forEach((msg) => {
                                            let content = msg.content;
                                            if (msg.isEncrypted && msg.iv) {
                                                content = CryptoUtil.decrypt(msg.content, msg.iv);
                                            }
                                            const msgTime = msg.createdAt ? new Date(msg.createdAt).getTime() : 0;
                                            if (msgTime > maxCreatedAt) maxCreatedAt = msgTime;

                                            const newDocRef = newMessagesCol.doc();
                                            batch.set(newDocRef, {
                                                senderId: msg.sender?.toString() || msg.senderId?.toString(),
                                                senderRole: msg.senderRole || (msg.sender?.toString() === userId.toString() ? 'user' : 'astrologer'),
                                                senderModel: msg.senderRole === 'astrologer' || msg.sender?.toString() !== userId.toString() ? 'Astrologer' : 'User',
                                                content: content,
                                                text: content,
                                                createdAt: msgTime || Date.now(),
                                                isHistory: true
                                            });
                                        });

                                        const dividerTime = maxCreatedAt > 0 ? (maxCreatedAt + 1) : (Date.now() - 1000);
                                        const dividerRef = newMessagesCol.doc();
                                        const dividerLabel = formatConsultationDivider(new Date());
                                        batch.set(dividerRef, {
                                            senderId: 'system',
                                            senderRole: 'system',
                                            content: dividerLabel,
                                            text: dividerLabel,
                                            sessionStartTime: Date.now(),
                                            createdAt: dividerTime,
                                            isDivider: true,
                                            isHistory: true
                                        });

                                        await batch.commit();
                                        console.log(`[StartPaidChat] Copied ${mongoMessages.length} MongoDB history messages to room ${roomId}`);
                                    }
                                }
                            }
                        } catch (copyErr) {
                            console.error('[StartPaidChat] Error copying previous messages:', copyErr);
                        }
                    }
                } catch (fsErr) {
                    console.error('Failed to initialize Firestore room:', fsErr);
                }

                // 2. Send Push Notification
                const astroUser = await User.findOne({ _id: astrologer.userId }).select('fcmTokens');
                if (astroUser && astroUser.fcmTokens && astroUser.fcmTokens.length > 0) {
                    const isCall = sessionType === 'audio' || sessionType === 'video';
                    const notifTitle = sessionType === 'audio' 
                        ? 'Incoming Audio Call!' 
                        : (sessionType === 'video' ? 'Incoming Video Call!' : 'New Chat Request!');
                    const notifBody = `${user.name || 'A Seeker'} has requested a ${sessionType === 'audio' ? 'call' : (sessionType === 'video' ? 'video call' : 'chat')} with you. Tap to join.`;
                    const actionLink = isCall
                        ? `/call/room?id=${roomId}`
                        : `/chat/room?id=${roomId}`;

                    const messagePayload = {
                        notification: {
                            title: notifTitle,
                            body: notifBody
                        },
                        data: {
                            actionLink: actionLink,
                            type: isCall ? 'incoming_call' : 'incoming_chat',
                            roomId: roomId,
                            sessionType: sessionType,
                            callerName: user.name || 'A Seeker'
                        },
                        android: {
                            priority: 'high',
                            notification: {
                                channelId: isCall ? 'astro_call_alerts_v1' : 'astro_chat_alerts_v3',
                                sound: isCall ? 'call_alert' : 'chat_alert',
                                priority: 'max',
                                defaultSound: false,
                                defaultVibrateTimings: true,
                                visibility: 'public'
                            }
                        },
                        apns: {
                            payload: {
                                aps: {
                                    sound: isCall ? 'call_alert.wav' : 'chat_alert.wav',
                                    contentAvailable: true
                                }
                            }
                        },
                        tokens: [...new Set(astroUser.fcmTokens)]
                    };
                    await getMessaging().sendEachForMulticast(messagePayload);
                    console.log(`[StartPaidChat] Push Notification sent to Astrologer`);
                }
            }
        } catch (pushErr) {
            console.error('Failed to send Push Notification for new chat:', pushErr);
        }

        // Schedule 60-second auto-timeout if astrologer does not answer
        scheduleSessionTimeout(roomId, astrologerId, astrologer.userId, io);

        res.status(200).json({ success: true, roomId, session });
    } catch (err) {
        console.error('Start Paid Chat Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};
// @desc Get session details without messages (Fast)
// @route GET /api/chat/session/:roomId/metadata
exports.getSessionMetadata = async (req, res) => {
    try {
        const { roomId } = req.params;
        const session = await Session.findOne({ roomId })
            .populate({
                path: 'astrologerId',
                select: 'displayName image skills charges isOnline isChatOnline isVoiceOnline isVideoOnline isBusy features'
            })
            .populate({
                path: 'userId',
                select: 'name birthDetails profileImage gender phone mobileNumber'
            });
        if (!session) return res.status(404).json({ success: false, message: 'Session not found' });

        res.json({
            success: true,
            session,
            showSessionEndedBy: session.endedBy || null
        });
    } catch (error) {
        console.error('getSessionMetadata Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Get messages for a specific session
// @route GET /api/chat/session/:roomId/messages
exports.getSessionMessages = async (req, res) => {
    try {
        const { roomId } = req.params;
        const session = await Session.findOne({ roomId })
            .populate({
                path: 'astrologerId',
                select: 'displayName image skills charges isOnline isChatOnline isVoiceOnline isVideoOnline isBusy features'
            })
            .populate({
                path: 'userId',
                select: 'name birthDetails profileImage gender phone mobileNumber'
            });
        if (!session) return res.status(404).json({ success: false, message: 'Session not found' });

        let messages = await Message.find({ sessionId: session._id })
            .sort({ createdAt: 1 });

        // Decrypt messages before sending to client
        messages = messages.map(msg => {
            const m = msg.toObject();
            if (m.isEncrypted && m.iv) {
                m.content = CryptoUtil.decrypt(m.content, m.iv);
            }
            return m;
        });

        // Fallback to Firebase if MongoDB has no messages
        if (messages.length === 0) {
            try {
                require('../config/firebase');
                const { getApps } = require('firebase-admin/app');
                const { getFirestore } = require('firebase-admin/firestore');
                if (getApps().length > 0) {
                    const db = getFirestore();
                    const snapshot = await db.collection('chat_sessions')
                        .doc(roomId)
                        .collection('messages')
                        .orderBy('createdAt', 'asc')
                        .get();
                    
                    if (!snapshot.empty) {
                        snapshot.forEach(doc => {
                            const data = doc.data();
                            // Safely handle Firestore Timestamps
                            if (data.createdAt) {
                                if (typeof data.createdAt.toDate === 'function') {
                                    data.createdAt = data.createdAt.toDate();
                                } else if (data.createdAt._seconds !== undefined) {
                                    data.createdAt = new Date(data.createdAt._seconds * 1000);
                                }
                            }
                            messages.push({ _id: doc.id, ...data });
                        });
                    }
                }
            } catch (fbError) {
                console.error("Firebase admin fetch error:", fbError);
            }
        }

        let showSessionEndedBy = { toUser: true, toAstrologer: true };
        try {
            const AppConfig = require('../models/AppConfig');
            const config = await AppConfig.findOne({});
            if (config && config.showSessionEndedBy) {
                showSessionEndedBy = config.showSessionEndedBy;
            }
        } catch (err) {
            console.error('Error fetching AppConfig for showSessionEndedBy:', err);
        }

        res.status(200).json({ success: true, messages, session, showSessionEndedBy });
    } catch (err) {
        console.error('Get Session Messages Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Get active sessions for the logged-in astrologer
// @route GET /api/chat/astrologer/sessions
exports.getSessions = async (req, res) => {
    try {
        const astrologer = await Astrologer.findOne({ userId: req.user.id });
        if (!astrologer) return res.status(404).json({ success: false, message: 'Astrologer profile not found' });

        const sessions = await Session.find({
            astrologerId: astrologer._id,
            status: { $in: ['initiated', 'active'] }
        }).populate({ path: 'userId', select: 'name displayName', strictPopulate: false });

        res.status(200).json({ success: true, sessions });
    } catch (err) {
        console.error('Get Astrologer Sessions Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};
// @desc Get active session for the logged-in user
// @route GET /api/chat/active-session
exports.getActiveSession = async (req, res) => {
    try {
        let query = { userId: req.user.id };
        let populatePath = 'astrologerId';
        let populateSelect = 'displayName image charges profileImage name';

        if (req.user.role === 'astrologer') {
            const astrologer = await Astrologer.findOne({ userId: req.user.id });
            if (astrologer) {
                query = { astrologerId: astrologer._id };
                populatePath = 'userId';
                populateSelect = 'name displayName profileImage phone';
            }
        }

        // Clean up orphaned initiated sessions older than 5 minutes
        const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
        await Session.updateMany(
            { ...query, status: 'initiated', createdAt: { $lt: fiveMinsAgo } },
            { $set: { status: 'failed', terminationReason: 'Timeout' } }
        );

        const session = await Session.findOne({
            ...query,
            status: { $in: ['initiated', 'active'] }
        })
        .sort({ createdAt: -1 })
        .populate({
            path: populatePath,
            select: populateSelect,
            strictPopulate: false
        });

        if (!session) return res.status(200).json({ success: true, session: null });

        res.status(200).json({ success: true, session });
    } catch (err) {
        console.error('Get Active Session Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc End a specific session by roomId reliably
// @route POST /api/chat/session/:roomId/end
exports.endSessionApi = async (req, res) => {
    try {
        const { roomId } = req.params;
        const { reason = 'Session ended by ' + req.user.role, astrologerEndReason } = req.body;
        const io = req.app.get('io');
        
        clearPendingSessionTimer(roomId);

        // Find session first to verify ownership
        const session = await Session.findOne({ roomId });
        if (!session) {
            return res.status(404).json({ success: false, message: 'Session not found' });
        }

        // Perform the exact same DB update as the socket terminateSession does
        const updatedSession = await Session.findOneAndUpdate(
            { roomId, status: { $in: ['initiated', 'active'] } },
            {
                status: 'completed',
                endTime: new Date(),
                paymentStatus: 'completed',
                terminationReason: reason,
                endedBy: req.user.role,
                ...(req.user.role === 'astrologer' && astrologerEndReason ? { astrologerEndReason } : {})
            },
            { new: true }
        );

        if (updatedSession) {
            const otherActiveSessions = await Session.countDocuments({
                astrologerId: updatedSession.astrologerId,
                status: 'active',
                _id: { $ne: updatedSession._id }
            });

            if (otherActiveSessions === 0) {
                const astro = await Astrologer.findByIdAndUpdate(updatedSession.astrologerId, { isBusy: false }, { new: true });
                if (astro && io) {
                    io.emit('astrologer_status_changed', { 
                        astrologerId: updatedSession.astrologerId.toString(), 
                        isBusy: false,
                        isChatOnline: astro.isChatOnline,
                        isVoiceOnline: astro.isVoiceOnline,
                        isVideoOnline: astro.isVideoOnline,
                        isOnline: astro.isOnline
                    });
                }
            }

            let showSessionEndedBy = { toUser: true, toAstrologer: true };
            try {
                const AppConfig = require('../models/AppConfig');
                const config = await AppConfig.findOne({});
                if (config && config.showSessionEndedBy) {
                    showSessionEndedBy = config.showSessionEndedBy;
                }
            } catch (err) {
                console.error('Error fetching AppConfig for showSessionEndedBy:', err);
            }

            if (io) {
                const payload = {
                    roomId,
                    reason,
                    endedBy: req.user.role,
                    showSessionEndedBy,
                    totalDuration: updatedSession.totalDuration,
                    totalDeducted: updatedSession.totalAmountDeducted
                };
                io.to(roomId).emit('session_ended', payload);
                io.to(`astro_${updatedSession.astrologerId}`).emit('session_ended', payload);
                io.to(`user_${updatedSession.userId}`).emit('session_ended', payload);

                const sockets = await io.in(roomId).fetchSockets();
                sockets.forEach(s => s.leave(roomId));
            }
            
            // Explicitly stop the billing engine and sync Firestore status
            try {
                const { stopBillingEngine } = require('../sockets/chatSocket');
                stopBillingEngine(roomId);
            } catch (e) {
                console.error('Error stopping billing engine in endSessionApi:', e);
            }

            try {
                require('../config/firebase');
                const { getApps } = require('firebase-admin/app');
                const { getFirestore } = require('firebase-admin/firestore');
                if (getApps().length > 0) {
                    await getFirestore().collection('chat_sessions').doc(roomId).set({
                        status: 'completed',
                        terminationReason: reason,
                        endedBy: req.user.role,
                        endedAt: Date.now(),
                        updatedAt: Date.now()
                    }, { merge: true });
                }
            } catch (fsErr) {
                console.error('Failed to update Firestore room on endSessionApi:', fsErr);
            }

            // Generate AI Insights asynchronously (don't block API response)
            if (updatedSession.sessionType === 'chat') {
                AiInsightService.generateSessionSummary(updatedSession._id).catch(err => {
                    console.error('AI Insight Generation Error (endSessionApi):', err);
                });
            }
        }

        res.status(200).json({ success: true, message: 'Session terminated successfully' });
    } catch (err) {
        console.error('End Session API Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Decline an incoming session by astrologer
// @route POST /api/chat/session/:roomId/decline
exports.declineSession = async (req, res) => {
    try {
        const { roomId } = req.params;
        const io = req.app.get('io');
        
        clearPendingSessionTimer(roomId);

        // Find session
        const session = await Session.findOne({ roomId, status: 'initiated' });
        if (!session) {
            return res.status(404).json({ success: false, message: 'Session not found or already active/completed' });
        }

        const astrologer = await Astrologer.findOne({ userId: req.user.id });
        if (!astrologer || session.astrologerId.toString() !== astrologer._id.toString()) {
            return res.status(403).json({ success: false, message: 'Not authorized to decline this session' });
        }

        // Update session status
        const updatedSession = await Session.findByIdAndUpdate(
            session._id,
            {
                status: 'failed',
                endTime: new Date(),
                terminationReason: 'declined_by_astrologer',
                endedBy: 'astrologer'
            },
            { new: true }
        );

        // Increment missed sessions and consecutive missed sessions for the astrologer user
        const updatedUser = await User.findByIdAndUpdate(
            req.user.id,
            { $inc: { missedSessions: 1, consecutiveMissedSessions: 1 } },
            { new: true }
        );

        // Update Astrologer to not busy
        await Astrologer.findByIdAndUpdate(astrologer._id, { isBusy: false });
        if (io) {
            io.emit('astrologer_status_changed', { 
                astrologerId: astrologer._id.toString(), 
                isBusy: false,
                isChatOnline: astrologer.isChatOnline,
                isVoiceOnline: astrologer.isVoiceOnline,
                isVideoOnline: astrologer.isVideoOnline,
                isOnline: astrologer.isOnline
            });
        }

        // Notify user
        if (io) {
            const payload = {
                roomId,
                reason: 'Astrologer declined the session',
                endedBy: 'astrologer',
                sessionType: session.sessionType
            };
            io.to(roomId).emit('session_ended', payload);
            io.to(`user_${session.userId}`).emit('session_declined', payload);
            io.to(`astro_${session.astrologerId}`).emit('session_declined', payload);
            const sockets = await io.in(roomId).fetchSockets();
            sockets.forEach(s => s.leave(roomId));
        }

        // Circuit breaker: auto-offline if 2 in a row missed or declined
        if (updatedUser && (updatedUser.consecutiveMissedSessions || 0) >= 2) {
            await triggerAutoOfflineForAstrologer(astrologer._id, astrologer.userId, io);
        }

        res.status(200).json({ success: true, message: 'Session declined' });

        // Update Firestore if using it for background alerts
        try {
            require('../config/firebase');
            const { getApps } = require('firebase-admin/app');
            const { getFirestore, FieldValue } = require('firebase-admin/firestore');
            if (getApps().length > 0) {
                await getFirestore().collection('chat_sessions').doc(roomId).update({
                    status: 'failed',
                    updatedAt: FieldValue.serverTimestamp()
                });
            }
        } catch (fsErr) {
            console.error('Failed to update Firestore room on decline:', fsErr);
        }

        res.status(200).json({ success: true, message: 'Session declined successfully' });
    } catch (err) {
        console.error('Decline Session API Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};


// @desc End all active sessions for the logged-in user
// @route POST /api/chat/end-all-sessions
exports.endAllSessions = async (req, res) => {
    try {
        const io = req.app.get('io');
        let query = { userId: req.user.id };

        if (req.user.role === 'astrologer') {
            const astrologer = await Astrologer.findOne({ userId: req.user.id });
            if (astrologer) {
                query = { $or: [{ userId: req.user.id }, { astrologerId: astrologer._id }] };
            }
        }

        const activeSessions = await Session.find({
            ...query,
            status: { $in: ['initiated', 'active'] }
        });

        for (let session of activeSessions) {
            session.status = 'completed';
            session.endTime = new Date();
            await session.save();

            if (io) {
                io.to(session.roomId).emit('session_ended', {
                    reason: 'User logged out',
                    totalDuration: session.totalDuration,
                    totalDeducted: session.totalAmountDeducted
                });
                const sockets = await io.in(session.roomId).fetchSockets();
                sockets.forEach(s => s.leave(session.roomId));
            }

            // Generate AI Insights asynchronously for completed chat sessions
            if (session.sessionType === 'chat') {
                AiInsightService.generateSessionSummary(session._id).catch(err => {
                    console.error('AI Insight Generation Error (endAllSessions):', err);
                });
            }
        }
        res.status(200).json({ success: true, message: 'All active sessions ended' });
    } catch (err) {
        console.error('End All Sessions Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Get past sessions (history)
// @route GET /api/chat/history
exports.getHistory = async (req, res) => {
    try {
        let query = { userId: req.user.id };
        let populatePath = 'astrologerId';
        let populateSelect = 'displayName image charges profileImage name';

        if (req.user.role === 'astrologer') {
            const astrologer = await Astrologer.findOne({ userId: req.user.id });
            if (astrologer) {
                query = { astrologerId: astrologer._id };
                populatePath = 'userId';
                populateSelect = 'name displayName profileImage phone mobileNumber';
            }
        }

        const sessions = await Session.find({
            ...query,
            status: { $in: ['active', 'initiated', 'completed', 'terminated', 'failed', 'missed'] }
        })
        .populate({
            path: populatePath,
            select: populateSelect,
            strictPopulate: false
        })
        .sort({ createdAt: -1 })
        .limit(100); // Limit query for performance, then filter in memory

        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const filteredSessions = sessions.filter((session, index) => {
            return index < 5 || new Date(session.createdAt) >= sevenDaysAgo;
        });

        res.status(200).json({ success: true, sessions: filteredSessions });
    } catch (err) {
        console.error('Get History Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Get 3-month chat sessions for a specific astrologer (Admin)
// @route GET /api/chat/admin/astrologer/:astrologerId/sessions
exports.getAdminAstrologerSessions = async (req, res) => {
    try {
        const { astrologerId } = req.params;
        
        const threeMonthsAgo = new Date();
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

        const sessions = await Session.find({
            astrologerId: astrologerId,
            createdAt: { $gte: threeMonthsAgo }
        })
        .populate({ path: 'userId', select: 'name displayName', strictPopulate: false })
        .sort({ createdAt: -1 });

        res.status(200).json({ success: true, sessions });
    } catch (err) {
        console.error('Get Admin Astrologer Sessions Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Delete old chat data based on a date range (Admin)
// @route DELETE /api/chat/admin/delete-old
exports.deleteOldChatData = async (req, res) => {
    try {
        const { beforeDate } = req.body;
        if (!beforeDate) return res.status(400).json({ success: false, message: 'beforeDate is required' });

        const dateLimit = new Date(beforeDate);

        // Delete all messages created before this date
        // Note: messages might be tied to sessions, so if we delete sessions we should delete messages too.
        // We'll delete both Sessions and Messages before this date.
        
        const sessionsToDelete = await Session.find({ createdAt: { $lt: dateLimit } }, '_id');
        const sessionIds = sessionsToDelete.map(s => s._id);

        const msgRes = await require('../models/Message').deleteMany({ sessionId: { $in: sessionIds } });
        const sesRes = await Session.deleteMany({ createdAt: { $lt: dateLimit } });

        res.status(200).json({ 
            success: true, 
            message: `Deleted ${sesRes.deletedCount} sessions and ${msgRes.deletedCount} messages before ${dateLimit.toDateString()}` 
        });
    } catch (err) {
        console.error('Delete Old Chat Data Error:', err);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Start/Activate a session (REST API fallback for socket)
// @route POST /api/chat/session/:roomId/start
exports.startSessionApi = async (req, res) => {
    try {
        const { roomId } = req.params;
        const io = req.app.get('io');
        const session = await Session.findOne({ roomId });
        if (!session) {
            return res.status(404).json({ success: false, message: 'Session not found' });
        }
        if (session.status === 'active') {
            return res.status(200).json({ success: true, session, message: 'Session already active' });
        }
        if (session.status !== 'initiated') {
            return res.status(400).json({ success: false, message: `Session cannot be started from status: ${session.status}` });
        }

        // Verify that caller is either astrologer or admin or the user assigned as astrologer
        const isAstrologer = req.user.role === 'astrologer' || 
                             req.user.role === 'admin' || 
                             session.astrologerId?.toString() === req.user._id?.toString() ||
                             session.astrologerId?.toString() === req.user.astrologerId?.toString();
        if (!isAstrologer) {
            return res.status(403).json({ success: false, message: 'Only astrologer can start session' });
        }

        const { activateSession } = require('../sockets/chatSocket');
        const updatedSession = await activateSession(session, io);
        return res.status(200).json({ success: true, session: updatedSession });
    } catch (err) {
        console.error('Start Session API Error:', err);
        return res.status(500).json({ success: false, message: 'Server Error' });
    }
};

/**
 * Verify that the authenticated user is a participant (seeker or assigned astrologer) or admin.
 */
async function verifySessionParticipant(session, user) {
    if (!session || !user) return false;
    const adminRoles = ['admin', 'manager', 'super_admin', 'support_admin', 'finance_admin'];
    if (adminRoles.includes(user.role)) return true;
    if (session.userId && session.userId.toString() === user._id.toString()) return true;
    if (user.role === 'astrologer') {
        const astro = await Astrologer.findOne({ userId: user._id }).select('_id');
        if (astro && session.astrologerId && session.astrologerId.toString() === astro._id.toString()) {
            return true;
        }
    }
    return false;
}

// @desc Get palm images attached to a session
// @route GET /api/chat/session/:roomId/palm-images
exports.getSessionPalmImages = async (req, res) => {
    try {
        const { roomId } = req.params;
        const session = await Session.findOne({ roomId }).select('roomId userId astrologerId palmImages');
        if (!session) {
            return res.status(404).json({ success: false, message: 'Session not found' });
        }

        const isAllowed = await verifySessionParticipant(session, req.user);
        if (!isAllowed) {
            return res.status(403).json({ success: false, message: 'Not authorized for this session' });
        }

        return res.status(200).json({
            success: true,
            palmImages: session.palmImages || []
        });
    } catch (err) {
        console.error('Get Session Palm Images Error:', err);
        return res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc Attach a palm image to an active/initiated session and notify participants in real-time
// @route POST /api/chat/session/:roomId/palm-image
exports.uploadSessionPalmImage = async (req, res) => {
    try {
        const { roomId } = req.params;
        const { url, hand } = req.body || {};

        if (!url || typeof url !== 'string' || !url.trim()) {
            return res.status(400).json({ success: false, message: 'Image url is required' });
        }

        const normalizedHand = ['left', 'right', 'other'].includes(hand) ? hand : 'other';

        const session = await Session.findOne({ roomId });
        if (!session) {
            return res.status(404).json({ success: false, message: 'Session not found' });
        }

        const isAllowed = await verifySessionParticipant(session, req.user);
        if (!isAllowed) {
            return res.status(403).json({ success: false, message: 'Not authorized for this session' });
        }

        if (['completed', 'terminated', 'failed', 'missed', 'declined'].includes(session.status)) {
            return res.status(400).json({ success: false, message: 'Cannot upload palm image to an ended session' });
        }

        const entry = {
            url: url.trim(),
            hand: normalizedHand,
            uploadedBy: req.user._id,
            uploadedAt: new Date()
        };

        if (!Array.isArray(session.palmImages)) {
            session.palmImages = [];
        }
        session.palmImages.push(entry);
        await session.save();

        const serializedImages = session.palmImages.map(img => ({
            _id: img._id ? img._id.toString() : undefined,
            url: img.url,
            hand: img.hand,
            uploadedAt: img.uploadedAt ? new Date(img.uploadedAt).getTime() : Date.now()
        }));

        // Best-effort Firestore sync (for chat sessions)
        try {
            require('../config/firebase');
            const { getApps } = require('firebase-admin/app');
            const { getFirestore } = require('firebase-admin/firestore');
            if (getApps().length > 0) {
                await getFirestore().collection('chat_sessions').doc(roomId).set({
                    palmImages: serializedImages,
                    updatedAt: Date.now()
                }, { merge: true });
            }
        } catch (fsErr) {
            console.error('[PalmUpload] Firestore sync error (non-fatal):', fsErr.message);
        }

        // Real-time Socket.IO notification to room + astrologer channel
        try {
            const io = req.app.get('io');
            if (io) {
                const payload = {
                    roomId,
                    palmImages: session.palmImages,
                    latest: session.palmImages[session.palmImages.length - 1],
                    uploadedByRole: req.user.role
                };
                io.to(roomId).emit('palm_images_updated', payload);
                if (session.astrologerId) {
                    io.to(`astro_${session.astrologerId}`).emit('palm_images_updated', payload);
                }
            }
        } catch (sockErr) {
            console.error('[PalmUpload] Socket emit error (non-fatal):', sockErr.message);
        }

        return res.status(200).json({
            success: true,
            palmImages: session.palmImages
        });
    } catch (err) {
        console.error('Upload Session Palm Image Error:', err);
        return res.status(500).json({ success: false, message: 'Server Error' });
    }
};

exports.clearPendingSessionTimer = clearPendingSessionTimer;
exports.resetConsecutiveMissed = resetConsecutiveMissed;
exports.pendingSessionTimers = pendingSessionTimers;

