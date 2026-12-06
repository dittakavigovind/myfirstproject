const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/authMiddleware');
const {
    getMobileSummary,
    getMobileAstrologers,
    forceAstrologerOffline,
    getMobileSessions,
    getSessionMessagesPreview,
    getMobileUsers,
    getMobileUserDetails,
    getMobileOps
} = require('../controllers/mobileAdminController');

router.get('/summary', protect, admin, getMobileSummary);
router.get('/astrologers', protect, admin, getMobileAstrologers);
router.post('/astrologers/:id/force-offline', protect, admin, forceAstrologerOffline);
router.get('/sessions', protect, admin, getMobileSessions);
router.get('/sessions/:sessionId/messages', protect, admin, getSessionMessagesPreview);
router.get('/users', protect, admin, getMobileUsers);
router.get('/users/:id/details', protect, admin, getMobileUserDetails);
router.get('/ops', protect, admin, getMobileOps);

module.exports = router;
