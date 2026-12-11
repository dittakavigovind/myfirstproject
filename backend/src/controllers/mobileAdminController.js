const mongoose = require('mongoose');
const User = require('../models/User');
const Astrologer = require('../models/Astrologer');
const AstrologerOnlineSession = require('../models/AstrologerOnlineSession');
const Session = require('../models/Session');
const Message = require('../models/Message');
const Transaction = require('../models/Transaction');
const PricingConfig = require('../models/PricingConfig');
const AstrologerPayout = require('../models/AstrologerPayout');
const Report = require('../models/Report');
const QueueService = require('../services/QueueService');
const CryptoUtil = require('../utils/cryptoUtil');
const { normalizeDeviceOs } = require('../utils/deviceUtils');

const STUCK_SESSION_MINUTES = 45;

const enrichDeviceFields = (u) => {
    if (!u) return u;
    const ua = (u.deviceInfo?.userAgent || '').toLowerCase();
    let platform = u.firstLoginPlatform;
    if (!platform || platform === 'Unknown') {
        const isApp =
            ua.includes('; wv') ||
            ua.includes('wv;') ||
            ua.includes('capacitor') ||
            (ua.includes('android') && ua.includes('version/4.0')) ||
            Boolean(u.deviceInfo?.appVersion);
        platform = isApp ? 'APP' : 'Website';
    }
    const os = normalizeDeviceOs(u.deviceInfo?.os, u.deviceInfo?.userAgent);
    return {
        ...u,
        firstLoginPlatform: platform,
        resolvedOs: os
    };
};

