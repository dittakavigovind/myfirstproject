const SiteSettings = require('../models/SiteSettings');
const axios = require('axios');
const { triggerDeployment } = require('../services/deploymentService');
const {
    getCachedSiteSettings,
    setCachedSiteSettings,
    invalidateSiteSettingsCache,
} = require('../utils/configCache');

const defaultServices = [
    { id: 'chat', title: 'Chat', desc: 'First Free', icon: 'MessageCircle', color: 'blue', href: '/chat-with-astrologer', order: 1 },
    { id: 'call', title: 'Call', desc: 'Connect Now', icon: 'Phone', color: 'green', href: '/astrologers', order: 2 },
    { id: 'kundli', title: 'Free Kundli', desc: 'Full Report', icon: 'FileText', color: 'purple', href: '/kundli', order: 3 },
    { id: 'matchmaking', title: 'Matchmaking', desc: 'Compatibility', icon: 'Users', color: 'indigo', href: '/matchmaking', order: 4 },
    { id: 'horoscope', title: 'Horoscope', desc: 'Daily Insights', icon: 'PlayCircle', color: 'red', href: '/horoscope', order: 5 },
    { id: 'panchang', title: 'Panchang', desc: 'Muhurat', icon: 'Calendar', color: 'orange', href: '/today-panchang', order: 6 },
    { id: 'blog', title: 'Blog', desc: 'Knowledge', icon: 'BookOpen', color: 'indigo', href: '/blog', order: 7 },
    { id: 'love-calc', title: 'Love Calc', desc: 'Compatibility', icon: 'Heart', color: 'red', href: '/calculators/love-calculator', order: 8 },
    { id: 'moon-sign', title: 'Moon Sign', desc: 'Rashi Calc', icon: 'Moon', color: 'purple', href: '/calculators/moon-sign-calculator', order: 9 },
    { id: 'sun-sign', title: 'Sun Sign', desc: 'Zodiac Calc', icon: 'Sun', color: 'orange', href: '/calculators/sun-sign-calculator', order: 10 },
    { id: 'sade-sati', title: 'Sade Sati', desc: 'Saturn Cycle', icon: 'Activity', color: 'blue', href: '/calculators/sade-sati-calculator', order: 11 },
    { id: 'dasha', title: 'Dasha', desc: 'Planetary Period', icon: 'Clock', color: 'indigo', href: '/calculators/dasha-periods', order: 12 },
    { id: 'yogini-dasha', title: 'Yogini Dasha', desc: 'Mystic Cycle', icon: 'Sparkles', color: 'purple', href: '/calculators/yogini-dasha', order: 13 },
    { id: 'numerology', title: 'Numerology', desc: 'Numbers Guide', icon: 'Hash', color: 'green', href: '/calculators/numerology-calculator', order: 14 },
    { id: 'transit', title: 'Transit', desc: 'Gochar Now', icon: 'Activity', color: 'blue', href: '/calculators/gochar', order: 15 },
    { id: 'friendship', title: 'Friendship', desc: 'Bond Check', icon: 'Users', color: 'blue', href: '/calculators/friendship-calculator', order: 16 },
    { id: 'arudha-lagna', title: 'Arudha Lagna', desc: 'Public Image', icon: 'Shield', color: 'indigo', href: '/arudha-lagna', order: 17 },
    { id: 'kaalsarp', title: 'Kaal Sarp', desc: 'Dosha Check', icon: 'AlertTriangle', color: 'red', href: '/kaalsarp-dosha', order: 18 },
    { id: 'mangal', title: 'Mangal Dosha', desc: 'Vedic Analysis', icon: 'Zap', color: 'orange', href: '/mangal-dosha', order: 19 },
    { id: 'marriage-career', title: 'Marriage & Career', desc: 'Timing Analysis', icon: 'Briefcase', color: 'pink', href: '/calculators/marriage-career', order: 20 }
];

