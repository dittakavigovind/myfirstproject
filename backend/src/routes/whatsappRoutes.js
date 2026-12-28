const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/authMiddleware');
const whatsappController = require('../controllers/whatsappController');

// All WhatsApp inbox, reply, and marketing endpoints are admin-only
router.use(protect, admin);

router.get('/status', whatsappController.getStatus);
router.get('/templates', whatsappController.getMetaTemplates);
router.get('/logs', whatsappController.getMessageLogs);

router.get('/conversations', whatsappController.getConversations);
router.get('/conversations/:phone/messages', whatsappController.getConversationMessages);
router.post('/reply', whatsappController.sendReply);

router.post('/send-template', whatsappController.sendTemplate);
router.post('/marketing/send', whatsappController.sendMarketingTemplate);

module.exports = router;
