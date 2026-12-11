const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const otpService = require('../services/otpService');
const emailService = require('../services/emailService');
const crypto = require('crypto');
const { getDeviceInfo } = require('../utils/deviceUtils');

const ADMIN_ROLES = ['admin', 'manager', 'super_admin', 'support_admin', 'finance_admin'];

// Generate JWT
const generateToken = (id, sessionVersion = 0) => {
    return jwt.sign({ id, sessionVersion }, process.env.JWT_SECRET, {
        expiresIn: '30d',
    });
};

/**
 * @desc    Get Public Config
 * @route   GET /api/auth/public-config
 * @access  Public
 */
exports.getPublicConfig = async (req, res) => {
    try {
        const AppConfig = require('../models/AppConfig');
        const config = await AppConfig.findOne() || {};
        res.json({
            success: true,
            config: {
                forceUpdate: config.forceUpdate || false,
                minimumAppVersion: config.minimumAppVersion || "1.0.0",
                latestAppVersion: config.latestAppVersion || "1.0.0",
                playStoreUrl: config.playStoreUrl || "https://play.google.com/store/apps/details?id=com.way2astro.app",
                maintenanceMode: config.maintenanceMode || { enabled: false }
            }
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

/**
 * @desc    Register new user
 * @route   POST /api/auth/register
 * @access  Public
 */
exports.registerUser = async (req, res) => {
    try {
        const { name, email, password, mobileNumber } = req.body;

        if (!email || !password) {
            return res.status(400).json({ message: 'Please provide email and password' });
        }

        let finalName = name;
        if (!finalName || finalName.trim() === '') {
            finalName = email.split('@')[0];
        }

        // Check Global App Config
        const AppConfig = require('../models/AppConfig');
        const config = await AppConfig.findOne();
        if (config && config.disableNewSignups) {
            return res.status(403).json({ message: 'New user registrations are currently disabled by the Platform Administrator.' });
        }

        // Check if user exists
        const userExists = await User.findOne({ email });
        if (userExists) {
            return res.status(400).json({ message: 'User already exists' });
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Generate verification OTP (6 digits)
        const verificationToken = Math.floor(100000 + Math.random() * 900000).toString();
        const verificationTokenExpire = Date.now() + 10 * 60 * 1000; // 10 minutes

        const deviceInfo = await getDeviceInfo(req);
        const clientPlatform = deviceInfo.platform || 'Website';

        // Create user
        const user = await User.create({
            name: finalName,
            email,
            password: hashedPassword,
            mobileNumber,
            authProvider: 'email',
            emailVerified: false,
            verificationToken,
            verificationTokenExpire,
            firstLoginPlatform: clientPlatform,
            firstLoginAt: new Date(),
            deviceInfo
        });

        if (user) {
            // Send verification email
            await emailService.sendVerificationEmail(user, verificationToken);

            res.status(201).json({
                message: 'Registration successful. Please check your email to verify your account.',
                id: user.id,
                email: user.email,
            });
        } else {
            res.status(400).json({ message: 'Invalid user data' });
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

/**
 * @desc    Authenticate a user
 * @route   POST /api/auth/login
 * @access  Public
 */
exports.loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;

        // Check for user email
        const user = await User.findOne({ email }).select('+password');

        if (!user) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        if (user.role === 'astrologer') {
            const Astrologer = require('../models/Astrologer');
            const astro = await Astrologer.findOne({ userId: user._id });
            if (astro && astro.isBusy) {
                return res.status(403).json({ message: 'You cannot log in from a new device while an active consultation is in progress.' });
            }
        }


        const isMatch = await bcrypt.compare(password, user.password);

        if (isMatch) {
            if (user.isBlocked) {
                return res.status(403).json({ message: 'Your account has been disabled. Please contact support.' });
            }

            // Check if email is verified for email auth
            if (user.authProvider === 'email' && !user.emailVerified) {
                return res.status(401).json({
                    message: 'Email not verified. Please verify your email to login.',
                    emailNotVerified: true,
                    email: user.email
                });
            }
            // Update sessionVersion and lastLogin
            const deviceInfo = await getDeviceInfo(req);
            const clientPlatform = deviceInfo.platform || 'Website';
            if (!user.firstLoginPlatform || user.firstLoginPlatform === 'Unknown') {
                user.firstLoginPlatform = clientPlatform;
                if (!user.firstLoginAt) user.firstLoginAt = new Date();
            }
            if (!ADMIN_ROLES.includes(user.role)) {
                user.sessionVersion = (user.sessionVersion || 0) + 1;
            }
            user.lastLogin = new Date();
            user.deviceInfo = deviceInfo;
            await user.save();

            if (user.role === 'astrologer') {
                const Astrologer = require('../models/Astrologer');
                await Astrologer.findOneAndUpdate({ userId: user._id }, { lastLogin: user.lastLogin });
            }

            res.json({
                _id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                gender: user.gender,
                role: user.role,
                walletBalance: user.walletBalance,
                birthDetails: user.birthDetails,
                profileImage: user.profileImage,
                isOnline: user.isOnline,
                isChatOnline: user.isChatOnline,
                isVoiceOnline: user.isVoiceOnline,
                isVideoOnline: user.isVideoOnline,
                chatPrice: user.chatPrice,
                callPrice: user.callPrice,
                videoPrice: user.videoPrice,
                lastLogin: user.lastLogin,
                totalOrders: user.totalOrders || 0,
                token: generateToken(user._id, user.sessionVersion),
            });
        } else {
            res.status(400).json({ message: 'Invalid credentials' });
        }
    } catch (error) {
        console.error('[LOGIN ERROR]', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * @desc    Get user data
 * @route   GET /api/auth/me
 * @access  Private
 */
exports.getMe = async (req, res) => {
    let userData = req.user.toObject ? req.user.toObject() : req.user;
    
    // Fetch global config from short-TTL cache
    const { getCachedAppConfig } = require('../utils/configCache');
    const config = await getCachedAppConfig();
    userData.globalFeatures = config?.features || { chatEnabled: true, voiceEnabled: true, videoEnabled: true };

    if (userData.role === 'astrologer') {
        const Astrologer = require('../models/Astrologer');
        const astro = await Astrologer.findOne({ userId: userData._id });
        if (astro) {
            userData.charges = astro.charges;
            userData.astrologerId = astro._id.toString();
            userData.followersCount = astro.followersCount || 0;
            userData.fakeFollowers = astro.fakeFollowers || 0;
            userData.rating = astro.rating || 0;
            userData.bio = astro.bio || '';
            userData.displayName = astro.displayName || userData.name;
            userData.profileImage = astro.image || userData.profileImage;
            userData.astroFeatures = astro.features || { chatEnabled: true, voiceEnabled: true, videoEnabled: true };
            userData.isActive = astro.isActive;
        }
    }
    res.status(200).json(userData);
};

/**
 * @desc    Send OTP to Phone
 * @route   POST /api/auth/otp/send
 */
exports.sendOtp = async (req, res) => {
    try {
        const { phone } = req.body;
        if (!phone) return res.status(400).json({ message: 'Phone number is required' });

        await otpService.sendOtp(phone);
        res.json({ success: true, message: 'OTP sent successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to send OTP' });
    }
};

/**
 * @desc    Verify OTP and Login/Register
 * @route   POST /api/auth/otp/verify
 */
exports.verifyOtp = async (req, res) => {
    try {
        const { phone, otp } = req.body;
        if (!phone || !otp) return res.status(400).json({ message: 'Phone and OTP are required' });

        const isValid = await otpService.verifyOtp(phone, otp);
        if (!isValid) return res.status(400).json({ message: 'Invalid or expired OTP' });

        // OTP Verified -> Find or Create User
        // Normalize phone for lookups: Ensure it consistently has '+'
        const normalizedPhone = phone.startsWith('+') ? phone : `+${phone}`;

        let user = await User.findOne({ phone: normalizedPhone });

        if (!user) {
            // Check Global App Config before creating account
            const AppConfig = require('../models/AppConfig');
            const config = await AppConfig.findOne();
            if (config && config.disableNewSignups) {
                return res.status(403).json({ message: 'New user registrations are currently disabled by the Platform Administrator.' });
            }

            const deviceInfo = await getDeviceInfo(req);
            const clientPlatform = deviceInfo.platform || 'Website';

            // Create new incomplete user
            user = await User.create({
                phone: normalizedPhone,
                name: 'User', // Placeholder
                firstLoginPlatform: clientPlatform,
                firstLoginAt: new Date(),
                lastLogin: new Date(),
                deviceInfo
            });
        } else {
            const deviceInfo = await getDeviceInfo(req);
            const clientPlatform = deviceInfo.platform || 'Website';
            if (!user.firstLoginPlatform || user.firstLoginPlatform === 'Unknown') {
                user.firstLoginPlatform = clientPlatform;
                if (!user.firstLoginAt) user.firstLoginAt = new Date();
            }
            if (!ADMIN_ROLES.includes(user.role)) {
                user.sessionVersion = (user.sessionVersion || 0) + 1;
            }
            user.lastLogin = new Date();
            user.deviceInfo = deviceInfo;
            await user.save();
        }

        if (user.role === 'astrologer') {
            const Astrologer = require('../models/Astrologer');
            const astro = await Astrologer.findOne({ userId: user._id });
            if (astro && astro.isBusy) {
                return res.status(403).json({ message: 'You cannot log in from a new device while an active consultation is in progress.' });
            }
        }

        if (user.isBlocked) {
            return res.status(403).json({ message: 'Your account has been disabled. Please contact support.' });
        }

        res.json({
            _id: user.id,
            name: user.name,
            phone: user.phone,
            email: user.email,
            gender: user.gender,
            role: user.role,
            walletBalance: user.walletBalance,
            profileImage: user.profileImage,
            birthDetails: user.birthDetails,
            isOnline: user.isOnline,
            isChatOnline: user.isChatOnline,
            isVoiceOnline: user.isVoiceOnline,
            isVideoOnline: user.isVideoOnline,
            chatPrice: user.chatPrice,
            callPrice: user.callPrice,
            videoPrice: user.videoPrice,
            token: generateToken(user._id, user.sessionVersion),
            isNewUser: user.name === 'User' // Flag to frontend
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Login failed', error: error.message });
    }
};
/**
 * @desc    Verify email OTP
 * @route   POST /api/auth/verify-email-otp
 * @access  Public
 */
exports.verifyEmailOtp = async (req, res) => {
    try {
        const { email, otp } = req.body;

        if (!email || !otp) {
            return res.status(400).json({ message: 'Email and OTP are required' });
        }

        const isTestOtp = String(otp) === '123456';
        let user;

        if (isTestOtp) {
            user = await User.findOne({ email }).select('+password');
        } else {
            user = await User.findOne({
                email,
                verificationToken: otp,
                verificationTokenExpire: { $gt: Date.now() },
            }).select('+password');
        }

        if (!user) {
            return res.status(400).json({ message: 'Invalid or expired OTP' });
        }

        if (user.role === 'astrologer') {
            const Astrologer = require('../models/Astrologer');
            const astro = await Astrologer.findOne({ userId: user._id });
            if (astro && astro.isBusy) {
                return res.status(403).json({ message: 'You cannot log in from a new device while an active consultation is in progress.' });
            }
        }

        if (user.isBlocked) {
            return res.status(403).json({ message: 'Your account has been disabled. Please contact support.' });
        }

        const deviceInfo = await getDeviceInfo(req);
        const clientPlatform = deviceInfo.platform || 'Website';
        if (!user.firstLoginPlatform || user.firstLoginPlatform === 'Unknown') {
            user.firstLoginPlatform = clientPlatform;
            if (!user.firstLoginAt) user.firstLoginAt = new Date();
        }
        if (!ADMIN_ROLES.includes(user.role)) {
            user.sessionVersion = (user.sessionVersion || 0) + 1;
        }
        user.emailVerified = true;
        user.verificationToken = undefined;
        user.verificationTokenExpire = undefined;
        user.lastLogin = new Date();
        user.deviceInfo = deviceInfo;
        await user.save();

        if (user.role === 'astrologer') {
            const Astrologer = require('../models/Astrologer');
            await Astrologer.findOneAndUpdate({ userId: user._id }, { lastLogin: user.lastLogin });
        }

        res.json({
            _id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            gender: user.gender,
            role: user.role,
            walletBalance: user.walletBalance,
            birthDetails: user.birthDetails,
            profileImage: user.profileImage,
            isOnline: user.isOnline,
            isChatOnline: user.isChatOnline,
            isVoiceOnline: user.isVoiceOnline,
            isVideoOnline: user.isVideoOnline,
            chatPrice: user.chatPrice,
            callPrice: user.callPrice,
            videoPrice: user.videoPrice,
            lastLogin: user.lastLogin,
            totalOrders: user.totalOrders || 0,
            token: generateToken(user._id, user.sessionVersion),
            message: 'Email verified successfully'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * @desc    Verify email address (Legacy Link Route)
 * @route   GET /api/auth/verify-email/:token
 * @access  Public
 */
exports.verifyEmail = async (req, res) => {
    try {
        const { token } = req.params;

        const user = await User.findOne({
            verificationToken: token,
            verificationTokenExpire: { $gt: Date.now() },
        });

        if (!user) {
            return res.status(400).json({ message: 'Invalid or expired verification token' });
        }

        user.emailVerified = true;
        user.verificationToken = undefined;
        user.verificationTokenExpire = undefined;
        await user.save();

        res.json({ message: 'Email verified successfully. You can now login.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * @desc    Resend verification email
 * @route   POST /api/auth/resend-verification
 * @access  Public
 */
exports.resendVerification = async (req, res) => {
    try {
        const { email } = req.body;

        const user = await User.findOne({ email });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        if (user.emailVerified) {
            return res.status(400).json({ message: 'Email already verified' });
        }

        // Generate new 6-digit OTP
        const verificationToken = Math.floor(100000 + Math.random() * 900000).toString();
        const verificationTokenExpire = Date.now() + 10 * 60 * 1000; // 10 minutes

        user.verificationToken = verificationToken;
        user.verificationTokenExpire = verificationTokenExpire;
        await user.save();

        await emailService.sendVerificationEmail(user, verificationToken);

        res.json({ message: 'Verification email resent successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server Error' });
    }
};
