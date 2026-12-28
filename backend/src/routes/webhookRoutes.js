const express = require('express');
const router = express.Router();
const webhookController = require('../controllers/webhookController');

// Public route (Agora calls this)
// Ensure you set up Agora Console to hit this URL
router.post('/agora', webhookController.handleAgoraWebhook);

// Razorpay Webhook
router.post('/razorpay', webhookController.handleRazorpayWebhook);

// Meta WhatsApp Cloud API Webhook (verification + inbound messages & delivery statuses)
router.get('/whatsapp', webhookController.verifyWhatsappWebhook);
router.post('/whatsapp', webhookController.handleWhatsappWebhook);

module.exports = router;