// @desc    Get Site Settings (Logos, etc.)
// @route   GET /api/site-settings
// @access  Public
exports.getSiteSettings = async (req, res) => {
    try {
        const cached = getCachedSiteSettings();
        if (cached) {
            return res.json({ success: true, settings: cached });
        }

        // Find the first document, or create one if it doesn't exist
        let settings = await SiteSettings.findOne();

        if (!settings) {
            settings = await SiteSettings.create({
                logoDesktop: '/logo.svg',
                logoMobile: '/logo.svg',
                exploreServices: defaultServices
            });
        } else {
            // Robust check for missing default services
            let updated = false;

            if (!settings.exploreServices || settings.exploreServices.length === 0) {
                settings.exploreServices = defaultServices;
                updated = true;
            } else {
                // Normalize paths for comparison (remove trailing slashes)
                const normalizePath = (p) => p?.replace(/\/+$/, '') || '';
                const currentPaths = settings.exploreServices.map(s => normalizePath(s.href));
                const currentIds = settings.exploreServices.map(s => s.id).filter(Boolean);

                const missingServices = defaultServices.filter(s => {
                    const isMissingById = s.id && !currentIds.includes(s.id);
                    const isMissingByPath = !currentPaths.includes(normalizePath(s.href));
                    return isMissingById && isMissingByPath;
                });

                if (missingServices.length > 0) {

                    // Add missing services at the end
                    const maxOrder = settings.exploreServices.reduce((max, s) => Math.max(max, s.order || 0), 0);

                    const servicesToAdd = missingServices.map((s, i) => ({
                        ...s,
                        enabled: true, // Ensure they are enabled by default
                        order: maxOrder + i + 1
                    }));

                    settings.exploreServices = [...settings.exploreServices, ...servicesToAdd];
                    updated = true;
                }
            }

            if (updated) {
                // Ensure Mongoose detects the change in the array
                settings.markModified('exploreServices');
                await settings.save();
            }
        }

        // Ensure logoReport exists in the output
        const rawSettings = settings.toObject();
        const settingsResponse = {
            ...rawSettings,
            logoReport: rawSettings.logoReport || settings.logoReport || '/logo.svg',
            panchangSharePromo: rawSettings.panchangSharePromo || ''
        };

        setCachedSiteSettings(settingsResponse);
        res.json({ success: true, settings: settingsResponse });
    } catch (error) {
        console.error("getSiteSettings Error Details:", error);
        res.status(500).json({ success: false, message: 'Server Error', error: error.message });
    }
};

