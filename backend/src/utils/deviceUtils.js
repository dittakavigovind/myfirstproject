const geoip = require('geoip-lite');
const axios = require('axios');

exports.getClientPlatform = (req) => {
    if (!req || !req.headers) return 'Website';

    const clientPlatform = String(req.headers['x-client-platform'] || req.headers['x-platform'] || '').toLowerCase();
    if (clientPlatform.includes('app')) return 'APP';
    if (clientPlatform.includes('web')) return 'Website';

    // Explicit app headers
    if (req.headers['x-app-version'] || req.headers['x-device-make'] || req.headers['x-device-model']) {
        return 'APP';
    }

    const userAgent = String(req.headers['user-agent'] || '').toLowerCase();
    // Android WebView signature (; wv) or Version/4.0 in mobile UA, or Capacitor native bridge
    if (
        userAgent.includes('; wv') ||
        userAgent.includes('wv;') ||
        userAgent.includes('capacitor') ||
        (userAgent.includes('android') && userAgent.includes('version/4.0'))
    ) {
        return 'APP';
    }

    return 'Website';
};

exports.normalizeDeviceOs = (rawOs, userAgent = '') => {
    const osLower = String(rawOs || '').trim().toLowerCase();
    if (osLower === 'android') return 'Android';
    if (osLower === 'ios') return 'iOS';
    if (osLower === 'windows') return 'Windows';
    if (osLower === 'mac' || osLower === 'macos') return 'Mac';
    if (osLower === 'linux') return 'Linux';

    if (rawOs && osLower !== 'unknown' && osLower !== 'web') {
        return String(rawOs).trim();
    }

    const uaLower = String(userAgent || '').toLowerCase();
    if (uaLower.includes('android')) return 'Android';
    if (uaLower.includes('iphone') || uaLower.includes('ipad') || uaLower.includes('ipod')) return 'iOS';
    if (uaLower.includes('windows')) return 'Windows';
    if (uaLower.includes('mac os') || uaLower.includes('macintosh')) return 'Mac';
    if (uaLower.includes('linux')) return 'Linux';

    return osLower === 'web' ? 'Web' : 'Unknown';
};

exports.getDeviceInfo = async (req) => {
    const userAgent = req.headers['user-agent'] || '';

    // Explicit headers passed by the mobile app
    const explicitOs = req.headers['x-device-os'];
    const deviceModel = req.headers['x-device-model'] || '';
    const deviceMake = req.headers['x-device-make'] || '';
    const appVersion = req.headers['x-app-version'] || '';
    const platform = exports.getClientPlatform(req);
    const os = exports.normalizeDeviceOs(explicitOs, userAgent);

    let ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.connection?.remoteAddress || req.ip || '';
    if (ip && typeof ip === 'string' && ip.includes(',')) {
        ip = ip.split(',')[0].trim();
    }
    // Handle localhost IPv6 loopback
    if (ip === '::1' || ip.startsWith('::ffff:')) {
        ip = ip.replace('::ffff:', '');
    }

    let location = { ip };
    if (ip && ip !== '127.0.0.1' && ip !== '::1') {
        try {
            const res = await axios.get(`http://ip-api.com/json/${ip}`, { timeout: 2000 });
            if (res.data && res.data.status === 'success') {
                location.country = res.data.countryCode;
                location.region = res.data.regionName;
                location.city = res.data.city;
                location.ll = [res.data.lat, res.data.lon];
            } else {
                throw new Error('API failed, fallback to geoip-lite');
            }
        } catch (err) {
            const geo = geoip.lookup(ip);
            if (geo) {
                location.country = geo.country;
                location.region = geo.region;
                location.city = geo.city;
                location.ll = geo.ll; // [latitude, longitude]
            }
        }
    }

    return {
        platform,
        os,
        deviceModel,
        deviceMake,
        appVersion,
        userAgent,
        location
    };
};
