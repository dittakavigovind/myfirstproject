"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import API from '../../../lib/api';
import { useAuth } from '../../../context/AuthContext';
import {
    MessageCircle, Send, RefreshCw, Search, Check, CheckCheck, AlertCircle,
    Copy, Clock, Reply, X, Plus, Trash2, Megaphone, Inbox, User, ShieldCheck,
    ExternalLink, ScrollText, Download, ChevronLeft, ChevronRight, ArrowDownLeft, ArrowUpRight
} from 'lucide-react';

function formatTimeShort(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) {
        return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function formatDateTime(ts) {
    if (!ts) return '';
    return new Date(ts).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function formatRemainingWindow(expiresAt) {
    if (!expiresAt) return 'No inbound message yet';
    const diffMs = new Date(expiresAt).getTime() - Date.now();
    if (diffMs <= 0) return '24h reply window expired';
    const totalMin = Math.floor(diffMs / 60000);
    const hrs = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    return hrs > 0 ? `${hrs}h ${mins}m left to reply` : `${mins}m left to reply`;
}

function StatusIcon({ status, errorMessage }) {
    if (status === 'read') {
        return <CheckCheck size={14} className="text-sky-500 inline-block" title="Read" />;
    }
    if (status === 'delivered') {
        return <CheckCheck size={14} className="text-slate-400 inline-block" title="Delivered" />;
    }
    if (status === 'sent' || status === 'queued') {
        return <Check size={14} className="text-slate-400 inline-block" title="Sent" />;
    }
    if (status === 'failed') {
        return (
            <span className="inline-flex items-center gap-1 text-red-600" title={errorMessage || 'Failed'}>
                <AlertCircle size={13} />
                <span className="text-[10px] font-medium">Failed</span>
            </span>
        );
    }
    return null;
}

const CATEGORY_STYLES = {
    authentication: 'bg-purple-50 text-purple-700 border-purple-200',
    utility: 'bg-blue-50 text-blue-700 border-blue-200',
    marketing: 'bg-amber-50 text-amber-700 border-amber-200',
    service: 'bg-emerald-50 text-emerald-700 border-emerald-200'
};

const QUICK_TEMPLATES = [
    { name: 'booking_confirmation', label: 'booking_confirmation', category: 'utility' },
    { name: 'welcome_message_after_profile_creation', label: 'welcome_message_after_profile_creation', category: 'utility' },
    { name: 'birth_profile_kundli_summary', label: 'birth_profile_kundli_summary', category: 'utility' },
    { name: 'welcome_message_after_first_login', label: 'welcome_message_after_first_login', category: 'utility' },
    { name: 'otp', label: 'otp', category: 'authentication' }
];

export default function AdminWhatsappPage() {
    const { user } = useAuth();
    const [activeTab, setActiveTab] = useState('inbox'); // 'inbox' | 'logs' | 'templates'

    // Provider status
    const [statusInfo, setStatusInfo] = useState(null);
    const [stats, setStats] = useState({ unreadCount: 0, totalInbound: 0, totalOutbound: 0 });
    const [webhookUrl, setWebhookUrl] = useState('https://api.way2astro.com/api/webhooks/whatsapp');
    const [copiedWebhook, setCopiedWebhook] = useState(false);

    // Inbox state
    const [conversations, setConversations] = useState([]);
    const [loadingConversations, setLoadingConversations] = useState(true);
    const [search, setSearch] = useState('');
    const [unreadOnly, setUnreadOnly] = useState(false);

    const [selectedPhone, setSelectedPhone] = useState(null);
    const [threadData, setThreadData] = useState(null);
    const [loadingThread, setLoadingThread] = useState(false);

    // Reply form state
    const [replyText, setReplyText] = useState('');
    const [replyToMessage, setReplyToMessage] = useState(null);
    const [sendingReply, setSendingReply] = useState(false);
    const [replyFeedback, setReplyFeedback] = useState(null); // { type: 'success'|'error', text }
    const messagesContainerRef = useRef(null);

    // Marketing / Template sender state
    const [metaTemplates, setMetaTemplates] = useState([]);
    const [loadingMetaTemplates, setLoadingMetaTemplates] = useState(false);
    const [tplError, setTplError] = useState(null);
    const [templateForm, setTemplateForm] = useState({
        recipients: '',
        category: 'marketing',
        templateName: '',
        languageCode: 'en',
        headerText: '',
        headerImageUrl: '',
        bodyParams: [],
        buttonParam: '',
        buttonSubType: 'url',
        buttonIndex: '0'
    });
    const [sendingTemplate, setSendingTemplate] = useState(false);
    const [templateResult, setTemplateResult] = useState(null);

    // Message Logs state
    const [logs, setLogs] = useState([]);
    const [loadingLogs, setLoadingLogs] = useState(false);
    const [logsPage, setLogsPage] = useState(1);
    const [logsTotalPages, setLogsTotalPages] = useState(1);
    const [logsTotal, setLogsTotal] = useState(0);
    const [logsStatusCounts, setLogsStatusCounts] = useState({});
    const [logFilters, setLogFilters] = useState({
        search: '',
        direction: '',
        category: '',
        status: '',
        provider: '',
        from: '',
        to: ''
    });

    const loadStatus = useCallback(async () => {
        try {
            const res = await API.get('/whatsapp/status');
            if (res.data?.success) {
                setStatusInfo(res.data.status);
                setStats(res.data.stats || { unreadCount: 0, totalInbound: 0, totalOutbound: 0 });
                if (res.data.webhookUrl) setWebhookUrl(res.data.webhookUrl);
            }
        } catch (err) {
            console.error('Failed to load WhatsApp status:', err);
        }
    }, []);

    const loadConversations = useCallback(async (opts = {}) => {
        const silent = Boolean(opts.silent);
        if (!silent) setLoadingConversations(true);
        try {
            const params = new URLSearchParams();
            if (search.trim()) params.set('search', search.trim());
            if (unreadOnly) params.set('unreadOnly', 'true');
            const res = await API.get(`/whatsapp/conversations?${params.toString()}`);
            if (res.data?.success) {
                setConversations(res.data.conversations || []);
            }
        } catch (err) {
            console.error('Failed to load conversations:', err);
        } finally {
            if (!silent) setLoadingConversations(false);
        }
    }, [search, unreadOnly]);

    const loadThread = useCallback(async (phone, opts = {}) => {
        if (!phone) return;
        const silent = Boolean(opts.silent);
        if (!silent) setLoadingThread(true);
        try {
            const res = await API.get(`/whatsapp/conversations/${encodeURIComponent(phone)}/messages`);
            if (res.data?.success) {
                setThreadData(res.data);
                if (!silent) {
                    setReplyFeedback(null);
                    setReplyToMessage(null);
                }
                // Refresh unread badges silently
                loadConversations({ silent: true });
                loadStatus();
            }
        } catch (err) {
            console.error('Failed to load thread:', err);
        } finally {
            if (!silent) setLoadingThread(false);
        }
    }, [loadConversations, loadStatus]);

    const loadLogs = useCallback(async (pageOverride = null) => {
        const targetPage = pageOverride || logsPage;
        setLoadingLogs(true);
        try {
            const params = new URLSearchParams();
            params.set('page', String(targetPage));
            params.set('limit', '50');
            Object.entries(logFilters).forEach(([k, v]) => {
                if (v && String(v).trim()) params.set(k, String(v).trim());
            });
            const res = await API.get(`/whatsapp/logs?${params.toString()}`);
            if (res.data?.success) {
                setLogs(res.data.logs || []);
                setLogsTotal(res.data.total || 0);
                setLogsPage(res.data.page || targetPage);
                setLogsTotalPages(res.data.totalPages || 1);
                setLogsStatusCounts(res.data.statusCounts || {});
            }
        } catch (err) {
            console.error('Failed to load WhatsApp logs:', err);
        } finally {
            setLoadingLogs(false);
        }
    }, [logsPage, logFilters]);

    useEffect(() => {
        if (user && ['admin', 'manager'].includes(user.role) && activeTab === 'logs') {
            loadLogs();
        }
    }, [user, activeTab, loadLogs]);

    const handleExportLogsCsv = () => {
        const headers = ['Timestamp', 'Mobile', 'Contact/User', 'Direction', 'Category', 'Template', 'Message', 'Provider', 'Status', 'Error'];
        const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
        const rows = logs.map((row) => [
            row.timestamp ? new Date(row.timestamp).toLocaleString('en-IN') : '',
            `+${row.phone || ''}`,
            row.contactName || row.user?.name || '',
            row.direction || '',
            row.category || '',
            row.templateName || '',
            row.body || `[${row.type || 'message'}]`,
            row.provider || '',
            row.status || '',
            row.errorMessage ? `${row.errorCode ? `[${row.errorCode}] ` : ''}${row.errorMessage}` : ''
        ].map(escapeCsv).join(','));
        const csv = [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `whatsapp-logs-page-${logsPage}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleOpenThreadFromLog = (phone) => {
        setActiveTab('inbox');
        setSelectedPhone(phone);
        loadThread(phone);
    };

    useEffect(() => {
        if (user && ['admin', 'manager'].includes(user.role)) {
            loadStatus();
            loadConversations();
        }
    }, [user, loadStatus, loadConversations]);

    // Auto-poll inbox every 15s while on the inbox tab
    useEffect(() => {
        if (!user || !['admin', 'manager'].includes(user.role) || activeTab !== 'inbox') return;
        const interval = setInterval(() => {
            loadStatus();
            loadConversations({ silent: true });
            if (selectedPhone) {
                loadThread(selectedPhone, { silent: true });
            }
        }, 15000);
        return () => clearInterval(interval);
    }, [user, activeTab, selectedPhone, loadStatus, loadConversations, loadThread]);

    useEffect(() => {
        const container = messagesContainerRef.current;
        if (container && threadData?.messages?.length) {
            // Scroll only the inner chat thread container so the outer page never jumps to top
            container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
        }
    }, [threadData?.phone, threadData?.messages?.length]);

    const handleSelectConversation = (phone) => {
        setSelectedPhone(phone);
        loadThread(phone);
    };

    const handleCopyWebhook = async () => {
        try {
            await navigator.clipboard.writeText(webhookUrl);
            setCopiedWebhook(true);
            setTimeout(() => setCopiedWebhook(false), 2000);
        } catch {
            // Fallback
        }
    };

    const handleSendReply = async (e) => {
        e?.preventDefault();
        if (!selectedPhone || !replyText.trim()) return;

        setSendingReply(true);
        setReplyFeedback(null);
        try {
            const res = await API.post('/whatsapp/reply', {
                phone: selectedPhone,
                message: replyText.trim(),
                replyToWaMessageId: replyToMessage?.waMessageId || undefined
            });

            if (res.data?.success) {
                setReplyText('');
                setReplyToMessage(null);
                setReplyFeedback({ type: 'success', text: 'Reply sent via WhatsApp.' });
                await loadThread(selectedPhone, { silent: true });
            }
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to send reply.';
            setReplyFeedback({ type: 'error', text: msg });
        } finally {
            setSendingReply(false);
        }
    };

    const handleReplyKeyDown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            handleSendReply(e);
        }
    };

    const handleLoadMetaTemplates = async () => {
        setLoadingMetaTemplates(true);
        setTplError(null);
        try {
            const res = await API.get('/whatsapp/templates');
            if (res.data?.success) {
                setMetaTemplates(res.data.templates || []);
            } else {
                setTplError(res.data?.error || 'Could not load templates from Meta.');
            }
        } catch (err) {
            setTplError(err.response?.data?.error || err.response?.data?.message || 'Could not load templates from Meta.');
        } finally {
            setLoadingMetaTemplates(false);
        }
    };

    const handleSendTemplate = async (e) => {
        e.preventDefault();
        setSendingTemplate(true);
        setTemplateResult(null);
        setTplError(null);

        try {
            const cleanBodyParams = templateForm.bodyParams.map((p) => p.trim()).filter((p) => p !== '');
            const buttonParams = templateForm.buttonParam.trim() ? [templateForm.buttonParam.trim()] : [];
            const endpoint = templateForm.category === 'marketing'
                ? '/whatsapp/marketing/send'
                : '/whatsapp/send-template';

            const payload = templateForm.category === 'marketing'
                ? {
                    recipients: templateForm.recipients,
                    templateName: templateForm.templateName.trim(),
                    languageCode: templateForm.languageCode.trim() || 'en',
                    headerText: templateForm.headerText.trim() || null,
                    headerImageUrl: templateForm.headerImageUrl.trim() || null,
                    bodyParams: cleanBodyParams,
                    buttonParams,
                    buttonSubType: templateForm.buttonSubType,
                    buttonIndex: templateForm.buttonIndex
                }
                : {
                    to: templateForm.recipients.split(/[\s,;]+/)[0] || '',
                    category: templateForm.category,
                    templateName: templateForm.templateName.trim(),
                    languageCode: templateForm.languageCode.trim() || 'en',
                    headerText: templateForm.headerText.trim() || null,
                    headerImageUrl: templateForm.headerImageUrl.trim() || null,
                    bodyParams: cleanBodyParams,
                    buttonParams,
                    buttonSubType: templateForm.buttonSubType,
                    buttonIndex: templateForm.buttonIndex
                };

            const res = await API.post(endpoint, payload);
            setTemplateResult(res.data);
            loadStatus();
            if (selectedPhone && activeTab === 'templates') {
                loadConversations({ silent: true });
            }
        } catch (err) {
            const data = err.response?.data;
            if (data?.results) {
                setTemplateResult(data);
            } else {
                setTplError(data?.message || data?.error || 'Failed to send template.');
            }
        } finally {
            setSendingTemplate(false);
        }
    };

    const jumpToTemplateForPhone = (phone) => {
        setTemplateForm((prev) => ({
            ...prev,
            recipients: phone
        }));
        setActiveTab('templates');
    };

    return (
        <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
            {/* Header & Status Strip */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 md:p-5 flex flex-col gap-4">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                            <MessageCircle size={22} />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold text-slate-900">WhatsApp Direct & Replies</h1>
                            <p className="text-xs text-slate-500">
                                View replies to OTP, booking, and welcome messages, reply back, and send approved marketing templates.
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        {statusInfo && (
                            <>
                                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                                    statusInfo.preferredProvider === 'meta' && statusInfo.metaConfigured
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}>
                                    {statusInfo.preferredProvider === 'meta' && statusInfo.metaConfigured
                                        ? 'Meta Direct Active'
                                        : statusInfo.msg91Configured
                                            ? 'MSG91 Active (Meta Pending)'
                                            : 'Meta Direct Not Configured'}
                                </span>
                                {statusInfo.fallbackToMsg91 && (
                                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1">
                                        <ShieldCheck size={12} /> MSG91 Fallback On
                                    </span>
                                )}
                            </>
                        )}
                        <button
                            onClick={() => {
                                loadStatus();
                                loadConversations();
                                if (selectedPhone) loadThread(selectedPhone);
                                if (activeTab === 'logs') loadLogs();
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                        >
                            <RefreshCw size={13} /> Refresh
                        </button>
                    </div>
                </div>

                {/* Webhook & Tabs Bar */}
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setActiveTab('inbox')}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                                activeTab === 'inbox'
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                        >
                            <Inbox size={15} />
                            Inbox & Replies
                            {stats.unreadCount > 0 && (
                                <span className={`text-[11px] px-1.5 py-0.5 rounded-full font-bold ${
                                    activeTab === 'inbox' ? 'bg-white text-emerald-700' : 'bg-red-500 text-white'
                                }`}>
                                    {stats.unreadCount}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('logs')}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                                activeTab === 'logs'
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                        >
                            <ScrollText size={15} />
                            Message Logs
                        </button>
                        <button
                            onClick={() => setActiveTab('templates')}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                                activeTab === 'templates'
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                        >
                            <Megaphone size={15} />
                            Marketing / Templates
                        </button>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                        <span className="font-semibold text-slate-600">Webhook URL:</span>
                        <code className="text-[11px] text-slate-800 truncate max-w-[260px] sm:max-w-none">{webhookUrl}</code>
                        <button
                            onClick={handleCopyWebhook}
                            className="text-emerald-700 hover:text-emerald-800 font-semibold inline-flex items-center gap-1 ml-1 shrink-0"
                            title="Copy Meta Webhook URL"
                        >
                            <Copy size={12} /> {copiedWebhook ? 'Copied' : 'Copy'}
                        </button>
                    </div>
                </div>
            </div>

            {/* TAB 1: INBOX & REPLIES */}
            {activeTab === 'inbox' && (
                <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
                    {/* Left Column: Conversations */}
                    <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
                        <div className="p-3 border-b border-slate-100 space-y-2">
                            <div className="relative">
                                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search phone, name, message..."
                                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                                />
                            </div>
                            <div className="flex items-center justify-between text-xs text-slate-500 px-0.5">
                                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={unreadOnly}
                                        onChange={(e) => setUnreadOnly(e.target.checked)}
                                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    Unread replies only
                                </label>
                                <span>{conversations.length} chats</span>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto max-h-[540px] divide-y divide-slate-100">
                            {loadingConversations ? (
                                <div className="p-8 text-center text-sm text-slate-400">Loading conversations...</div>
                            ) : conversations.length === 0 ? (
                                <div className="p-8 text-center space-y-2">
                                    <MessageCircle size={32} className="mx-auto text-slate-300" />
                                    <p className="text-sm font-medium text-slate-600">No WhatsApp messages yet</p>
                                    <p className="text-xs text-slate-400">
                                        Once Meta Direct webhook is connected and users receive or reply to messages, threads will appear here.
                                    </p>
                                </div>
                            ) : (
                                conversations.map((conv) => {
                                    const isSelected = selectedPhone === conv.phone;
                                    const displayName = conv.contactName || `+${conv.phone}`;
                                    return (
                                        <button
                                            key={conv.phone}
                                            type="button"
                                            onClick={() => handleSelectConversation(conv.phone)}
                                            className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors flex flex-col gap-1 ${
                                                isSelected ? 'bg-emerald-50/70 border-l-4 border-l-emerald-600' : ''
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span
                                                        className={`w-2 h-2 rounded-full shrink-0 ${conv.windowOpen ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                                        title={conv.windowOpen ? '24h reply window open' : '24h reply window closed'}
                                                    />
                                                    <span className="text-sm font-semibold text-slate-900 truncate">{displayName}</span>
                                                </div>
                                                <span className="text-[11px] text-slate-400 shrink-0">{formatTimeShort(conv.lastTimestamp)}</span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-xs text-slate-500 truncate">
                                                    {conv.lastDirection === 'outbound' ? 'You: ' : ''}
                                                    {conv.lastMessage || conv.lastTemplateName || `[${conv.lastType}]`}
                                                </p>
                                                {conv.unreadCount > 0 && (
                                                    <span className="bg-emerald-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
                                                        {conv.unreadCount}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                                                <span>+{conv.phone}</span>
                                                {conv.user?.email && <span className="truncate max-w-[140px]">{conv.user.email}</span>}
                                            </div>
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    {/* Right Column: Thread & Reply Form */}
                    <div className="lg:col-span-8 flex flex-col bg-slate-50/60">
                        {!selectedPhone ? (
                            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2 text-slate-400">
                                <MessageCircle size={40} className="text-slate-300" />
                                <p className="text-sm font-semibold text-slate-600">Select a conversation to view and reply</p>
                                <p className="text-xs max-w-sm">
                                    Green dot means the user messaged within the last 24 hours, so you can send a free-form WhatsApp reply directly.
                                </p>
                            </div>
                        ) : (
                            <>
                                {/* Thread Header */}
                                <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm shrink-0">
                                            {(threadData?.contactName || selectedPhone)?.[0]?.toUpperCase() || <User size={16} />}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <h2 className="text-sm font-bold text-slate-900 truncate">
                                                    {threadData?.contactName || `+${selectedPhone}`}
                                                </h2>
                                                {threadData?.user?._id && (
                                                    <a
                                                        href={`/admin/users/details?id=${threadData.user._id}`}
                                                        className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-0.5 shrink-0"
                                                    >
                                                        View user <ExternalLink size={10} />
                                                    </a>
                                                )}
                                            </div>
                                            <p className="text-xs text-slate-500">+{selectedPhone}{threadData?.user?.email ? ` • ${threadData.user.email}` : ''}</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                                            threadData?.windowOpen
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : 'bg-amber-50 text-amber-700 border-amber-200'
                                        }`}>
                                            <Clock size={12} />
                                            {formatRemainingWindow(threadData?.windowExpiresAt)}
                                        </span>
                                    </div>
                                </div>

                                {/* Messages List */}
                                <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[430px]">
                                    {loadingThread ? (
                                        <div className="text-center text-sm text-slate-400 py-10">Loading messages...</div>
                                    ) : (threadData?.messages || []).length === 0 ? (
                                        <div className="text-center text-sm text-slate-400 py-10">No messages recorded for this number.</div>
                                    ) : (
                                        (threadData?.messages || []).map((msg) => {
                                            const isOutbound = msg.direction === 'outbound';
                                            return (
                                                <div
                                                    key={msg._id}
                                                    className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                                                >
                                                    <div
                                                        className={`group relative max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 shadow-sm border ${
                                                            isOutbound
                                                                ? 'bg-emerald-600 text-white border-emerald-600 rounded-br-sm'
                                                                : 'bg-white text-slate-800 border-slate-200 rounded-bl-sm'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                            <span className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                                                isOutbound
                                                                    ? 'bg-white/15 text-white border-white/25'
                                                                    : (CATEGORY_STYLES[msg.category] || 'bg-slate-100 text-slate-600 border-slate-200')
                                                            }`}>
                                                                {msg.category}
                                                            </span>
                                                            {msg.templateName && (
                                                                <span className={`text-[10px] font-mono ${isOutbound ? 'text-emerald-100' : 'text-slate-400'}`}>
                                                                    {msg.templateName}
                                                                </span>
                                                            )}
                                                            {msg.metadata?.fallbackUsed && (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/25 text-amber-100">
                                                                    MSG91 fallback
                                                                </span>
                                                            )}
                                                        </div>

                                                        <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                                                            {msg.body || `[${msg.type}]`}
                                                        </p>

                                                        {msg.status === 'failed' && msg.errorMessage && (
                                                            <div className={`mt-1.5 text-[11px] rounded px-2 py-1 ${
                                                                isOutbound ? 'bg-red-900/40 text-red-100' : 'bg-red-50 text-red-700'
                                                            }`}>
                                                                {msg.errorCode ? `[${msg.errorCode}] ` : ''}{msg.errorMessage}
                                                            </div>
                                                        )}

                                                        <div className={`mt-1.5 flex items-center justify-end gap-2 text-[10px] ${
                                                            isOutbound ? 'text-emerald-100' : 'text-slate-400'
                                                        }`}>
                                                            {msg.sentBy?.name && <span>by {msg.sentBy.name}</span>}
                                                            <span>{formatDateTime(msg.timestamp)}</span>
                                                            {isOutbound && <StatusIcon status={msg.status} errorMessage={msg.errorMessage} />}
                                                        </div>
                                                    </div>

                                                    {msg.waMessageId && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setReplyToMessage(msg)}
                                                            className="mt-0.5 text-[11px] text-slate-400 hover:text-emerald-700 inline-flex items-center gap-1 px-1"
                                                        >
                                                            <Reply size={11} /> Reply to this
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })
                                    )}
                                </div>

                                {/* Reply Form */}
                                <form onSubmit={handleSendReply} className="p-3 bg-white border-t border-slate-200 space-y-2">
                                    {!threadData?.windowOpen && (
                                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
                                            <span>
                                                24-hour customer service window is closed. Meta only allows approved template messages until this user replies again.
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => jumpToTemplateForPhone(selectedPhone)}
                                                className="shrink-0 font-semibold text-amber-900 underline hover:no-underline"
                                            >
                                                Send Template
                                            </button>
                                        </div>
                                    )}

                                    {replyToMessage && (
                                        <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 border-l-4 border-l-emerald-500 rounded-lg px-3 py-1.5 text-xs">
                                            <div className="min-w-0">
                                                <span className="font-semibold text-emerald-700">Replying to: </span>
                                                <span className="text-slate-600 truncate">{replyToMessage.body}</span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setReplyToMessage(null)}
                                                className="text-slate-400 hover:text-slate-700"
                                            >
                                                <X size={14} />
                                            </button>
                                        </div>
                                    )}

                                    {replyFeedback && (
                                        <div className={`text-xs rounded-lg px-3 py-2 border ${
                                            replyFeedback.type === 'success'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : 'bg-red-50 text-red-700 border-red-200'
                                        }`}>
                                            {replyFeedback.text}
                                        </div>
                                    )}

                                    <div className="flex items-end gap-2">
                                        <textarea
                                            value={replyText}
                                            onChange={(e) => setReplyText(e.target.value)}
                                            onKeyDown={handleReplyKeyDown}
                                            rows={2}
                                            maxLength={4096}
                                            disabled={!threadData?.windowOpen || sendingReply}
                                            placeholder={
                                                threadData?.windowOpen
                                                    ? 'Type your WhatsApp reply... (Ctrl+Enter to send)'
                                                    : 'Waiting for user message to open 24h reply window...'
                                            }
                                            className="flex-1 resize-none text-sm border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-400"
                                        />
                                        <button
                                            type="submit"
                                            disabled={!threadData?.windowOpen || sendingReply || !replyText.trim()}
                                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                                        >
                                            <Send size={15} />
                                            {sendingReply ? 'Sending...' : 'Reply'}
                                        </button>
                                    </div>
                                </form>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 2: MESSAGE LOGS */}
            {activeTab === 'logs' && (
                <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                    <div className="p-4 border-b border-slate-100 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Message Logs ({logsTotal})</h2>
                                <p className="text-xs text-slate-500">
                                    Chronological log of all inbound and outbound WhatsApp messages with mobile numbers, status, and errors. OTP codes are redacted for security.
                                </p>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                                {Object.entries(logsStatusCounts).map(([st, cnt]) => (
                                    <span
                                        key={st}
                                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                            st === 'failed'
                                                ? 'bg-red-50 text-red-700 border-red-200'
                                                : st === 'read'
                                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                                    : st === 'delivered'
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : 'bg-slate-50 text-slate-600 border-slate-200'
                                        }`}
                                    >
                                        {st}: {cnt}
                                    </span>
                                ))}
                                <button
                                    type="button"
                                    onClick={handleExportLogsCsv}
                                    disabled={logs.length === 0}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50"
                                >
                                    <Download size={13} /> Export CSV
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                            <div className="lg:col-span-2 relative">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={logFilters.search}
                                    onChange={(e) => {
                                        setLogsPage(1);
                                        setLogFilters((f) => ({ ...f, search: e.target.value }));
                                    }}
                                    placeholder="Search phone, message, template..."
                                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                                />
                            </div>
                            <select
                                value={logFilters.direction}
                                onChange={(e) => {
                                    setLogsPage(1);
                                    setLogFilters((f) => ({ ...f, direction: e.target.value }));
                                }}
                                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                            >
                                <option value="">All Directions</option>
                                <option value="outbound">Outbound</option>
                                <option value="inbound">Inbound</option>
                            </select>
                            <select
                                value={logFilters.category}
                                onChange={(e) => {
                                    setLogsPage(1);
                                    setLogFilters((f) => ({ ...f, category: e.target.value }));
                                }}
                                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                            >
                                <option value="">All Categories</option>
                                <option value="authentication">Authentication</option>
                                <option value="utility">Utility</option>
                                <option value="marketing">Marketing</option>
                                <option value="service">Service (Replies)</option>
                            </select>
                            <select
                                value={logFilters.status}
                                onChange={(e) => {
                                    setLogsPage(1);
                                    setLogFilters((f) => ({ ...f, status: e.target.value }));
                                }}
                                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                            >
                                <option value="">All Statuses</option>
                                <option value="delivered">Delivered</option>
                                <option value="read">Read</option>
                                <option value="sent">Sent</option>
                                <option value="received">Received</option>
                                <option value="failed">Failed</option>
                            </select>
                            <select
                                value={logFilters.provider}
                                onChange={(e) => {
                                    setLogsPage(1);
                                    setLogFilters((f) => ({ ...f, provider: e.target.value }));
                                }}
                                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                            >
                                <option value="">All Providers</option>
                                <option value="meta">Meta Direct</option>
                                <option value="msg91">MSG91</option>
                            </select>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span>Date:</span>
                            <input
                                type="date"
                                value={logFilters.from}
                                onChange={(e) => {
                                    setLogsPage(1);
                                    setLogFilters((f) => ({ ...f, from: e.target.value }));
                                }}
                                className="text-xs border border-slate-200 rounded-lg px-2 py-1"
                            />
                            <span>to</span>
                            <input
                                type="date"
                                value={logFilters.to}
                                onChange={(e) => {
                                    setLogsPage(1);
                                    setLogFilters((f) => ({ ...f, to: e.target.value }));
                                }}
                                className="text-xs border border-slate-200 rounded-lg px-2 py-1"
                            />
                            {(logFilters.search || logFilters.direction || logFilters.category || logFilters.status || logFilters.provider || logFilters.from || logFilters.to) && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setLogsPage(1);
                                        setLogFilters({ search: '', direction: '', category: '', status: '', provider: '', from: '', to: '' });
                                    }}
                                    className="text-emerald-700 hover:underline font-semibold ml-1"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] border-b border-slate-200">
                                <tr>
                                    <th className="px-4 py-2.5">Time</th>
                                    <th className="px-4 py-2.5">Mobile Number</th>
                                    <th className="px-4 py-2.5">Dir</th>
                                    <th className="px-4 py-2.5">Category / Template</th>
                                    <th className="px-4 py-2.5">Message</th>
                                    <th className="px-4 py-2.5">Provider</th>
                                    <th className="px-4 py-2.5">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loadingLogs ? (
                                    <tr>
                                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                                            Loading message logs...
                                        </td>
                                    </tr>
                                ) : logs.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                                            No WhatsApp messages match the current filters.
                                        </td>
                                    </tr>
                                ) : (
                                    logs.map((row) => (
                                        <tr key={row._id} className="hover:bg-slate-50 align-top">
                                            <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                                                {formatDateTime(row.timestamp)}
                                            </td>
                                            <td className="px-4 py-2.5 whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenThreadFromLog(row.phone)}
                                                    className="font-mono font-semibold text-emerald-700 hover:underline text-left"
                                                    title="Open conversation in Inbox"
                                                >
                                                    +{row.phone}
                                                </button>
                                                {(row.contactName || (row.user?.name && row.user.name !== 'User')) && (
                                                    <div className="text-[11px] text-slate-500">
                                                        {row.contactName || row.user?.name}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 whitespace-nowrap">
                                                {row.direction === 'inbound' ? (
                                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        <ArrowDownLeft size={11} /> IN
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                                        <ArrowUpRight size={11} /> OUT
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 whitespace-nowrap">
                                                <span className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${CATEGORY_STYLES[row.category] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                                    {row.category}
                                                </span>
                                                {row.templateName && (
                                                    <div className="font-mono text-[10px] text-slate-500 mt-1">{row.templateName}</div>
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 max-w-md">
                                                <p className="text-slate-800 whitespace-pre-wrap break-words">{row.body || `[${row.type}]`}</p>
                                                {row.sentBy?.name && (
                                                    <p className="text-[10px] text-slate-400 mt-0.5">Sent by {row.sentBy.name}</p>
                                                )}
                                                {row.status === 'failed' && row.errorMessage && (
                                                    <p className="text-[10px] text-red-600 mt-1">
                                                        {row.errorCode ? `[${row.errorCode}] ` : ''}{row.errorMessage}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 whitespace-nowrap">
                                                <span className="text-[10px] font-semibold uppercase text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                                                    {row.provider || 'meta'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-2.5 whitespace-nowrap">
                                                <span className={`text-[10px] font-semibold capitalize px-2 py-0.5 rounded-full border ${
                                                    row.status === 'failed'
                                                        ? 'bg-red-50 text-red-700 border-red-200'
                                                        : row.status === 'read'
                                                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                                                            : row.status === 'delivered' || row.status === 'received'
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : 'bg-slate-50 text-slate-600 border-slate-200'
                                                }`}>
                                                    {row.status}
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span>
                            Page {logsPage} of {logsTotalPages} ({logsTotal} total messages)
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={logsPage <= 1 || loadingLogs}
                                onClick={() => setLogsPage((p) => Math.max(p - 1, 1))}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50"
                            >
                                <ChevronLeft size={13} /> Prev
                            </button>
                            <button
                                type="button"
                                disabled={logsPage >= logsTotalPages || loadingLogs}
                                onClick={() => setLogsPage((p) => Math.min(p + 1, logsTotalPages))}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50"
                            >
                                Next <ChevronRight size={13} />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 3: MARKETING / TEMPLATE SENDER */}
            {activeTab === 'templates' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <form
                        onSubmit={handleSendTemplate}
                        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4"
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Send Approved WhatsApp Template</h2>
                                <p className="text-xs text-slate-500">
                                    Uses <code className="bg-slate-100 px-1 rounded">POST /api/whatsapp/marketing/send</code> for marketing (up to 100 numbers) or <code className="bg-slate-100 px-1 rounded">/send-template</code> for utility/auth.
                                </p>
                            </div>
                        </div>

                        {templateForm.category === 'marketing' && !statusInfo?.templates?.marketing?.meta && (
                            <div className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
                                No default marketing template is set in <code className="font-mono">META_WHATSAPP_MARKETING_TEMPLATE</code> yet. Once your marketing template is approved in Meta, enter its name below or save it in <code className="font-mono">.env</code>.
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                                <select
                                    value={templateForm.category}
                                    onChange={(e) => setTemplateForm({ ...templateForm, category: e.target.value })}
                                    className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                                >
                                    <option value="marketing">Marketing (bulk or single)</option>
                                    <option value="utility">Utility (single)</option>
                                    <option value="authentication">Authentication (single)</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Language Code</label>
                                <input
                                    type="text"
                                    value={templateForm.languageCode}
                                    onChange={(e) => setTemplateForm({ ...templateForm, languageCode: e.target.value })}
                                    placeholder="en"
                                    className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Template Name <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                required
                                value={templateForm.templateName}
                                onChange={(e) => setTemplateForm({ ...templateForm, templateName: e.target.value })}
                                placeholder="e.g. festival_offer_2026"
                                className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                            />
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {QUICK_TEMPLATES.map((t) => (
                                    <button
                                        key={t.name}
                                        type="button"
                                        onClick={() => setTemplateForm({ ...templateForm, templateName: t.name, category: t.category, languageCode: 'en' })}
                                        className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border border-slate-200"
                                    >
                                        {t.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                {templateForm.category === 'marketing' ? 'Recipient Phone(s) (comma or newline separated, max 100)' : 'Recipient Phone'} <span className="text-red-500">*</span>
                            </label>
                            <textarea
                                required
                                rows={templateForm.category === 'marketing' ? 3 : 1}
                                value={templateForm.recipients}
                                onChange={(e) => setTemplateForm({ ...templateForm, recipients: e.target.value })}
                                placeholder="919876543210"
                                className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Header Text (optional)</label>
                                <input
                                    type="text"
                                    value={templateForm.headerText}
                                    onChange={(e) => setTemplateForm({ ...templateForm, headerText: e.target.value })}
                                    placeholder="Only if template has text header var"
                                    className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Header Image URL (optional)</label>
                                <input
                                    type="url"
                                    value={templateForm.headerImageUrl}
                                    onChange={(e) => setTemplateForm({ ...templateForm, headerImageUrl: e.target.value })}
                                    placeholder="https://way2astro.com/banner.jpg"
                                    className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <label className="text-xs font-semibold text-slate-700">Body Variables (in order: {'{{1}}'}, {'{{2}}'}...)</label>
                                <button
                                    type="button"
                                    onClick={() => setTemplateForm((p) => ({ ...p, bodyParams: [...p.bodyParams, ''] }))}
                                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                                >
                                    <Plus size={13} /> Add variable
                                </button>
                            </div>
                            {templateForm.bodyParams.map((val, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                    <span className="text-xs font-mono text-slate-400 w-10">{`{{${idx + 1}}}`}</span>
                                    <input
                                        type="text"
                                        value={val}
                                        onChange={(e) => {
                                            const copy = [...templateForm.bodyParams];
                                            copy[idx] = e.target.value;
                                            setTemplateForm({ ...templateForm, bodyParams: copy });
                                        }}
                                        placeholder={`Value for {{${idx + 1}}}`}
                                        className="flex-1 text-sm border border-slate-200 rounded-lg px-3 py-1.5"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setTemplateForm((p) => ({ ...p, bodyParams: p.bodyParams.filter((_, i) => i !== idx) }))}
                                        className="text-slate-400 hover:text-red-600"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Dynamic Button Param (optional)</label>
                                <input
                                    type="text"
                                    value={templateForm.buttonParam}
                                    onChange={(e) => setTemplateForm({ ...templateForm, buttonParam: e.target.value })}
                                    placeholder="e.g. open?to=/online-pooja"
                                    className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Button Index</label>
                                <input
                                    type="text"
                                    value={templateForm.buttonIndex}
                                    onChange={(e) => setTemplateForm({ ...templateForm, buttonIndex: e.target.value })}
                                    placeholder="0"
                                    className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2"
                                />
                            </div>
                        </div>

                        {tplError && (
                            <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2">
                                {tplError}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={sendingTemplate}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                        >
                            <Send size={15} />
                            {sendingTemplate ? 'Sending...' : 'Send Template Message'}
                        </button>

                        {templateResult && (
                            <div className="mt-3 border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2 text-xs">
                                <div className="font-semibold text-slate-800">
                                    {templateResult.sentCount !== undefined
                                        ? `Result: ${templateResult.sentCount} sent, ${templateResult.failedCount} failed (of ${templateResult.total})`
                                        : templateResult.success
                                            ? `Sent via ${templateResult.provider?.toUpperCase()} (${templateResult.waMessageId || 'OK'})`
                                            : `Failed: ${templateResult.message || templateResult.error}`}
                                </div>
                                {Array.isArray(templateResult.results) && (
                                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-200">
                                        {templateResult.results.map((r, i) => (
                                            <div key={i} className="py-1.5 flex items-center justify-between gap-2">
                                                <span className="font-mono text-slate-700">+{r.phone}</span>
                                                <span className={r.success ? 'text-emerald-700 font-semibold' : 'text-red-600'}>
                                                    {r.success ? `Sent (${r.provider})` : (r.error || 'Failed')}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </form>

                    {/* Right Column: Live Meta Templates */}
                    <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4 h-fit">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Meta Approved Templates</h2>
                                <p className="text-xs text-slate-500">Fetch live statuses from your WABA.</p>
                            </div>
                            <button
                                type="button"
                                onClick={handleLoadMetaTemplates}
                                disabled={loadingMetaTemplates}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                            >
                                <RefreshCw size={12} className={loadingMetaTemplates ? 'animate-spin' : ''} />
                                {loadingMetaTemplates ? 'Loading...' : 'Load from Meta'}
                            </button>
                        </div>

                        {metaTemplates.length === 0 ? (
                            <div className="space-y-2 text-xs text-slate-500">
                                <p>Configured default templates:</p>
                                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                                    {QUICK_TEMPLATES.map((t) => (
                                        <div key={t.name} className="px-3 py-2 flex items-center justify-between">
                                            <span className="font-mono text-slate-800">{t.name}</span>
                                            <span className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${CATEGORY_STYLES[t.category] || 'bg-slate-100 text-slate-600'}`}>
                                                {t.category}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                                <p className="text-[11px] text-slate-400">
                                    Click <strong>Load from Meta</strong> once <code className="font-mono">META_WHATSAPP_WABA_ID</code> and <code className="font-mono">META_WHATSAPP_ACCESS_TOKEN</code> are added to <code className="font-mono">.env</code>.
                                </p>
                            </div>
                        ) : (
                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-[420px] overflow-y-auto">
                                {metaTemplates.map((tpl) => (
                                    <button
                                        key={`${tpl.id || tpl.name}-${tpl.language}`}
                                        type="button"
                                        onClick={() => setTemplateForm({
                                            ...templateForm,
                                            templateName: tpl.name,
                                            languageCode: tpl.language || 'en',
                                            category: (tpl.category || 'utility').toLowerCase()
                                        })}
                                        className="w-full text-left px-3 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-2"
                                    >
                                        <div className="min-w-0">
                                            <p className="text-xs font-mono font-semibold text-slate-800 truncate">{tpl.name}</p>
                                            <p className="text-[11px] text-slate-400">{tpl.language} • {tpl.category}</p>
                                        </div>
                                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                                            tpl.status === 'APPROVED'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : tpl.status === 'REJECTED'
                                                    ? 'bg-red-50 text-red-700 border-red-200'
                                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                        }`}>
                                            {tpl.status}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