// @desc    Lightweight Mobile Admin Pulse Summary
// @route   GET /api/mobile-admin/summary
// @access  Private/Admin
exports.getMobileSummary = async (req, res) => {
    try {
        const now = new Date();
        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);

        const stuckCutoff = new Date(now.getTime() - STUCK_SESSION_MINUTES * 60 * 1000);
        const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

        const pConfig = await PricingConfig.findOne().lean();
        const globalFee = pConfig?.globalRates?.globalPlatformFee || 40;

        const validAstroUserIds = await User.distinct('_id', {
            role: 'astrologer',
            isDeleted: { $ne: true }
        });

        const [
            astroCountsAgg,
            activeSessionCounts,
            stuckCount,
            todayRevenueAgg,
            walletAgg,
            pendingTxCount,
            failedTxCount,
            firstLoginsTodayCount,
            recentFirstLoginsRaw
        ] = await Promise.all([
            Astrologer.aggregate([
                {
                    $match: {
                        userId: { $in: validAstroUserIds },
                        isActive: { $ne: false }
                    }
                },
                {
                    $group: {
                        _id: null,
                        total: { $sum: 1 },
                        online: { $sum: { $cond: ['$isOnline', 1, 0] } },
                        busy: { $sum: { $cond: [{ $and: ['$isOnline', '$isBusy'] }, 1, 0] } },
                        idle: { $sum: { $cond: [{ $and: ['$isOnline', { $not: '$isBusy' }] }, 1, 0] } },
                        offline: { $sum: { $cond: [{ $not: '$isOnline' }, 1, 0] } },
                        chatOnline: { $sum: { $cond: ['$isChatOnline', 1, 0] } },
                        voiceOnline: { $sum: { $cond: ['$isVoiceOnline', 1, 0] } },
                        videoOnline: { $sum: { $cond: ['$isVideoOnline', 1, 0] } },
                        inactive: { $sum: { $cond: [{ $eq: ['$isActive', false] }, 1, 0] } }
                    }
                }
            ]),
            Session.aggregate([
                { $match: { status: 'active' } },
                { $group: { _id: '$sessionType', count: { $sum: 1 } } }
            ]),
            Session.countDocuments({
                status: 'active',
                $or: [
                    { startTime: { $lte: stuckCutoff } },
                    { startTime: { $exists: false }, createdAt: { $lte: stuckCutoff } }
                ]
            }),
            Session.aggregate([
                { $match: { status: { $in: ['completed', 'active'] }, createdAt: { $gte: startOfToday } } },
                {
                    $group: {
                        _id: null,
                        totalRevenue: { $sum: '$totalAmountDeducted' },
                        platformShare: {
                            $sum: {
                                $ifNull: [
                                    '$platformShare',
                                    { $multiply: ['$totalAmountDeducted', globalFee / 100] }
                                ]
                            }
                        }
                    }
                }
            ]),
            User.aggregate([
                { $match: { role: 'user', isDeleted: { $ne: true } } },
                { $group: { _id: null, totalBalance: { $sum: '$walletBalance' } } }
            ]),
            Transaction.countDocuments({
                status: 'pending',
                referenceModel: { $in: ['Recharge', 'WalletRecharge'] },
                createdAt: { $gte: last24h }
            }),
            Transaction.countDocuments({
                status: 'failed',
                referenceModel: { $in: ['Recharge', 'WalletRecharge'] },
                createdAt: { $gte: last24h }
            }),
            User.countDocuments({
                role: 'user',
                createdAt: { $gte: startOfToday }
            }),
            User.find({ role: 'user' })
                .select('name phone email walletBalance firstLoginPlatform firstLoginAt deviceInfo createdAt isBlocked')
                .sort({ createdAt: -1 })
                .limit(12)
                .lean()
        ]);

        // Socket & Redis waitlist stats (best-effort)
        let totalConnections = 0;
        let userConnections = 0;
        let astrologerConnections = 0;
        const io = req.app.get('io');
        if (io) {
            totalConnections = io.engine?.clientsCount || 0;
            try {
                const sockets = await io.fetchSockets();
                sockets.forEach((socket) => {
                    const u = socket.user || socket.data?.user;
                    if (u?.role === 'astrologer') astrologerConnections++;
                    else if (u?.role === 'user') userConnections++;
                });
            } catch (_) {
                // Ignore socket fetch errors
            }
        }

        let totalWaitlistLength = 0;
        try {
            const redis = require('../config/redis');
            if (redis) {
                const keys = await redis.keys('astro:queue:*');
                for (const key of keys) {
                    totalWaitlistLength += await redis.zcard(key);
                }
            }
        } catch (_) {
            // Ignore Redis errors
        }

        const sessionMap = { chat: 0, audio: 0, video: 0 };
        activeSessionCounts.forEach((s) => {
            if (s._id === 'chat') sessionMap.chat = s.count;
            else if (s._id === 'audio' || s._id === 'voice' || s._id === 'call') sessionMap.audio += s.count;
            else if (s._id === 'video') sessionMap.video = s.count;
        });

        const astroCounts = astroCountsAgg[0] || {
            total: 0, online: 0, busy: 0, idle: 0, offline: 0,
            chatOnline: 0, voiceOnline: 0, videoOnline: 0, inactive: 0
        };

        res.json({
            success: true,
            data: {
                astrologers: astroCounts,
                sessions: {
                    activeChats: sessionMap.chat,
                    activeAudio: sessionMap.audio,
                    activeVideo: sessionMap.video,
                    totalActive: sessionMap.chat + sessionMap.audio + sessionMap.video,
                    stuckCount,
                    waitlistDepth: totalWaitlistLength
                },
                sockets: {
                    totalConnections,
                    userConnections,
                    astrologerConnections
                },
                finance: {
                    todayRevenue: Math.round(todayRevenueAgg[0]?.totalRevenue || 0),
                    todayPlatformShare: Math.round(todayRevenueAgg[0]?.platformShare || 0),
                    totalUserWallets: Math.round(walletAgg[0]?.totalBalance || 0),
                    pendingTx24h: pendingTxCount,
                    failedTx24h: failedTxCount
                },
                firstLogins: {
                    todayCount: firstLoginsTodayCount,
                    recent: recentFirstLoginsRaw.map(enrichDeviceFields)
                }
            }
        });
    } catch (error) {
        console.error('Mobile Admin Summary Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Paginated Astrologers List with Live Status & Today Minutes
// @route   GET /api/mobile-admin/astrologers
// @access  Private/Admin
exports.getMobileAstrologers = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 25));
        const skip = (page - 1) * limit;
        const filter = req.query.filter || 'all';
        const search = String(req.query.search || '').trim();

        const validAstroUserIds = await User.distinct('_id', {
            role: 'astrologer',
            isDeleted: { $ne: true }
        });

        const query = { userId: { $in: validAstroUserIds } };
        if (filter === 'online') {
            query.isActive = { $ne: false };
            query.isOnline = true;
        } else if (filter === 'busy') {
            query.isActive = { $ne: false };
            query.isOnline = true;
            query.isBusy = true;
        } else if (filter === 'offline') {
            query.isActive = { $ne: false };
            query.isOnline = false;
        } else if (filter === 'inactive') {
            query.isActive = false;
        } else {
            query.isActive = { $ne: false };
        }

        if (search) {
            const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(escaped, 'i');
            const matchingUsers = await User.find({
                role: 'astrologer',
                isDeleted: { $ne: true },
                $or: [{ name: regex }, { phone: regex }, { mobileNumber: regex }, { email: regex }]
            }).select('_id').lean();
            const userIds = matchingUsers.map((u) => u._id);

            query.$or = [
                { displayName: regex },
                ...(userIds.length ? [{ userId: { $in: userIds } }] : [])
            ];
        }

        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const [astrologers, total, countsAgg] = await Promise.all([
            Astrologer.find(query)
                .populate('userId', 'name phone mobileNumber email isBlocked fcmTokens lastLogin')
                .select('userId displayName image rating reviewCount charges isOnline isBusy isChatOnline isVoiceOnline isVideoOnline isActive commissionRate warningCount lastOnlineAt lastLogin createdAt')
                .sort({ isOnline: -1, isBusy: -1, createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            Astrologer.countDocuments(query),
            Astrologer.aggregate([
                { $match: { userId: { $in: validAstroUserIds } } },
                {
                    $group: {
                        _id: null,
                        all: { $sum: { $cond: [{ $ne: ['$isActive', false] }, 1, 0] } },
                        online: { $sum: { $cond: [{ $and: [{ $ne: ['$isActive', false] }, '$isOnline'] }, 1, 0] } },
                        busy: { $sum: { $cond: [{ $and: [{ $ne: ['$isActive', false] }, '$isOnline', '$isBusy'] }, 1, 0] } },
                        offline: { $sum: { $cond: [{ $and: [{ $ne: ['$isActive', false] }, { $not: '$isOnline' }] }, 1, 0] } },
                        inactive: { $sum: { $cond: [{ $eq: ['$isActive', false] }, 1, 0] } }
                    }
                }
            ])
        ]);

        // Aggregate today's session minutes for returned astrologers
        const astroIds = astrologers.map((a) => a._id);
        const todayMinutesAgg = astroIds.length
            ? await Session.aggregate([
                {
                    $match: {
                        astrologerId: { $in: astroIds },
                        status: { $in: ['completed', 'active', 'terminated'] },
                        createdAt: { $gte: startOfToday }
                    }
                },
                { $group: { _id: '$astrologerId', totalSec: { $sum: '$totalDuration' } } }
            ])
            : [];

        const minutesMap = new Map(
            todayMinutesAgg.map((m) => [m._id.toString(), Math.round((m.totalSec || 0) / 60)])
        );

        const enriched = astrologers.map((a) => ({
            ...a,
            todayMinutes: minutesMap.get(a._id.toString()) || 0,
            hasPushToken: Array.isArray(a.userId?.fcmTokens) && a.userId.fcmTokens.length > 0
        }));

        res.json({
            success: true,
            data: enriched,
            counts: countsAgg[0] || { all: 0, online: 0, busy: 0, offline: 0, inactive: 0 },
            pagination: { total, page, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        console.error('Mobile Astrologers Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Force an unresponsive Astrologer Offline
// @route   POST /api/mobile-admin/astrologers/:id/force-offline
// @access  Private/Admin
exports.forceAstrologerOffline = async (req, res) => {
    try {
        const { id } = req.params;
        const astrologer = await Astrologer.findById(id);
        if (!astrologer) {
            return res.status(404).json({ success: false, message: 'Astrologer not found' });
        }

        astrologer.isOnline = false;
        astrologer.isBusy = false;
        astrologer.isChatOnline = false;
        astrologer.isVoiceOnline = false;
        astrologer.isVideoOnline = false;
        astrologer.statusBackup = {
            isChatOnline: false,
            isVoiceOnline: false,
            isVideoOnline: false
        };
        await astrologer.save();

        if (astrologer.userId) {
            await User.findByIdAndUpdate(astrologer.userId, {
                isOnline: false,
                isChatOnline: false,
                isVoiceOnline: false,
                isVideoOnline: false
            });
        }

        // Close any open AstrologerOnlineSession
        const now = new Date();
        const openOnlineSession = await AstrologerOnlineSession.findOne({
            astrologerId: astrologer._id,
            status: 'active'
        }).sort({ loginTime: -1 });

        if (openOnlineSession) {
            openOnlineSession.logoutTime = now;
            openOnlineSession.totalOnlineMinutes = Math.max(
                0,
                Math.round((now - openOnlineSession.loginTime) / 60000)
            );
            openOnlineSession.status = 'auto_closed';
            await openOnlineSession.save();
        }

        // Clear Redis queue/status if present
        try {
            await QueueService.setAstrologerStatus(astrologer._id.toString(), 'offline');
        } catch (_) {
            // Ignore Redis cleanup failure
        }

        const io = req.app.get('io');
        if (io) {
            io.emit('astrologer_status_changed', {
                astrologerId: astrologer._id.toString(),
                isOnline: false,
                isChatOnline: false,
                isVoiceOnline: false,
                isVideoOnline: false,
                isBusy: false
            });
        }

        res.json({
            success: true,
            message: `${astrologer.displayName} has been forced offline.`,
            data: astrologer
        });
    } catch (error) {
        console.error('Force Astrologer Offline Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Live Sessions, Stuck Detection & Redis Waitlist
// @route   GET /api/mobile-admin/sessions
// @access  Private/Admin
exports.getMobileSessions = async (req, res) => {
    try {
        const filter = req.query.filter || 'active';
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 25));
        const skip = (page - 1) * limit;

        const stuckCutoff = new Date(Date.now() - STUCK_SESSION_MINUTES * 60 * 1000);

        if (filter === 'waitlist') {
            const waitlistItems = [];
            try {
                const redis = require('../config/redis');
                if (redis) {
                    const keys = await redis.keys('astro:queue:*');
                    const astroIds = [];
                    const userIds = [];
                    const rawEntries = [];

                    for (const key of keys) {
                        const astroId = key.replace('astro:queue:', '');
                        if (mongoose.Types.ObjectId.isValid(astroId)) astroIds.push(astroId);
                        const members = await redis.zrange(key, 0, -1, 'WITHSCORES');
                        for (let i = 0; i < members.length; i += 2) {
                            try {
                                const parsed = JSON.parse(members[i]);
                                const score = Number(members[i + 1] || parsed.timestamp || Date.now());
                                if (mongoose.Types.ObjectId.isValid(parsed.userId)) userIds.push(parsed.userId);
                                rawEntries.push({
                                    astroId,
                                    position: Math.floor(i / 2) + 1,
                                    userId: parsed.userId,
                                    sessionType: parsed.sessionType || 'chat',
                                    timestamp: parsed.timestamp || score,
                                    isBypassed: Boolean(parsed.isBypassed)
                                });
                            } catch (_) {
                                // Skip malformed entry
                            }
                        }
                    }

                    const [astros, users] = await Promise.all([
                        astroIds.length ? Astrologer.find({ _id: { $in: astroIds } }).select('displayName').lean() : [],
                        userIds.length ? User.find({ _id: { $in: userIds } }).select('name phone').lean() : []
                    ]);

                    const astroMap = new Map(astros.map((a) => [a._id.toString(), a.displayName]));
                    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

                    rawEntries.forEach((entry) => {
                        const u = userMap.get(String(entry.userId));
                        waitlistItems.push({
                            ...entry,
                            astrologerName: astroMap.get(entry.astroId) || entry.astroId,
                            userName: u?.name || 'User',
                            userPhone: u?.phone || ''
                        });
                    });
                }
            } catch (err) {
                console.warn('Waitlist read notice:', err.message);
            }

            return res.json({
                success: true,
                waitlist: waitlistItems,
                data: [],
                pagination: { total: waitlistItems.length, page: 1, pages: 1 }
            });
        }

        const query = {};
        if (filter === 'active') query.status = 'active';
        else if (filter === 'stuck') {
            query.status = 'active';
            query.$or = [
                { startTime: { $lte: stuckCutoff } },
                { startTime: { $exists: false }, createdAt: { $lte: stuckCutoff } }
            ];
        } else if (filter === 'completed') {
            query.status = { $in: ['completed', 'terminated'] };
        }

        const [sessions, total, stuckCount] = await Promise.all([
            Session.find(query)
                .populate('userId', 'name phone email walletBalance')
                .populate('astrologerId', 'displayName image')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            Session.countDocuments(query),
            Session.countDocuments({
                status: 'active',
                $or: [
                    { startTime: { $lte: stuckCutoff } },
                    { startTime: { $exists: false }, createdAt: { $lte: stuckCutoff } }
                ]
            })
        ]);

        const now = Date.now();
        const enriched = sessions.map((s) => {
            const refTime = s.startTime ? new Date(s.startTime).getTime() : new Date(s.createdAt).getTime();
            const elapsedMinutes = s.status === 'active'
                ? Math.max(0, Math.round((now - refTime) / 60000))
                : Math.round((s.totalDuration || 0) / 60);
            return {
                ...s,
                elapsedMinutes,
                isStuck: s.status === 'active' && elapsedMinutes >= STUCK_SESSION_MINUTES
            };
        });

        res.json({
            success: true,
            data: enriched,
            stuckCount,
            pagination: { total, page, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        console.error('Mobile Sessions Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    JSON Transcript Preview for Mobile
// @route   GET /api/mobile-admin/sessions/:sessionId/messages
// @access  Private/Admin
exports.getSessionMessagesPreview = async (req, res) => {
    try {
        const { sessionId } = req.params;
        const messages = await Message.find({ sessionId })
            .populate('sender', 'name displayName role')
            .sort({ createdAt: -1 })
            .limit(40)
            .lean();

        const formatted = messages.reverse().map((m) => {
            let text = m.content;
            if (m.isEncrypted && m.iv) {
                text = CryptoUtil.decrypt(m.content, m.iv);
            }
            return {
                _id: m._id,
                senderName: m.sender?.displayName || m.sender?.name || m.senderModel,
                senderModel: m.senderModel,
                content: text,
                createdAt: m.createdAt
            };
        });

        res.json({ success: true, data: formatted });
    } catch (error) {
        console.error('Mobile Session Messages Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Paginated Users + Wallet + First Login Filter
// @route   GET /api/mobile-admin/users
// @access  Private/Admin
exports.getMobileUsers = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 25));
        const skip = (page - 1) * limit;
        const filter = req.query.filter || 'all';
        const search = String(req.query.search || '').trim();

        const query = { role: 'user', isDeleted: { $ne: true } };

        if (filter === 'first_today') {
            const startOfToday = new Date();
            startOfToday.setHours(0, 0, 0, 0);
            query.createdAt = { $gte: startOfToday };
        } else if (filter === 'blocked') {
            query.isBlocked = true;
        } else if (filter === 'pending_tx') {
            const last7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
            const txUserIds = await Transaction.distinct('user', {
                status: { $in: ['pending', 'failed'] },
                referenceModel: { $in: ['Recharge', 'WalletRecharge'] },
                createdAt: { $gte: last7d }
            });
            query._id = { $in: txUserIds };
        }

        if (search) {
            const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(escaped, 'i');
            const orConds = [
                { name: regex },
                { phone: regex },
                { mobileNumber: regex },
                { email: regex }
            ];
            if (mongoose.Types.ObjectId.isValid(search)) {
                orConds.push({ _id: new mongoose.Types.ObjectId(search) });
            }
            // Also check transaction orderId/paymentId matches
            const matchingTxUsers = await Transaction.distinct('user', {
                $or: [{ orderId: regex }, { paymentId: regex }]
            });
            if (matchingTxUsers.length) {
                orConds.push({ _id: { $in: matchingTxUsers } });
            }
            query.$or = orConds;
        }

        const [users, total] = await Promise.all([
            User.find(query)
                .select('name phone mobileNumber email walletBalance firstLoginPlatform firstLoginAt deviceInfo isBlocked lastLogin createdAt')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            User.countDocuments(query)
        ]);

        // Attach latest transaction status badge for each user
        const userIds = users.map((u) => u._id);
        const recentTxs = userIds.length
            ? await Transaction.find({ user: { $in: userIds } })
                .select('user amount totalAmount status type description orderId paymentId paymentMethod failureDetails referenceModel createdAt')
                .sort({ createdAt: -1 })
                .limit(100)
                .lean()
            : [];

        const txByUser = new Map();
        recentTxs.forEach((tx) => {
            const uid = tx.user.toString();
            if (!txByUser.has(uid)) txByUser.set(uid, []);
            if (txByUser.get(uid).length < 5) txByUser.get(uid).push(tx);
        });

        const enriched = users.map((u) => ({
            ...enrichDeviceFields(u),
            recentTransactions: txByUser.get(u._id.toString()) || []
        }));

        res.json({
            success: true,
            data: enriched,
            pagination: { total, page, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        console.error('Mobile Users Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Single User Wallet Transactions & Recent Sessions
// @route   GET /api/mobile-admin/users/:id/details
// @access  Private/Admin
exports.getMobileUserDetails = async (req, res) => {
    try {
        const { id } = req.params;
        const [user, transactions, sessions] = await Promise.all([
            User.findById(id)
                .select('name phone mobileNumber email walletBalance firstLoginPlatform firstLoginAt deviceInfo isBlocked lastLogin createdAt')
                .lean(),
            Transaction.find({ user: id }).sort({ createdAt: -1 }).limit(15).lean(),
            Session.find({ userId: id })
                .populate('astrologerId', 'displayName')
                .sort({ createdAt: -1 })
                .limit(10)
                .lean()
        ]);

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        res.json({
            success: true,
            data: {
                user: enrichDeviceFields(user),
                transactions,
                sessions
            }
        });
    } catch (error) {
        console.error('Mobile User Details Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

// @desc    Payouts & Reports Queue for Mobile Ops Tab
// @route   GET /api/mobile-admin/ops
// @access  Private/Admin
exports.getMobileOps = async (req, res) => {
    try {
        const [payouts, reports] = await Promise.all([
            AstrologerPayout.find({ status: { $in: ['pending', 'on_hold', 'requested', 'processing'] } })
                .populate('astrologerId', 'displayName userId')
                .sort({ createdAt: -1 })
                .limit(30)
                .lean(),
            Report.find()
                .populate('reporterId', 'name displayName phone')
                .populate('reportedId', 'name displayName phone')
                .sort({ createdAt: -1 })
                .limit(30)
                .lean()
        ]);

        res.json({
            success: true,
            data: { payouts, reports }
        });
    } catch (error) {
        console.error('Mobile Ops Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};