// @desc    Update Site Settings
// @route   PUT /api/site-settings
// @access  Private/Admin
exports.updateSiteSettings = async (req, res) => {
    try {
        const { logoDesktop, logoMobile, logoReport } = req.body;

        let settings = await SiteSettings.findOne();

        if (!settings) {
            settings = new SiteSettings();
        }

        if (logoDesktop) settings.logoDesktop = logoDesktop;
        if (logoMobile) settings.logoMobile = logoMobile;
        if (logoReport) settings.logoReport = logoReport;
        if (req.body.favicon) settings.favicon = req.body.favicon;
        if (req.body.promotionImage !== undefined) settings.promotionImage = req.body.promotionImage;
        if (req.body.promotionUrl !== undefined) settings.promotionUrl = req.body.promotionUrl;
        if (req.body.promotionType !== undefined) settings.promotionType = req.body.promotionType;
        if (req.body.promotionVideoUrl !== undefined) settings.promotionVideoUrl = req.body.promotionVideoUrl;
        if (req.body.googleAdsId !== undefined) settings.googleAdsId = req.body.googleAdsId;
        if (req.body.googleAnalyticsId !== undefined) settings.googleAnalyticsId = req.body.googleAnalyticsId;
        if (req.body.cloudflareToken !== undefined) settings.cloudflareToken = req.body.cloudflareToken;
        if (req.body.customHeadScripts !== undefined) settings.customHeadScripts = req.body.customHeadScripts;
        if (req.body.panchangSharePromo !== undefined) settings.panchangSharePromo = req.body.panchangSharePromo;

        // Feature Flags
        if (req.body.featureFlags) {
            settings.featureFlags = { ...settings.featureFlags, ...req.body.featureFlags };
        }

        // Sound Settings
        if (req.body.chatAlertSoundUrl !== undefined) settings.chatAlertSoundUrl = req.body.chatAlertSoundUrl;
        if (req.body.callAlertSoundUrl !== undefined) settings.callAlertSoundUrl = req.body.callAlertSoundUrl;

        // Update theme colors if provided
        if (req.body.themeColors) {
            settings.themeColors = { ...settings.themeColors, ...req.body.themeColors };
        }

        // --- NEW FIELDS ---
        if (typeof req.body.useCustomColors !== 'undefined') {
            settings.useCustomColors = req.body.useCustomColors;
        }

        // --- NEW APP BRANDING FIELDS ---
        if (req.body.mobileAppIconUrl !== undefined) settings.mobileAppIconUrl = req.body.mobileAppIconUrl;
        if (req.body.mobileAppSplashUrl !== undefined) settings.mobileAppSplashUrl = req.body.mobileAppSplashUrl;
        if (req.body.mobileAppLogoUrl !== undefined) settings.mobileAppLogoUrl = req.body.mobileAppLogoUrl;
        if (req.body.mobilePromoBannerUrl !== undefined) settings.mobilePromoBannerUrl = req.body.mobilePromoBannerUrl;
        if (req.body.mobilePromoLink !== undefined) settings.mobilePromoLink = req.body.mobilePromoLink;
        if (req.body.mobilePromoEnabled !== undefined) settings.mobilePromoEnabled = req.body.mobilePromoEnabled;
        
        if (req.body.astrologerPromoBannerUrl !== undefined) settings.astrologerPromoBannerUrl = req.body.astrologerPromoBannerUrl;
        if (req.body.astrologerPromoLink !== undefined) settings.astrologerPromoLink = req.body.astrologerPromoLink;
        if (req.body.astrologerPromoEnabled !== undefined) settings.astrologerPromoEnabled = req.body.astrologerPromoEnabled;
        
        if (req.body.managerPromoBannerUrl !== undefined) settings.managerPromoBannerUrl = req.body.managerPromoBannerUrl;
        if (req.body.managerPromoLink !== undefined) settings.managerPromoLink = req.body.managerPromoLink;
        if (req.body.managerPromoEnabled !== undefined) settings.managerPromoEnabled = req.body.managerPromoEnabled;

        if (req.body.customColors) {
            settings.customColors = { ...settings.customColors, ...req.body.customColors };
        }

        if (req.body.navBadges) {
            settings.navBadges = req.body.navBadges; // Replace entire array as it's fully managed
        }

        if (req.body.exploreServices) {
            settings.exploreServices = req.body.exploreServices;
        }

        if (req.body.heroSection) {
            console.log("RECEIVED HERO SECTION:", JSON.stringify(req.body.heroSection, null, 2));
            console.log("carouselImages type:", typeof req.body.heroSection.carouselImages);
            console.log("carouselImages isArray:", Array.isArray(req.body.heroSection.carouselImages));

            // Handle if carouselImages is somehow a stringified JSON array
            if (typeof req.body.heroSection.carouselImages === 'string') {
                try {
                    req.body.heroSection.carouselImages = JSON.parse(req.body.heroSection.carouselImages);
                } catch (e) {
                    console.error("Failed to parse carouselImages string:", e);
                }
            }

            // Also check if elements inside the array are strings (stringified objects)
            if (Array.isArray(req.body.heroSection.carouselImages)) {
                req.body.heroSection.carouselImages = req.body.heroSection.carouselImages.map(img => {
                    if (typeof img === 'string') {
                        try {
                            const parsed = JSON.parse(img);
                            return typeof parsed === 'object' ? parsed : img;
                        } catch (e) {
                            // Valid if it's just a regular old string URL (backward compatibility)
                            if (img.startsWith('http') || img.startsWith('/')) {
                                return { image: img, link: '' };
                            }
                        }
                    }
                    return img;
                });
            }

            settings.heroSection = { ...settings.heroSection, ...req.body.heroSection };
        }

        settings.updatedBy = req.user._id;

        await settings.save();
        invalidateSiteSettingsCache();

        // Trigger Cloudflare deployment to reflect new site settings in static frontend
        triggerDeployment();

        res.json({ success: true, settings, message: 'Settings updated successfully' });
    } catch (error) {
        console.error("updateSiteSettings Error:", error);
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};
