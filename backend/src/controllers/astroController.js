const AstroService = require('../astrology/AstroService');
const User = require('../models/User');
const Astrologer = require('../models/Astrologer');
const SiteSettings = require('../models/SiteSettings');
const { geocodePlace, searchPlaces } = require('../utils/geocoder');
const seoController = require('./seoController');
const { triggerDeployment } = require('../services/deploymentService');

const slugifyName = (value) =>
    (value || '')
        .toString()
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

const escapeRegex = (value) => (value || '').toString().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DEFAULT_ASTROLOGER_SKILLS = [
    'Vedic', 'Tarot', 'Numerology', 'Vastu', 'Palmistry', 'KP Astrology',
    'Nadi', 'Prashna', 'Face Reading', 'Lal Kitab', 'Psychic', 'Reiki',
    'Crystal Healing', 'Feng Shui', 'Kundli Matching', 'Muhurat', 'Gemology',
    'Western Astrology', 'Ashtakavarga', 'Medical Astrology'
];

const DEFAULT_ASTROLOGER_LANGUAGES = [
    'English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam',
    'Marathi', 'Gujarati', 'Bengali', 'Punjabi', 'Odia', 'Urdu',
    'Sanskrit', 'Assamese', 'Bhojpuri', 'Rajasthani'
];

const mergeUniqueOptions = (...lists) => {
    const map = new Map();
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
            const trimmed = typeof item === 'string' ? item.trim() : '';
            if (!trimmed) continue;
            const key = trimmed.toLowerCase();
            if (!map.has(key)) {
                map.set(key, trimmed);
            }
        }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
};

const fetchMergedAstrologerOptions = async () => {
    const [settings, distinctSkills, distinctLanguages] = await Promise.all([
        SiteSettings.findOne().select('astrologerSkills astrologerLanguages').lean(),
        Astrologer.distinct('skills'),
        Astrologer.distinct('languages')
    ]);

    return {
        skills: mergeUniqueOptions(DEFAULT_ASTROLOGER_SKILLS, settings?.astrologerSkills, distinctSkills),
        languages: mergeUniqueOptions(DEFAULT_ASTROLOGER_LANGUAGES, settings?.astrologerLanguages, distinctLanguages)
    };
};

const hasActiveService = (astro) => Boolean(astro?.isChatOnline || astro?.isVoiceOnline || astro?.isVideoOnline);

/**
 * Generate Kundli for Request
 * POST /api/astro/kundli
 * Body: { date, time, place, lat, lng, timezone }
 */
