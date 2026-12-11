const AppConfig = require('../models/AppConfig');

const APP_CONFIG_TTL_MS = 30 * 1000; // 30s TTL for maintenance/feature config
const SITE_SETTINGS_TTL_MS = 60 * 1000; // 60s TTL for site settings

let cachedAppConfig = null;
let cachedAppConfigAt = 0;
let appConfigPromise = null;

let cachedSiteSettings = null;
let cachedSiteSettingsAt = 0;

/**
 * Returns the cached AppConfig document (lean) or fetches from DB if expired.
 */
async function getCachedAppConfig() {
    const now = Date.now();
    if (cachedAppConfig && now - cachedAppConfigAt < APP_CONFIG_TTL_MS) {
        return cachedAppConfig;
    }

    if (!appConfigPromise) {
        appConfigPromise = AppConfig.findOne()
            .lean()
            .then((doc) => {
                if (doc) {
                    cachedAppConfig = doc;
                    cachedAppConfigAt = Date.now();
                }
                return doc;
            })
            .finally(() => {
                appConfigPromise = null;
            });
    }

    return appConfigPromise;
}

function setCachedAppConfig(doc) {
    if (!doc) return;
    cachedAppConfig = typeof doc.toObject === 'function' ? doc.toObject() : doc;
    cachedAppConfigAt = Date.now();
}

function invalidateAppConfigCache() {
    cachedAppConfig = null;
    cachedAppConfigAt = 0;
}

/**
 * Returns cached formatted SiteSettings response object if still fresh.
 */
function getCachedSiteSettings() {
    if (cachedSiteSettings && Date.now() - cachedSiteSettingsAt < SITE_SETTINGS_TTL_MS) {
        return cachedSiteSettings;
    }
    return null;
}

function setCachedSiteSettings(settingsResponse) {
    if (!settingsResponse) return;
    cachedSiteSettings = settingsResponse;
    cachedSiteSettingsAt = Date.now();
}

function invalidateSiteSettingsCache() {
    cachedSiteSettings = null;
    cachedSiteSettingsAt = 0;
}

module.exports = {
    getCachedAppConfig,
    setCachedAppConfig,
    invalidateAppConfigCache,
    getCachedSiteSettings,
    setCachedSiteSettings,
    invalidateSiteSettingsCache,
};
