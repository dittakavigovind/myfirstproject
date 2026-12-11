const OtpVerification = require('../models/OtpVerification');
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const mongoose = require('mongoose');
const { getDeviceInfo } = require('../utils/deviceUtils');

const ADMIN_ROLES = ['admin', 'manager', 'super_admin', 'support_admin', 'finance_admin'];

// Generate JWT
const generateToken = (id, sessionVersion = 0) => {
    return jwt.sign({ id, sessionVersion }, process.env.JWT_SECRET, {
        expiresIn: '30d',
    });
};

exports.sendWhatsappOtp = async (req, res) => {
    console.log('--- [DEBUG] START sendWhatsappOtp ---', req.body);
    try {
        const { mobile_number } = req.body;

        if (!mobile_number) {
            console.log('--- [DEBUG] ERROR: Mobile number missing');
            return res.status(400).json({ success: false, message: 'Mobile number is required' });
        }

        // Fast-path for test numbers (matches verifyWhatsappOtp, avoids unnecessary DB/MSG91 failures)
        const purePhone = String(mobile_number).replace(/\D/g, '');
        const testNumbers = ['919948505111', '919491537320', '919849097924', '919032594469', '9032594469', '919999999999'];

        if (testNumbers.includes(purePhone)) {
            return res.status(200).json({ success: true, message: 'Test OTP generated (123456)' });
        }

        console.log('--- [DEBUG] CHECKING RATE LIMIT ---');
        // 1. Rate Limiting Check (Simple 20 req/hour per number)
        const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
        const count = await OtpVerification.countDocuments({
            mobileNumber: mobile_number,
            createdAt: { $gte: hourAgo }
        });
        console.log(`--- [DEBUG] RATE LIMIT COUNT: ${count} ---`);

        if (count >= 20) {
            console.log('--- [DEBUG] ERROR: Rate limit exceeded');
            return res.status(429).json({ success: false, message: 'Too many requests. Please try again later.' });
        }

        // 2. Generate OTP
        console.log('--- [DEBUG] GENERATING OTP ---');
        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        // 3. Hash OTP
        console.log('--- [DEBUG] HASHING OTP ---');
        const salt = await bcrypt.genSalt(10);
        const otpHash = await bcrypt.hash(otp, salt);

        // 4. Store in DB
        console.log('--- [DEBUG] STORING OTP IN DB ---');
        try {
            await OtpVerification.create({
                mobileNumber: mobile_number,
                otpHash: otpHash,
                expiresAt: new Date(Date.now() + 5 * 60 * 1000) // 5 minutes
            });
            console.log('--- [DEBUG] OTP STORED SUCCESSFULLY ---');
        } catch (dbErr) {
            console.error('--- [DEBUG] DATABASE ERROR during OTP creation:', dbErr.message);
            throw dbErr;
        }

        if (otp === '123456') {
            return res.status(200).json({ success: true, message: 'Test OTP generated (123456)' });
        }

        // 5. Send via MSG91 WhatsApp API
        const msg91AuthKey = process.env.MSG91_AUTH_KEY;
        const templateId = process.env.MSG91_WHATSAPP_TEMPLATE_ID;
        const senderId = process.env.MSG91_SENDER_ID;

        // Construct Payload for MSG91 WhatsApp (Based on user's known working structure)
        const whatsappPayload = {
            integrated_number: senderId,
            content_type: "template",
            payload: {
                messaging_product: "whatsapp",
                to: mobile_number.replace('+', ''),
                type: "template",
                template: {
                    name: templateId,
                    language: {
                        code: "en",
                        policy: "deterministic"
                    },
                    components: [
                        {
                            type: "body",
                            parameters: [
                                {
                                    type: "text",
                                    text: otp
                                }
                            ]
                        },
                        {
                            type: "button",
                            sub_type: "url",
                            index: "0",
                            parameters: [
                                {
                                    type: "text",
                                    text: otp
                                }
                            ]
                        }
                    ]
                }
            }
        };


        const response = await axios.post(
            'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/',
            whatsappPayload,
            { headers: { authkey: msg91AuthKey, 'Content-Type': 'application/json' } }
        );


        res.status(200).json({ success: true, message: 'OTP sent via WhatsApp' });

    } catch (error) {
        console.error('Send OTP Error Detailed:', {
            error: error.response?.data || error.message,
            status: error.response?.status,
            config: error.config?.data
        });
        res.status(500).json({ success: false, message: 'Failed to send OTP', error: error.response?.data?.message || error.message });
    }
};