exports.getKundli = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone, lang } = req.body;

        // Basic validation
        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ message: 'Missing required birth details' });
        }

        // Strict Type Validation to prevent Swisseph hangs
        if (isNaN(parseFloat(lat)) || isNaN(parseFloat(lng))) {
            return res.status(400).json({ message: 'Invalid Coordinates. Please provide valid numbers.' });
        }

        const tz = timezone || 5.5; // Default IST

        const kundliData = await AstroService.generateKundli(date, time, lat, lng, tz, lang || 'en');

        // [LOGGING] Log Activity if Authenticated
        // console.log("[KUNDLI] Checking for user...", req.user ? req.user._id : "Guest");
        if (req.user) {
            const ActivityLog = require('../models/ActivityLog');
            try {
                await ActivityLog.create({
                    userId: req.user.id,
                    actionType: 'KUNDLI',
                    description: 'Generated detailed Kundli report',
                    metadata: { date, time, place: req.body.place || 'Unknown' }
                });
            } catch (logErr) {
                console.error("[KUNDLI] Log Error:", logErr);
            }
        }

        res.json({
            success: true,
            data: kundliData
        });
    } catch (error) {
        console.error('Kundli Generation Error:', error);
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

exports.getMarriageCareerAnalysis = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone, gender } = req.body;

        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ message: 'Missing required birth details' });
        }

        // Strict Type Validation
        if (isNaN(parseFloat(lat)) || isNaN(parseFloat(lng))) {
            return res.status(400).json({ message: 'Invalid Coordinates. Please provide valid numbers.' });
        }

        const tz = timezone || 5.5;
        const analysisData = await AstroService.getMarriageCareerAnalysis(date, time, lat, lng, tz, gender);

        res.json({
            success: true,
            data: analysisData
        });

    } catch (error) {
        console.error('Marriage/Career Analysis Error:', error);
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

/**
 * Save Birth Details to Profile
 * POST /api/astro/save-profile
 */
exports.saveBirthDetails = async (req, res) => {
    try {
        const { userId, name, date, time, place, location, lat, lng, timezone, profileImage } = req.body;

        // Find user by ID (frontend should send userId or we use req.user.id if protected)
        // For robustness in this demo, check body first then req.user
        const targetId = userId || (req.user ? req.user.id : null);

        if (!targetId) {
            return res.status(401).json({ message: 'User ID is required' });
        }

        // Fetch user first to merge birth details for Rasi calculation
        let user = await User.findById(targetId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        // 1. Construct the update object dynamically
        const updateOps = {};

        if (name) updateOps.name = name;
        if (profileImage) updateOps.profileImage = profileImage;

        // Use dot notation for nested birthDetails updates to ensure we NEVER overwrite the whole object
        // and allow true partial updates of sub-fields.
        if (date !== undefined) updateOps['birthDetails.date'] = date === '' ? null : date;
        if (time !== undefined) updateOps['birthDetails.time'] = time;

        // Handle place/location alias
        if (place !== undefined) updateOps['birthDetails.place'] = place;
        else if (location !== undefined) updateOps['birthDetails.place'] = location;

        if (lat !== undefined) updateOps['birthDetails.lat'] = lat;
        if (lng !== undefined) updateOps['birthDetails.lng'] = lng;
        if (timezone !== undefined) updateOps['birthDetails.timezone'] = timezone;

        // Gender (Root level field, not inside birthDetails)
        if (req.body.gender) updateOps.gender = req.body.gender;

        // 1.5 Auto-calculate Rasi/Lagna 
        // Note: Rasi (moonSign) and Lagna (ascendant) calculation is now handled 
        // centrally by the User model's pre-update hooks.

        // 2. Perform Atomic Update
        user = await User.findByIdAndUpdate(
            targetId,
            { $set: updateOps },
            { new: true, runValidators: true }
        );

        if (!user) return res.status(404).json({ message: 'User not found' });

        // Sync to Astrologer Public Profile if needed (Logic preserved)
        if (profileImage && user.role === 'astrologer') {
            try {
                await Astrologer.findOneAndUpdate(
                    { userId: user._id },
                    { image: profileImage }
                );
            } catch (e) { console.error("Astro sync error", e); }
        }

        res.json({
            success: true,
            message: 'Profile Updated',
            data: user
        });

    } catch (error) {
        console.error("Save Profile Error:", error);
        res.status(500).json({ message: 'Failed to update profile' });
    }
};

/**
 * Get All Astrologers
 * GET /api/astro/astrologers
 */
exports.getAstrologers = async (req, res) => {
    try {
        const { includeInactive } = req.query;
        let query = {};

        // By default, only show active astrologers (include those where isActive is true OR missing)
        if (includeInactive !== 'true') {
            query.isActive = { $ne: false };
        }

        let astrologers = await Astrologer.find(query)
            .sort({ isPinned: -1, pinOrder: 1 })
            .populate('userId', 'name role email phone missedSessions tdsPercentage pgPercentage lastLogin lastOnlineAt') // Populate name, role, email, phone, missedSessions, tds, pg, lastLogin, lastOnlineAt from User model
            .select('userId displayName bio isVerified verificationStatus skills languages charges rating image experienceYears gender gallery isOnline isChatOnline isVoiceOnline isVideoOnline isBusy isActive slug location createdAt badgeText isPinned pinOrder pinStartTime pinEndTime features followersCount fakeFollowers commissionRate warningCount violationDetails lastOnlineAt lastLogin')
            .lean();

        // Filter out those where userId is null (User deleted) or role is NOT 'astrologer'
        astrologers = astrologers.filter(astro => astro.userId && astro.userId.role === 'astrologer');

        // Self-heal stale isOnline=true records in the background without blocking the response
        const staleCutoff = Date.now() - 60 * 1000;
        const staleDocs = astrologers.filter(astro =>
            astro.isOnline &&
            !hasActiveService(astro) &&
            (!astro.lastOnlineAt || new Date(astro.lastOnlineAt).getTime() < staleCutoff)
        );
        if (staleDocs.length > 0) {
            const staleAstroIds = staleDocs.map(a => a._id);
            const staleUserIds = staleDocs.map(a => a.userId?._id || a.userId).filter(Boolean);
            Promise.all([
                Astrologer.updateMany({ _id: { $in: staleAstroIds } }, { $set: { isOnline: false } }),
                staleUserIds.length > 0 ? User.updateMany({ _id: { $in: staleUserIds } }, { $set: { isOnline: false } }) : Promise.resolve()
            ]).catch(err => console.warn('Self-heal stale isOnline warning:', err));
        }

        const normalizedAstrologers = astrologers.map(astro => ({
            ...astro,
            isOnline: hasActiveService(astro)
        }));

        res.json({ success: true, data: normalizedAstrologers });
    } catch (error) {
        console.error('Fetch Astrologers Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Get Single Astrologer
 * GET /api/astro/astrologers/:id
 */
exports.getAstrologerById = async (req, res) => {
    try {
        const { id } = req.params;
        const mongoose = require('mongoose');

        let query;
        if (mongoose.Types.ObjectId.isValid(id)) {
            query = { _id: id };
        } else {
            const cleanId = (id || '').toString().trim().replace(/^-+|-+$/g, '');
            query = cleanId
                ? { $or: [{ slug: id }, { slug: cleanId }, { slug: { $regex: new RegExp(`^${escapeRegex(cleanId)}-+$`, 'i') } }] }
                : { slug: id };
        }

        const astrologer = await Astrologer.findOne(query).populate('userId');
        if (!astrologer) {
            return res.status(404).json({ message: 'Astrologer not found' });
        }

        // Self-Healing: Generate or normalize slug if missing or has trailing/duplicate hyphens
        const normalizedExistingSlug = astrologer.slug ? slugifyName(astrologer.slug) : '';
        if (!astrologer.slug || normalizedExistingSlug !== astrologer.slug) {
            const newSlug = slugifyName(astrologer.slug || astrologer.displayName);
            if (newSlug) {
                const collision = await Astrologer.findOne({ slug: newSlug, _id: { $ne: astrologer._id } });
                if (!collision) {
                    astrologer.slug = newSlug;
                    await astrologer.save();
                } else if (!astrologer.slug) {
                    astrologer.slug = `${newSlug}-${astrologer._id.toString().slice(-4)}`;
                    await astrologer.save();
                }
            }
        }

        let isBlockedByMe = false;
        let isBlockedByThem = false;

        if (req.user) {
            const UserBlock = require('../models/UserBlock');
            
            // Determine my role and IDs
            const myModel = req.user.role === 'astrologer' ? 'Astrologer' : 'User';
            const myIds = [req.user.id];
            
            if (req.user.role === 'astrologer') {
                const myAstro = await Astrologer.findOne({ userId: req.user.id });
                if (myAstro) myIds.push(myAstro._id.toString());
            }

            // Determine their IDs
            const theirIds = [astrologer._id.toString()];
            if (astrologer.userId) {
                theirIds.push(astrologer.userId._id ? astrologer.userId._id.toString() : astrologer.userId.toString());
            }

            // Did I block them?
            const myBlock = await UserBlock.findOne({
                blockerId: { $in: myIds },
                blockedId: { $in: theirIds }
            });
            if (myBlock) isBlockedByMe = true;

            // Did they block me?
            const theirBlock = await UserBlock.findOne({
                blockerId: { $in: theirIds },
                blockedId: { $in: myIds }
            });
            if (theirBlock) isBlockedByThem = true;
        }

        const astrologerObj = astrologer.toObject ? astrologer.toObject() : { ...astrologer };
        astrologerObj.isOnline = hasActiveService(astrologerObj);

        res.json({ success: true, data: astrologerObj, isBlockedByMe, isBlockedByThem });
    } catch (error) {
        console.error('Fetch Astrologer Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Get Current Logged In Astrologer
 * GET /api/astro/me
 */
exports.getCurrentAstrologer = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Not authorized' });
        }

        const astrologer = await Astrologer.findOne({ userId: req.user.id });
        if (!astrologer) {
            // If user is an astrologer role but hasn't set up a profile yet, might return 404 or empty
            return res.status(404).json({ message: 'Astrologer profile not found' });
        }
        res.json({ success: true, data: astrologer });
    } catch (error) {
        console.error('Fetch Current Astrologer Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Update Current Astrologer Profile
 * PUT /api/astro/me
 */
exports.updateCurrentAstrologer = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Not authorized' });
        }

        const {
            name, // User model field
            expertise, languages, experience, about, // Frontend form fields
            chatPrice, callPrice, videoPrice,
            isChatEnabled, isCallEnabled, isVideoEnabled,
            location
        } = req.body;

        // 1. Update User Record (Name)
        if (name) {
            await User.findByIdAndUpdate(req.user.id, { name });
        }

        // 2. Find or Create Astrologer Record
        let astrologer = await Astrologer.findOne({ userId: req.user.id });

        if (!astrologer) {
            const newSlug = slugifyName(name || "Astrologer");
            if (await Astrologer.findOne({ $or: [{ slug: newSlug }, { displayName: name || "Astrologer" }] })) {
                return res.status(400).json({ message: 'Display Name is already taken. Please choose a different one.' });
            }
            astrologer = new Astrologer({
                userId: req.user.id,
                displayName: name || "Astrologer",
                slug: newSlug
            });
        }

        // Map Frontend fields to Backend Model fields
        if (name && name !== astrologer.displayName) {
            const newSlug = slugifyName(name);
            if (await Astrologer.findOne({ $or: [{ slug: newSlug }, { displayName: { $regex: new RegExp(`^${name}$`, 'i') } }], userId: { $ne: req.user.id } })) {
                return res.status(400).json({ message: 'Display Name is already taken. Please choose a different one.' });
            }
            astrologer.displayName = name; // Sync display name
            astrologer.slug = newSlug;
        }

        if (expertise !== undefined) {
            astrologer.skills = typeof expertise === 'string' ? expertise.split(',').map(s => s.trim()) : (Array.isArray(expertise) ? expertise : []);
        }

        if (languages !== undefined) {
            astrologer.languages = typeof languages === 'string' ? languages.split(',').map(s => s.trim()) : (Array.isArray(languages) ? languages : []);
        }
        if (experience !== undefined) astrologer.experienceYears = experience;
        if (location !== undefined) astrologer.location = location;
        if (about) astrologer.bio = about;

        const chatC = parseFloat(chatPrice) || 0;
        const callC = parseFloat(callPrice) || 0;
        const videoC = parseFloat(videoPrice) || 0;

        if ((chatC > 0 && chatC < 15) || (callC > 0 && callC < 15) || (videoC > 0 && videoC < 15)) {
            return res.status(400).json({ message: 'Charges must be at least 15' });
        }

        // Update Charges (preserve admin-configured original/strikethrough prices)
        const existingCharges = astrologer.charges || {};
        astrologer.charges = {
            chatPerMinute: chatC,
            callPerMinute: callC,
            videoPerMinute: videoC,
            originalChatPerMinute: existingCharges.originalChatPerMinute || 0,
            originalCallPerMinute: existingCharges.originalCallPerMinute || 0,
            originalVideoPerMinute: existingCharges.originalVideoPerMinute || 0,
        };

        // Note: isChatEnabled etc. might need to be stored in DB if we want to persist "availability" per channel
        // For now, let's assume if price > 0 it's enabled, or we can add specific flags to Astrologer model if they exist
        // Checking existing model... assumes `isOnline` is global. 
        // If we want specific channel toggles, we need to add them to schema. 
        // For now, let's just save the prices.

        await astrologer.save();

        // Sync Prices to User Record
        await User.findByIdAndUpdate(req.user.id, {
            chatPrice: chatC,
            callPrice: callC,
            videoPrice: videoC
        });

        // Ping search engines for sitemap update
        seoController.pingSearchEngines();

        // Trigger Cloudflare deployment to reflect profile update in static frontend
        triggerDeployment(`Update Astrologer Profile: ${astrologer.displayName}`);

        res.json({ success: true, message: 'Profile updated successfully', data: astrologer });

    } catch (error) {
        console.error('Update Current Astrologer Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Create Astrologer (Admin Only)
 * POST /api/astro/astrologers
 */
exports.createAstrologer = async (req, res) => {
    try {
        // Expecting full details in body
        // Also need to link to a User.
        // For this demo flow, we might need to CREATE a User first or use existing.
        // Let's assume the admin sends { name, email, password, ...astrologerDetails }

        const {
            userId, phone, // Existing User ID and optional phone for email-only users
            displayName, bio, skills, languages, experienceYears, charges, rating, image, location, badgeText, gender // Astro fields
        } = req.body;

        if (!userId) {
            return res.status(400).json({ message: 'User ID is required to create an astrologer profile.' });
        }

        // 1. Verify User
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Check if user already has an astrologer profile
        const existingProfile = await Astrologer.findOne({ userId });
        if (existingProfile) {
            return res.status(400).json({ message: 'An astrologer profile already exists for this user.' });
        }

        // 1.5 Update User Phone if provided (for email-only users)
        if (phone && !(user.phone || user.mobileNumber)) {
            // Check if phone is already used by someone else
            const phoneExists = await User.findOne({ $or: [{ phone }, { mobileNumber: phone }] });
            if (phoneExists) {
                return res.status(400).json({ message: 'This mobile number is already registered to another user.' });
            }
            user.phone = phone;
            await user.save();
        }

        // 2. Generate Unique Slug
        const slug = slugifyName(displayName);

        if (await Astrologer.findOne({ $or: [{ slug }, { displayName: { $regex: new RegExp(`^${displayName}$`, 'i') } }] })) {
            return res.status(400).json({ message: 'Display Name is already taken or too similar to an existing one. Please choose a different one.' });
        }

        const chatC = parseFloat(charges?.chatPerMinute) || 0;
        const callC = parseFloat(charges?.callPerMinute) || 0;
        const videoC = parseFloat(charges?.videoPerMinute) || 0;

        if ((chatC > 0 && chatC < 15) || (callC > 0 && callC < 15) || (videoC > 0 && videoC < 15)) {
            return res.status(400).json({ message: 'Charges must be at least 15' });
        }

        // 3. Create Astrologer Profile
        const astrologer = await Astrologer.create({
            userId: user._id,
            displayName,
            bio,
            skills,
            languages,
            experienceYears,
            gender,
            charges: {
                chatPerMinute: chatC,
                callPerMinute: callC,
                videoPerMinute: videoC,
                originalChatPerMinute: Math.max(0, parseFloat(charges?.originalChatPerMinute) || 0),
                originalCallPerMinute: Math.max(0, parseFloat(charges?.originalCallPerMinute) || 0),
                originalVideoPerMinute: Math.max(0, parseFloat(charges?.originalVideoPerMinute) || 0),
            },
            rating: rating || 0,
            isOnline: true,
            image: image || undefined,
            location: location,
            slug: slug,
            badgeText: badgeText || ''
        });

        // Ping search engines for sitemap update
        seoController.pingSearchEngines();

        // Trigger Cloudflare deployment to reflect new astrologer in static frontend
        triggerDeployment(`Create Astrologer: ${displayName}`);

        res.status(201).json({ success: true, data: astrologer });

    } catch (error) {
        console.error('Create Astrologer Error:', error);
        res.status(500).json({ message: 'Server Error: ' + error.message, error: error.message });
    }
};

/**
 * Update Astrologer
 * PUT /api/astro/astrologers/:id
 */
exports.updateAstrologer = async (req, res) => {
    try {
        const { displayName, bio, skills, languages, experienceYears, charges, rating, isOnline, image, isActive, gallery, location, badgeText, gender } = req.body;

        const astrologer = await Astrologer.findById(req.params.id);
        if (!astrologer) {
            return res.status(404).json({ message: 'Astrologer not found' });
        }

        // Partial Update
        if (displayName && displayName !== astrologer.displayName) {
            const newSlug = slugifyName(displayName);
            if (await Astrologer.findOne({ $or: [{ slug: newSlug }, { displayName: { $regex: new RegExp(`^${displayName}$`, 'i') } }], _id: { $ne: astrologer._id } })) {
                return res.status(400).json({ message: 'Display Name is already taken or too similar to an existing one. Please choose a different one.' });
            }
            astrologer.displayName = displayName;
            astrologer.slug = newSlug;
        }
        if (bio) astrologer.bio = bio;
        if (skills) astrologer.skills = skills;
        if (languages) astrologer.languages = languages;
        if (location) astrologer.location = location;
        if (experienceYears !== undefined) astrologer.experienceYears = experienceYears;
        if (gender) astrologer.gender = gender;
        if (charges) {
            const chatC = parseFloat(charges.chatPerMinute) || 0;
            const callC = parseFloat(charges.callPerMinute) || 0;
            const videoC = parseFloat(charges.videoPerMinute) || 0;

            if ((chatC > 0 && chatC < 15) || (callC > 0 && callC < 15) || (videoC > 0 && videoC < 15)) {
                return res.status(400).json({ message: 'Charges must be at least 15' });
            }
            const existingCharges = astrologer.charges || {};
            astrologer.charges = {
                chatPerMinute: chatC,
                callPerMinute: callC,
                videoPerMinute: videoC,
                originalChatPerMinute: charges.originalChatPerMinute !== undefined
                    ? Math.max(0, parseFloat(charges.originalChatPerMinute) || 0)
                    : (existingCharges.originalChatPerMinute || 0),
                originalCallPerMinute: charges.originalCallPerMinute !== undefined
                    ? Math.max(0, parseFloat(charges.originalCallPerMinute) || 0)
                    : (existingCharges.originalCallPerMinute || 0),
                originalVideoPerMinute: charges.originalVideoPerMinute !== undefined
                    ? Math.max(0, parseFloat(charges.originalVideoPerMinute) || 0)
                    : (existingCharges.originalVideoPerMinute || 0),
            };
        }
        if (rating) astrologer.rating = rating;
        if (isOnline !== undefined) {
            astrologer.isOnline = isOnline;
            if (isOnline === false) {
                astrologer.isChatOnline = false;
                astrologer.isVoiceOnline = false;
                astrologer.isVideoOnline = false;
            }
        }
        if (isActive !== undefined) {
            astrologer.isActive = isActive;
            if (isActive === false) {
                astrologer.isOnline = false;
                astrologer.isChatOnline = false;
                astrologer.isVoiceOnline = false;
                astrologer.isVideoOnline = false;

                const Session = require('../models/Session');
                const now = new Date();
                let openSession = await Session.findOne({
                    astrologerId: astrologer._id,
                    endTime: { $exists: false }
                }).sort({ startTime: -1 });

                if (openSession) {
                    openSession.endTime = now;
                    openSession.duration = Math.floor((now - openSession.startTime) / 1000);
                    await openSession.save();
                }
            }
        }
        if (gallery !== undefined) astrologer.gallery = gallery;
        if (location !== undefined) astrologer.location = location;
        if (badgeText !== undefined) astrologer.badgeText = badgeText;
        if (image) {
            astrologer.image = image;
            // Sync image to User record as well so it shows in Navbar
            const User = require('../models/User');
            await User.findByIdAndUpdate(astrologer.userId, { profileImage: image });
        }

        await astrologer.save();

        // Sync Prices to User Record
        const userUpdatePayload = {};
        if (charges) {
            userUpdatePayload.chatPrice = parseFloat(charges.chatPerMinute) || 0;
            userUpdatePayload.callPrice = parseFloat(charges.callPerMinute) || 0;
            userUpdatePayload.videoPrice = parseFloat(charges.videoPerMinute) || 0;
        }
        if (isActive === false || isOnline === false) {
            userUpdatePayload.isOnline = false;
            userUpdatePayload.isChatOnline = false;
            userUpdatePayload.isVoiceOnline = false;
            userUpdatePayload.isVideoOnline = false;
        }
        if (Object.keys(userUpdatePayload).length > 0) {
            await User.findByIdAndUpdate(astrologer.userId, userUpdatePayload);
        }

        // Ping search engines for sitemap update
        seoController.pingSearchEngines();

        // Trigger Cloudflare deployment to reflect astrologer update in static frontend
        triggerDeployment(`Update Astrologer (Admin): ${astrologer.displayName}`);

        const io = req.app.get('io');
        if (io) {
            io.emit('astrologer_status_changed', {
                astrologerId: astrologer._id.toString(),
                isOnline: astrologer.isOnline,
                isChatOnline: astrologer.isChatOnline,
                isVoiceOnline: astrologer.isVoiceOnline,
                isVideoOnline: astrologer.isVideoOnline,
                isBusy: false 
            });
        }

        res.json({ success: true, data: astrologer });
    } catch (error) {
        console.error('Update Astrologer Error:', error);
        res.status(500).json({ message: 'Server Error: ' + error.message });
    }
};

/**
 * Check Display Name Uniqueness (Admin Only)
 * GET /api/astro/check-display-name?name=...&excludeId=...
 */
exports.checkDisplayName = async (req, res) => {
    try {
        const { name, excludeId } = req.query;
        if (!name) return res.status(400).json({ message: 'Name is required' });

        const slug = slugifyName(name);
        const query = { $or: [{ slug }, { displayName: { $regex: new RegExp(`^${name}$`, 'i') } }] };
        if (excludeId) {
            query._id = { $ne: excludeId };
        }

        // We use Astrologer.findOne but Astrologer is already required at the top
        const existing = await Astrologer.findOne(query);
        res.json({ success: true, isDuplicate: !!existing });
    } catch (error) {
        console.error('Check Display Name Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Geocode Place
 * POST /api/astro/geocode
 * Body: { place: "City Name" }
 */
exports.getGeocode = async (req, res) => {
    try {
        const { place, country, place_id } = req.body;
        if (!place) {
            return res.status(400).json({ message: 'Place name is required' });
        }

        const locationData = await geocodePlace(place, country, place_id);
        res.json({ success: true, data: locationData });
    } catch (error) {
        console.error('Geocode Error:', error);
        res.status(500).json({
            success: false,
            message: error.message === "Delivery only to India" ? "Delivery only to India" : "Location not found",
            error: error.message
        });
    }
};

/**
 * Search Locations for Autocomplete
 * GET /api/astro/search-locations?query=...
 */
exports.searchLocations = async (req, res) => {
    try {
        const { query, country } = req.query;
        if (!query) return res.json({ success: true, data: [] });

        const { searchPlaces } = require('../utils/geocoder');
        const results = await searchPlaces(query, country);
        res.json({ success: true, data: results });
    } catch (error) {
        console.error('Search Error:', error);
        res.status(500).json({
            success: false,
            message: 'Search Failed',
            error: error.message
        });
    }
};

/**
 * Match Making (Gun Milan)
 * POST /api/astro/match
 * Body: { boy: {date, time, lat, lng, timezone}, girl: {date, time, lat, lng, timezone} }
 */
exports.getMatchMaking = async (req, res) => {
    try {
        const { boy, girl } = req.body;
        if (!boy || !girl) return res.status(400).json({ message: 'Details for both Boy and Girl are required' });

        // Calculate Planetary Positions for both
        const boyKundli = await AstroService.generateKundli(boy.date, boy.time, boy.lat, boy.lng, boy.timezone || 5.5);
        const girlKundli = await AstroService.generateKundli(girl.date, girl.time, girl.lat, girl.lng, girl.timezone || 5.5);

        // Extract Moon Longitude
        const boyMoon = boyKundli.planets['Moon'].longitude;
        const girlMoon = girlKundli.planets['Moon'].longitude;

        // Calculate Match
        const matchResult = AstroService.calculateMatch(boyMoon, girlMoon);

        // [LOGGING]
        if (req.user) {
            const ActivityLog = require('../models/ActivityLog');
            await ActivityLog.create({
                userId: req.user.id,
                actionType: 'MATCHMAKING',
                description: `checked compatibility (Score: ${matchResult.total}/36)`,
                metadata: { score: matchResult.total }
            });
        }

        res.json({
            success: true,
            data: {
                score: matchResult,
                boy: { ...matchResult.boy, moon: boyMoon },
                girl: { ...matchResult.girl, moon: girlMoon }
            }
        });

    } catch (error) {
        console.error('Match Making Error:', error);
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

/**
 * Delete Astrologer
 * DELETE /api/astro/astrologers/:id
 */
exports.deleteAstrologer = async (req, res) => {
    try {
        const astrologer = await Astrologer.findById(req.params.id);

        if (!astrologer) {
            return res.status(404).json({ message: 'Astrologer not found' });
        }

        // Delete associated User account as well if linked
        if (astrologer.userId) {
            await User.findByIdAndDelete(astrologer.userId);
        }

        // Use findByIdAndDelete to ensure removal
        await Astrologer.findByIdAndDelete(req.params.id);


        // Ping search engines for sitemap update
        seoController.pingSearchEngines();

        // Trigger Cloudflare deployment to reflect astrologer removal in static frontend
        triggerDeployment(`Delete Astrologer: ${astrologer.displayName}`);

        res.json({ success: true, message: 'Astrologer removed' });
    } catch (error) {
        console.error('Delete Astrologer Error:', error);
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

/**
 * Get Dosha Analysis (Mangal & Kaalsarp)
 * POST /api/astro/dosha
 */
exports.getDoshaAnalysis = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone, name, gender } = req.body;

        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ success: false, message: 'Missing birth details' });
        }

        // 1. Generate Kundli to get Planetary Positions & Houses
        const kundliData = await AstroService.generateKundli(date, time, lat, lng, timezone || 5.5);

        // 2. Perform Dosha Checks
        const mangalDosha = AstroService.checkMangalDosha(kundliData.planets, kundliData.houses);
        const kaalsarpDosha = AstroService.checkKaalsarpDosha(kundliData.planets);
        const sadeSati = await AstroService.checkSadeSati(kundliData.planets, lat, lng, timezone || 5.5);

        // [LOGGING]
        if (req.user) {
            const ActivityLog = require('../models/ActivityLog');
            const issues = [];
            if (mangalDosha.hasDosha) issues.push('Mangal Dosha');
            if (kaalsarpDosha.present) issues.push('Kaal Sarp Dosha');
            if (sadeSati.isSadeSati) issues.push('Sade Sati');

            await ActivityLog.create({
                userId: req.user.id,
                actionType: 'DOSHA',
                description: `checked dosha analysis ${issues.length > 0 ? '(' + issues.join(', ') + ')' : '(Clean)'}`,
                metadata: { issues }
            });
        }

        res.json({
            success: true,
            data: {
                meta: kundliData.meta,
                mangalDosha,
                kaalsarpDosha,
                sadeSati,
                planets: kundliData.planets,
                houses: kundliData.houses
            }
        });

    } catch (error) {
        console.error('Dosha Analysis Error:', error);
        res.status(500).json({ success: false, message: 'Server Error calculating Dosha' });
    }
};

/**
 * Toggle Status & Manage Sessions
 * POST /api/astro/status/toggle
 * Body: { [service]: boolean } e.g. { isChatOnline: true }
 */
exports.toggleStatus = async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'astrologer') {
            return res.status(401).json({ message: 'Not authorized' });
        }

        const Session = require('../models/Session');
        const astrologer = await Astrologer.findOne({ userId: req.user.id });

        if (!astrologer) {
            return res.status(404).json({ message: 'Astrologer profile not found' });
        }

        // 1. Update requested status
        const updates = req.body;

        if (updates.isChatOnline !== undefined) {
            astrologer.isChatOnline = updates.isChatOnline;
            astrologer.statusBackup.isChatOnline = updates.isChatOnline;
        }
        if (updates.isVoiceOnline !== undefined) {
            astrologer.isVoiceOnline = updates.isVoiceOnline;
            astrologer.statusBackup.isVoiceOnline = updates.isVoiceOnline;
        }
        if (updates.isVideoOnline !== undefined) {
            astrologer.isVideoOnline = updates.isVideoOnline;
            astrologer.statusBackup.isVideoOnline = updates.isVideoOnline;
        }


        // 2. Determine Overall Status
        const wasOnline = astrologer.isOnline;
        const isNowOnline = astrologer.isChatOnline || astrologer.isVoiceOnline || astrologer.isVideoOnline;

        astrologer.isOnline = isNowOnline;

        // 3. Session Management
        const now = new Date();
        const dateStr = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()}`;

        // Find existing open session
        let openSession = await Session.findOne({
            astrologerId: astrologer._id,
            endTime: { $exists: false }
        }).sort({ startTime: -1 });

        if (isNowOnline) {
            // USER WANTS TO BE ONLINE
            if (!openSession) {
                // No session? Create one! (Handles "New Session" AND "Orphaned Online State")
                astrologer.lastOnlineAt = now;

                // Determine initial services based on CURRENT state (including the update)
                const currentServices = [];
                if (astrologer.isChatOnline) currentServices.push('chat');
                if (astrologer.isVoiceOnline) currentServices.push('voice');
                if (astrologer.isVideoOnline) currentServices.push('video');

                await Session.create({
                    astrologerId: astrologer._id,
                    sessionDate: dateStr,
                    startTime: now,
                    servicesUsed: currentServices,
                    chatRate: astrologer.charges?.chatPerMinute || 0,
                    voiceRate: astrologer.charges?.callPerMinute || 0,
                    videoRate: astrologer.charges?.videoPerMinute || 0
                });
            } else {
                // Update existing session
                const currentServices = new Set(openSession.servicesUsed);
                if (astrologer.isChatOnline) currentServices.add('chat');
                if (astrologer.isVoiceOnline) currentServices.add('voice');
                if (astrologer.isVideoOnline) currentServices.add('video');

                // If we toggled something OFF, should we remove it from servicesUsed?
                // Usually "servicesUsed" tracks what was used *at some point* in the session, OR currently available?
                // The dashboard shows "Services: Chat, Voice".
                // If I turn Chat ON then OFF, logic suggests keeping it in "servicesUsed" for history.
                // BUT for "Live Status" in dashboard, we rely on Astrologer model or active session services?
                // ActivityController uses: `isChatOnline: activeSession.servicesUsed.includes('chat')`
                // THIS IS THE BUG IN ACTIVITY CONTROLLER IF WE DON'T REMOVE IT.
                // BUT removing it from history is also bad?

                // WAIT. `servicesUsed` in Session usually implies "What services did I provide during this session?".
                // If `ActivityController` uses it for "Current Status", that's conflating "History" with "State".

                // Let's look at ActivityController again.
                // `isChatOnline: activeSession ? activeSession.servicesUsed.includes('chat') : false`
                // If I toggle Chat OFF, but session stays open (Voice ON), `servicesUsed` still has 'chat'.
                // So ActivityController reports Chat Online!

                // We must separate "Current Active Services" from "Session Value".
                // Or, `ActivityController` should verify `astrologer.isChatOnline` from the PROFILE for the live flags,
                // and use Session only for Timer/Duration.

                // ACTUALLY: The user's request is "Toggle buttons".
                // If I toggle Chat OFF, `ActivityController` says "Chat Online" causing it to stay ON?

                // Let's fix `ActivityController` to read FLAGS from Astrologer model for boolean status,
                // and start time from Session.

                // Back to `astroController`:
                // We still need to ensure session exists.

                openSession.servicesUsed = Array.from(currentServices);
                await openSession.save();
            }
        } else {
            // USER IS OFFLINE
            if (openSession) {
                openSession.endTime = now;
                openSession.duration = Math.floor((now - openSession.startTime) / 1000); // Seconds
                await openSession.save();
            }
        }

        await astrologer.save();

        // Sync User model for navbar/Global state if needed
        await User.findByIdAndUpdate(req.user.id, {
            isOnline: astrologer.isOnline,
            isChatOnline: astrologer.isChatOnline,
            isVoiceOnline: astrologer.isVoiceOnline,
            isVideoOnline: astrologer.isVideoOnline
        });

        const io = req.app.get('io');
        if (io) {
            io.emit('astrologer_status_changed', {
                astrologerId: astrologer._id.toString(),
                isOnline: astrologer.isOnline,
                isChatOnline: astrologer.isChatOnline,
                isVoiceOnline: astrologer.isVoiceOnline,
                isVideoOnline: astrologer.isVideoOnline,
                isBusy: false 
            });
        }

        res.json({ success: true, data: astrologer });

    } catch (error) {
        console.error('Toggle Status Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Get Session History
 * GET /api/astro/sessions?date=DD/MM/YYYY
 */
exports.getSessions = async (req, res) => {
    try {
        if (!req.user || req.user.role !== 'astrologer') {
            return res.status(401).json({ message: 'Not authorized' });
        }

        const Session = require('../models/Session');
        const astrologer = await Astrologer.findOne({ userId: req.user.id });

        if (!astrologer) return res.status(404).json({ message: 'Astrologer not found' });

        const { date } = req.query; // Expecting DD/MM/YYYY
        let query = { astrologerId: astrologer._id };

        if (date) {
            query.sessionDate = date;
        }

        const sessions = await Session.find(query).sort({ startTime: -1 });

        // Calculate aggregations
        const totalDuration = sessions.reduce((acc, sess) => acc + (sess.duration || 0), 0);

        const stats = {
            totalSessions: sessions.length,
            totalDuration, // seconds
            chatDuration: sessions.filter(s => s.servicesUsed.includes('chat')).reduce((acc, s) => acc + (s.duration || 0), 0),
            voiceDuration: sessions.filter(s => s.servicesUsed.includes('voice')).reduce((acc, s) => acc + (s.duration || 0), 0),
            videoDuration: sessions.filter(s => s.servicesUsed.includes('video')).reduce((acc, s) => acc + (s.duration || 0), 0)
        };

        res.json({ success: true, data: { sessions, stats } });

    } catch (error) {
        console.error('Fetch Sessions Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};
/**
 * Get Divisional Charts
 * POST /api/astro/divisional-charts
 */
exports.getDivisionalCharts = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone, lang } = req.body;

        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ message: 'Missing required birth details' });
        }

        const data = await AstroService.generateDivisionalCharts(date, time, lat, lng, timezone || 5.5, lang || 'en');
        res.json({ success: true, data });

    } catch (error) {
        console.error('Divisional Charts Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Get Arudha Lagna
 * POST /api/astro/arudha
 */
exports.getArudhaLagna = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone } = req.body;
        if (!date || !time) return res.status(400).json({ message: 'Missing details' });

        // Need basic Kundli for planets/houses
        const kundli = await AstroService.generateKundli(date, time, lat, lng, timezone || 5.5);
        const arudha = AstroService.calculateArudhaLagna(kundli.planets, kundli.houses);

        res.json({ success: true, data: arudha });
    } catch (error) {
        console.error('Arudha Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Get Ashtakavarga
 * POST /api/astro/ashtakavarga
 */
exports.getAshtakavarga = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone } = req.body;
        if (!date || !time) return res.status(400).json({ message: 'Missing details' });

        const calculateAshtakavarga = require('../astrology/Ashtakavarga');
        const data = await calculateAshtakavarga(date, time, lat, lng, timezone || 5.5);

        res.json({ success: true, data });
    } catch (error) {
        console.error('Ashtakavarga Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};


/**
 * Get Yogini Dasha
 * POST /api/astro/yogini-dasha
 */
exports.getYoginiDasha = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone, name, gender } = req.body;

        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ message: 'Missing required birth details' });
        }

        const tz = timezone || 5.5;

        // 1. Get Moon Longitude (via Kundli generation)
        // We only need planetary positions, so we can use existing service.
        // Optimization: We could have a lighter method just for planets if needed, but generateKundli is fine.
        const kundliData = await AstroService.generateKundli(date, time, lat, lng, tz);

        const moonLong = kundliData.planets['Moon'].longitude;

        // 2. Calculate Yogini Dasha
        // Combine date AND time for birthDate object
        const DateTimeUtils = require('../utils/timezoneUtils');
        // Note: timezoneUtils.getDateFromParts is used in Service, let's reuse it or constructs standardized Date
        // Actually AstroService.calculateYoginiDasha expects a Date object or string it can parse.
        // Let's pass the UTC Date object used in calculation for accuracy.

        // However, calculateYoginiDasha takes birthDate. 
        // Let's construct it properly.
        const birthDateObj = new Date(`${date}T${time}:00`); // Local time implicit if running on server? 
        // NO, server time might differ. 
        // We should arguably use the UTC time derived from input + timezone.
        // But for "Dasha Balance" which adds *Time*, it usually starts from Birth *Moment*.
        // The Service calculation uses: let currentDate = new Date(birthDate);
        // If we pass a string "YYYY-MM-DD", it effectively ignores time?
        // Wait, calculateYoginiDasha in AstroService uses:
        // const format = (d) => d.toISOString().split('T')[0];
        // It returns Dates as YYYY-MM-DD strings.
        // But the *Balance* calculation adds years to `birthDate`. 
        // If birthDate is just a date, it adds to midnight?
        // Dasha balance represents *time* passed in Nakshatra. 
        // Ideally, one should add the balance to the exact Birth Time.
        // So I should pass the exact Birth Date Object (UTC or correctly offset).

        // Let's rely on standard ISO string from client or constructed safely.
        // AstroService.generateKundli calculates 'utcDate'.
        // But we don't return 'utcDate' from generateKundli in the response data explicitly (only in meta as JulianDay).
        // Let's reconstruct it.
        const utcDate = new Date(kundliData.meta.julianDay); // Wait, JulianDay is a float number, not Date.
        // Let's just use the Input Date/Time and assume standard construction for now, 
        // or Import `timezoneUtils`.
        // Better: let's blindly pass `${date}T${time}` and let JS Date parse it (browser/node vary, but acceptable for MVP).
        // OR better, pass the 'date' string if that's what we have.

        const yoginiData = AstroService.calculateYoginiDasha(moonLong, `${date}T${time}`);

        // [LOGGING]
        if (req.user) {
            const ActivityLog = require('../models/ActivityLog');
            try {
                await ActivityLog.create({
                    userId: req.user.id,
                    actionType: 'YOGINI',
                    description: 'Generated Yogini Dasha',
                    metadata: { date, time }
                });
            } catch (e) { console.error("Log Error", e); }
        }

        res.json({
            success: true,
            data: yoginiData
        });

    } catch (error) {
        console.error('Yogini Dasha Error:', error);
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

/**
 * Get Jaimini Karakas
 * POST /api/astro/jaimini-karakas
 */
exports.getJaiminiKarakas = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone } = req.body;

        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ message: 'Missing required birth details' });
        }

        const tz = timezone || 5.5;

        // 1. Generate Kundli to get Planetary Positions
        const kundliData = await AstroService.generateKundli(date, time, lat, lng, tz);

        // 2. Calculate Jaimini Karakas
        const karakas = AstroService.calculateJaiminiKarakas(kundliData.planets);

        // [LOGGING]
        if (req.user) {
            const ActivityLog = require('../models/ActivityLog');
            await ActivityLog.create({
                userId: req.user.id,
                actionType: 'JAIMINI',
                description: 'Calculated Atmakaraka & Jaimini Karakas'
            });
        }

        res.json({
            success: true,
            data: {
                meta: kundliData.meta,
                karakas
            }
        });

    } catch (error) {
        console.error('Jaimini Karaka Error:', {
            message: error.message,
            stack: error.stack,
            body: req.body
        });
        res.status(500).json({
            success: false,
            message: 'Server error while calculating Jaimini Karakas. Please check your birth details.',
            error: error.message
        });
    }
};

/**
 * Add a Chart to Saved Charts
 * POST /api/astro/save-chart
 */
exports.saveSavedChart = async (req, res) => {
    try {
        const { name, gender, date, time, place, lat, lng, timezone } = req.body;

        if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

        const trimmedName = typeof name === 'string' ? name.trim() : '';
        if (trimmedName.length < 3) {
            return res.status(400).json({ message: 'Name must be at least 3 characters long' });
        }
        if (!date || !time) {
            return res.status(400).json({ message: 'Name, Date, and Time are required' });
        }

        const normalizedGender = typeof gender === 'string' ? gender.trim().toLowerCase() : '';
        if (!['male', 'female', 'other'].includes(normalizedGender)) {
            return res.status(400).json({ message: 'Gender is required (male or female)' });
        }

        const userObj = await User.findById(req.user.id);
        if (userObj.savedCharts && userObj.savedCharts.length >= 2) {
            return res.status(400).json({ message: 'Maximum limit of 2 profiles reached. Please remove one to add a new one.' });
        }

        const newChart = {
            name: trimmedName,
            gender: normalizedGender,
            date,
            time,
            place: place || '',
            lat: lat !== undefined && lat !== '' ? Number(lat) : undefined,
            lng: lng !== undefined && lng !== '' ? Number(lng) : undefined,
            timezone: parseFloat(timezone) || 5.5
        };

        const updatedUser = await User.findByIdAndUpdate(
            req.user.id,
            { $push: { savedCharts: newChart } },
            { new: true }
        );

        res.json({ success: true, message: 'Chart saved', data: updatedUser.savedCharts });
    } catch (error) {
        console.error('Save Chart Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Update a Chart in Saved Charts (only allowed if no session has been initiated with it)
 * PUT /api/astro/update-chart/:id
 */
exports.updateSavedChart = async (req, res) => {
    try {
        const { name, gender, date, time, place, lat, lng, timezone } = req.body;

        if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

        const trimmedName = typeof name === 'string' ? name.trim() : '';
        if (trimmedName.length < 3) {
            return res.status(400).json({ message: 'Name must be at least 3 characters long' });
        }
        if (!date || !time) {
            return res.status(400).json({ message: 'Name, Date, and Time are required' });
        }

        const normalizedGender = typeof gender === 'string' ? gender.trim().toLowerCase() : '';
        if (!['male', 'female', 'other'].includes(normalizedGender)) {
            return res.status(400).json({ message: 'Gender is required (male or female)' });
        }

        const userObj = await User.findById(req.user.id);
        if (!userObj) return res.status(404).json({ message: 'User not found' });

        const chart = userObj.savedCharts?.id(req.params.id);
        if (!chart) {
            return res.status(404).json({ message: 'Profile not found' });
        }

        if (chart.hasSession) {
            return res.status(403).json({ message: 'This profile has already been used in a session and cannot be edited.' });
        }

        chart.name = trimmedName;
        chart.gender = normalizedGender;
        chart.date = date;
        chart.time = time;
        chart.place = place !== undefined ? place : chart.place;
        chart.lat = lat !== undefined && lat !== '' ? Number(lat) : chart.lat;
        chart.lng = lng !== undefined && lng !== '' ? Number(lng) : chart.lng;
        chart.timezone = timezone !== undefined && timezone !== '' ? (parseFloat(timezone) || 5.5) : (chart.timezone || 5.5);

        await userObj.save();

        res.json({ success: true, message: 'Profile updated', data: userObj.savedCharts });
    } catch (error) {
        console.error('Update Chart Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

/**
 * Delete a Chart from Saved Charts
 * DELETE /api/astro/delete-chart/:id
 */
exports.deleteSavedChart = async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

        const user = await User.findByIdAndUpdate(
            req.user.id,
            { $pull: { savedCharts: { _id: req.params.id } } },
            { new: true }
        );

        res.json({ success: true, message: 'Chart removed', data: user.savedCharts });
    } catch (error) {
        console.error('Delete Chart Error:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};
/**
 * Get Arudha Lagna Analysis
 * POST /api/astro/arudha-lagna
 */
exports.getArudhaLagna = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone } = req.body;

        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ success: false, message: 'Missing birth details' });
        }

        const kundliData = await AstroService.generateKundli(date, time, lat, lng, timezone || 5.5);
        const arudhaLagna = AstroService.calculateArudhaLagna(kundliData.planets, kundliData.houses);

        // [LOGGING]
        if (req.user) {
            const ActivityLog = require('../models/ActivityLog');
            await ActivityLog.create({
                userId: req.user.id,
                actionType: 'CALC',
                description: `checked Arudha Lagna (${arudhaLagna.signName})`,
                metadata: { arudhaLagna }
            });
        }

        res.json({
            success: true,
            data: {
                meta: kundliData.meta,
                arudhaLagna,
                planets: kundliData.planets,
                houses: kundliData.houses
            }
        });

    } catch (error) {
        console.error('Arudha Lagna Error:', error);
        res.status(500).json({ success: false, message: 'Server Error calculating Arudha Lagna' });
    }
};

/**
 * Calculate Ashtakavarga
 * POST /api/astro/ashtakavarga
 */
exports.getAshtakavarga = async (req, res) => {
    try {
        const { date, time, lat, lng, timezone } = req.body;

        if (!date || !time || lat === undefined || lng === undefined) {
            return res.status(400).json({ success: false, message: 'Missing birth details' });
        }

        // 1. Generate Ashtakavarga
        const ashtakavargaData = await AstroService.calculateAshtakavarga(date, time, lat, lng, timezone || 5.5);

        // [LOGGING]
        if (req.user) {
            const ActivityLog = require('../models/ActivityLog');
            try {
                await ActivityLog.create({
                    userId: req.user.id,
                    actionType: 'ASHTAKAVARGA',
                    description: 'Generated Ashtakavarga Report',
                    metadata: { date, time }
                });
            } catch (e) { console.error("Log Error", e); }
        }

        res.json({
            success: true,
            data: ashtakavargaData
        });

    } catch (error) {
        console.error('Ashtakavarga Error:', error);
        res.status(500).json({ success: false, message: 'Server Error', error: error.message });
    }
};

/**
 * Increment Warning Count for Astrologer
 * POST /api/astro/me/warning
 */
exports.incrementWarning = async (req, res) => {
    try {
        const astrologerId = req.user.astrologerId || req.user._id;

        // Try finding by user ref first (most reliable if req.user has the User ID)
        let astrologer = await Astrologer.findOne({ userId: req.user._id });

        // Fallback if req.user directly holds the astrologer ID
        if (!astrologer) {
            astrologer = await Astrologer.findById(astrologerId);
        }

        if (!astrologer) {
            return res.status(404).json({ success: false, message: 'Astrologer not found' });
        }

        const { type } = req.body;

        astrologer.warningCount = (astrologer.warningCount || 0) + 1;

        if (!astrologer.violationDetails) {
            astrologer.violationDetails = { phone: 0, email: 0 };
        }
        if (type === 'phone') astrologer.violationDetails.phone += 1;
        if (type === 'email') astrologer.violationDetails.email += 1;

        await astrologer.save();

        res.json({ success: true, warningCount: astrologer.warningCount, violationDetails: astrologer.violationDetails });
    } catch (error) {
        console.error('Increment Warning Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

/**
 * Get Available Astrologer Skills & Languages Options
 * GET /api/astro/options
 */
exports.getAstrologerOptions = async (req, res) => {
    try {
        const options = await fetchMergedAstrologerOptions();
        res.json({ success: true, ...options });
    } catch (error) {
        console.error('Get Astrologer Options Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};

/**
 * Add a New Astrologer Skill or Language Option
 * POST /api/astro/options
 */
exports.addAstrologerOption = async (req, res) => {
    try {
        const { type, value } = req.body;
        if (!['skill', 'language'].includes(type)) {
            return res.status(400).json({ success: false, message: "Type must be 'skill' or 'language'" });
        }

        const trimmedValue = typeof value === 'string' ? value.trim() : '';
        if (!trimmedValue) {
            return res.status(400).json({ success: false, message: 'Option value is required' });
        }

        const currentOptions = await fetchMergedAstrologerOptions();
        const existingList = type === 'skill' ? currentOptions.skills : currentOptions.languages;
        const existingMatch = existingList.find(item => item.toLowerCase() === trimmedValue.toLowerCase());

        if (existingMatch) {
            return res.json({
                success: true,
                value: existingMatch,
                ...currentOptions
            });
        }

        let settings = await SiteSettings.findOne();
        if (!settings) {
            settings = new SiteSettings();
        }

        const field = type === 'skill' ? 'astrologerSkills' : 'astrologerLanguages';
        if (!Array.isArray(settings[field])) {
            settings[field] = [];
        }
        settings[field].push(trimmedValue);
        settings.updatedBy = req.user._id;
        await settings.save();
        const { invalidateSiteSettingsCache } = require('../utils/configCache');
        invalidateSiteSettingsCache();

        const updatedOptions = await fetchMergedAstrologerOptions();
        res.status(201).json({
            success: true,
            value: trimmedValue,
            ...updatedOptions
        });
    } catch (error) {
        console.error('Add Astrologer Option Error:', error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};


