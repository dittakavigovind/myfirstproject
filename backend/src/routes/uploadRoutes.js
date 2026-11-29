
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

// Persistent Uploads Path (Hostinger specific absolute path vs Local relative path)
const isHostinger = __dirname.includes('u189460089');
const uploadDir = isHostinger
    ? '/home/u189460089/domains/api.way2astro.com/uploads'
    : path.join(__dirname, '../../uploads');

if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Storage Configuration
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir)
    },
    filename: function (req, file, cb) {
        // Unique filename: fieldname-timestamp.ext
        cb(null, file.fieldname + '-' + Date.now() + path.extname(file.originalname));
    }
});

// File Filter (Images only)
const fileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
        cb(null, true);
    } else {
        cb(new Error('Not an image! Please upload an image.'), false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: { fileSize: 1024 * 1024 * 50 } // 50MB limit
});

// File Filter (Audio only)
const audioFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('audio/') || file.originalname.match(/\.(mp3|wav|ogg)$/i)) {
        cb(null, true);
    } else {
        cb(new Error('Not an audio file! Please upload an mp3 or wav.'), false);
    }
};

const uploadAudio = multer({
    storage: storage,
    fileFilter: audioFilter,
    limits: { fileSize: 1024 * 1024 * 20 } // 20MB limit for audio
});

/**
 * @route POST /api/upload
 * @desc Upload an image/file
 * @access Public (or protected if needed)
 */
const uploadMiddleware = (req, res, next) => {
    upload.single('file')(req, res, async (err) => {
        if (err) {
            console.error("Upload Middleware Error:", err);
            return res.status(400).json({ message: 'File upload failed', error: err.message });
        }

        // Image optimization
        if (req.file) {
            try {
                const filePath = req.file.path;
                const ext = path.extname(filePath).toLowerCase();

                // Only compress common image formats
                const supportedFormats = ['.jpg', '.jpeg', '.png', '.webp', '.avif'];
                if (supportedFormats.includes(ext)) {
                    let newFilename = req.file.filename.replace(ext, '.webp');
                    const newPath = path.join(uploadDir, newFilename);

                    const isPalmUpload = req.query?.purpose === 'palm';
                    const maxDim = isPalmUpload ? 2000 : 1400;
                    const webpQuality = isPalmUpload ? 88 : 70;

                    // Convert everything to webp by default for better performance
                    await sharp(filePath)
                        .rotate() // Auto-rotate based on EXIF orientation
                        .resize({
                            width: maxDim,
                            height: maxDim,
                            fit: 'inside',
                            withoutEnlargement: true
                        })
                        .webp({ quality: webpQuality, effort: 6 })
                        .toFile(newPath);

                    // If extension changed, delete original and update req.file
                    if (ext !== '.webp') {
                        fs.unlinkSync(filePath);
                        req.file.path = newPath;
                        req.file.filename = newFilename;
                        req.file.mimetype = 'image/webp';
                    } else if (newPath !== filePath) {
                        // If it was already webp but we saved to a new path (unlikely but safe)
                        fs.unlinkSync(filePath);
                        fs.renameSync(newPath, filePath);
                    }

                    // Update file size in req.file for accurate logging
                    const stats = fs.statSync(req.file.path);
                    req.file.size = stats.size;
                }
            } catch (sharpErr) {
                console.error("Sharp optimization error:", sharpErr);
                // Continue despite optimization error
            }
        }

        next();
    });
};

router.post('/', uploadMiddleware, (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
    }

    // Construct accessible URL
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const filePath = `${baseUrl}/api/uploads/${req.file.filename}`;

    res.json({
        success: true,
        filePath: filePath,
        message: 'File uploaded successfully'
    });
});

const uploadAudioMiddleware = (req, res, next) => {
    uploadAudio.single('file')(req, res, (err) => {
        if (err) {
            console.error("Audio Upload Middleware Error:", err);
            return res.status(400).json({ message: 'Audio upload failed', error: err.message });
        }
        next();
    });
};

/**
 * @route POST /api/upload/audio
 * @desc Upload an audio file
 * @access Public (or protected if needed)
 */
router.post('/audio', uploadAudioMiddleware, (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'No audio file uploaded' });
    }

    // Construct accessible URL
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const filePath = `${baseUrl}/api/uploads/${req.file.filename}`;

    res.json({
        success: true,
        filePath: filePath,
        message: 'Audio uploaded successfully'
    });
});

// File Filter (Raw Asset Image only - no webp conversion)
const rawAssetFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
        cb(null, true);
    } else {
        cb(new Error('Not an image file! Please upload a png, jpg, or svg.'), false);
    }
};

const uploadRawAsset = multer({
    storage: storage,
    fileFilter: rawAssetFilter,
    limits: { fileSize: 1024 * 1024 * 50 } // 50MB limit
});

const uploadAssetMiddleware = (req, res, next) => {
    uploadRawAsset.single('file')(req, res, (err) => {
        if (err) {
            console.error("Asset Upload Middleware Error:", err);
            return res.status(400).json({ message: 'Asset upload failed', error: err.message });
        }
        next();
    });
};

/**
 * @route POST /api/upload/asset
 * @desc Upload a raw asset file (no compression/resizing)
 * @access Public (or protected if needed)
 */
router.post('/asset', uploadAssetMiddleware, (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'No asset file uploaded' });
    }

    // Construct accessible URL
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const filePath = `${baseUrl}/api/uploads/${req.file.filename}`;

    res.json({
        success: true,
        filePath: filePath,
        message: 'Asset uploaded successfully'
    });
});

module.exports = router;