exports.verifyWhatsappOtp = async (req, res) => {
    console.log('--- Verify OTP Request ---', req.body);
    try {
        const { mobile_number, otp } = req.body;

        if (!mobile_number || !otp) {
            return res.status(400).json({ success: false, message: 'Mobile number and OTP required' });
        }

        // 1. Find latest valid OTP record
        const purePhone = mobile_number.replace(/\D/g, ''); // Strip all non-digits
        // Added 919999999999 for Google Play Review
        const testNumbers = ['919948505111', '919491537320', '919849097924', '919032594469', '9032594469', '919999999999'];
        const isTestNumber = testNumbers.includes(purePhone) && String(otp) === '123456';
        
        let record = null;
        if (!isTestNumber) {
            record = await OtpVerification.findOne({
                mobileNumber: mobile_number,
                expiresAt: { $gt: new Date() },
                isVerified: false
            }).sort({ createdAt: -1 });

            if (!record) {
                return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
            }

            // 2. Check Attempts
            if (record.attemptCount >= 3) {
                return res.status(400).json({ success: false, message: 'Too many failed attempts. Request a new OTP.' });
            }

            // 3. Verify Hash
            const isMatch = await bcrypt.compare(otp, record.otpHash);

            if (!isMatch) {
                record.attemptCount += 1;
                await record.save();
                return res.status(400).json({ success: false, message: 'Incorrect OTP' });
            }

            // 4. Success - Mark Verified
            record.isVerified = true;
            await record.save();
        }

        // 5. Auth Logic (Find or Create User)
        const phoneVariants = [`+${purePhone}`, purePhone];

        let user = await User.findOne({ phone: { $in: phoneVariants } });
        const deviceInfo = await getDeviceInfo(req);
        const clientPlatform = deviceInfo.platform || 'Website';

        if (!user) {
            user = await User.create({
                phone: `+${purePhone}`, // Store in E.164 format
                name: 'User',
                firstLoginPlatform: clientPlatform,
                firstLoginAt: new Date(),
                deviceInfo
            });
        } else {
            // Ensure phone is normalized to + format if it wasn't
            if (!user.phone.startsWith('+')) {
                user.phone = `+${purePhone}`;
            }
            // Ensure name isn't 'New User' from old controller logic
            if (user.name === 'New User') {
                user.name = 'User';
            }
            if (!user.firstLoginPlatform || user.firstLoginPlatform === 'Unknown') {
                user.firstLoginPlatform = clientPlatform;
                if (!user.firstLoginAt) user.firstLoginAt = new Date();
            }
        }

        if (!ADMIN_ROLES.includes(user.role)) {
            user.sessionVersion = (user.sessionVersion || 0) + 1;
        }
        user.lastLogin = new Date();
        user.deviceInfo = deviceInfo;

        if (user.role === 'astrologer') {
            const Astrologer = require('../models/Astrologer');
            const astro = await Astrologer.findOne({ userId: user._id });
            if (astro && astro.isBusy) {
                return res.status(403).json({ success: false, message: 'You cannot log in from a new device while an active consultation is in progress.' });
            }
            if (astro) {
                astro.lastLogin = user.lastLogin;
                await astro.save();
            }
        }

        await user.save();

        // Check if profile is complete (Mandatory: name, gender, dob)
        // Note: New users are created with name 'User' by default
        const isProfileComplete =
            user.name &&
            user.name !== 'User' &&
            user.gender &&
            user.birthDetails &&
            user.birthDetails.date;

        res.status(200).json({
            success: true,
            message: 'OTP verified successfully',
            _id: user._id,
            name: user.name,
            phone: user.phone,
            email: user.email,
            gender: user.gender,
            role: user.role,
            walletBalance: user.walletBalance,
            profileImage: user.profileImage,
            birthDetails: user.birthDetails,
            lastLogin: user.lastLogin,
            firstLoginPlatform: user.firstLoginPlatform,
            firstLoginAt: user.firstLoginAt,
            token: generateToken(user._id, user.sessionVersion),
            needsProfileSetup: !isProfileComplete
        });

    } catch (error) {
        console.error('Verify OTP Error Detailed:', {
            message: error.message,
            stack: error.stack,
            body: req.body
        });
        res.status(500).json({ success: false, message: 'Verification failed', error: error.message });
    }
};
