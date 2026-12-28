const mongoose = require('mongoose');

const whatsappMessageSchema = new mongoose.Schema({
    waMessageId: {
        type: String,
        sparse: true,
        unique: true,
        index: true
    },
    phone: {
        type: String,
        required: true,
        index: true
    },
    contactName: {
        type: String,
        default: ''
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
        index: true
    },
    direction: {
        type: String,
        enum: ['inbound', 'outbound'],
        required: true,
        index: true
    },
    category: {
        type: String,
        enum: ['authentication', 'utility', 'marketing', 'service'],
        default: 'service',
        index: true
    },
    type: {
        type: String,
        enum: ['text', 'template', 'image', 'audio', 'video', 'document', 'button', 'interactive', 'location', 'reaction', 'sticker', 'unknown'],
        default: 'text'
    },
    provider: {
        type: String,
        enum: ['meta', 'msg91'],
        default: 'meta'
    },
    templateName: {
        type: String,
        default: null
    },
    body: {
        type: String,
        default: ''
    },
    mediaId: {
        type: String,
        default: null
    },
    mediaMimeType: {
        type: String,
        default: null
    },
    replyToWaMessageId: {
        type: String,
        default: null
    },
    status: {
        type: String,
        enum: ['received', 'queued', 'sent', 'delivered', 'read', 'failed'],
        default: 'sent',
        index: true
    },
    errorCode: {
        type: String,
        default: null
    },
    errorMessage: {
        type: String,
        default: null
    },
    isReadByAdmin: {
        type: Boolean,
        default: false,
        index: true
    },
    sentBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    timestamp: {
        type: Date,
        default: Date.now,
        index: true
    }
}, { timestamps: true });

whatsappMessageSchema.index({ phone: 1, timestamp: -1 });
whatsappMessageSchema.index({ direction: 1, isReadByAdmin: 1 });

module.exports = mongoose.model('WhatsappMessage', whatsappMessageSchema);
