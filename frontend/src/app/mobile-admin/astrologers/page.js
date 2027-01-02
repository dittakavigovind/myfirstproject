"use client";

import { useState, useEffect } from 'react';
import API from '../../../lib/api';
import toast from 'react-hot-toast';
import { Search, Loader2, Save, X, Edit, Percent, Heart, PhoneOff, Pin, LogIn, Clock, ArrowUpDown, Phone, Mail } from 'lucide-react';
import { io } from 'socket.io-client';
import { SERVER_BASE } from '../../../lib/urlHelper';

export const formatLastLogin = (dateString) => {
    if (!dateString) return { hasLogin: false, formatted: 'Never', relative: '', full: '' };
    const date = new Date(dateString);
    if (isNaN(date.getTime()) || date.getTime() === 0) return { hasLogin: false, formatted: 'Never', relative: '', full: '' };

    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    let relative = '';
    if (diffMs < 0 || diffMins < 1) relative = 'Just now';
    else if (diffMins < 60) relative = `${diffMins}m ago`;
    else if (diffHours < 24) relative = `${diffHours}h ago`;
    else if (diffDays === 1) relative = 'Yesterday';
    else if (diffDays < 30) relative = `${diffDays}d ago`;
    else if (diffDays < 365) relative = `${Math.floor(diffDays / 30)}mo ago`;
    else relative = `${Math.floor(diffDays / 365)}y ago`;

    const shortDate = date.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });

    const timeStr = date.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    });

    const full = date.toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
    });

    return {
        hasLogin: true,
        formatted: `${shortDate}, ${timeStr}`,
        relative,
        full
    };
};

export default function MobileAstroDashboard() {
    const [astros, setAstros] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [sortBy, setSortBy] = useState('default');

    const [editingAstro, setEditingAstro] = useState(null);
    const [editForm, setEditForm] = useState({
        commissionRate: 20,
        features: { chatEnabled: true, voiceEnabled: true, videoEnabled: true },
        tdsPercentage: 10,
        pgPercentage: 2.5,
        chatPerMinute: '',
        callPerMinute: '',
        videoPerMinute: '',
        originalChatPerMinute: '',
        originalCallPerMinute: '',
        originalVideoPerMinute: ''
    });
    const [saving, setSaving] = useState(false);

    const [appConfig, setAppConfig] = useState(null);

    const [viewingStatsAstro, setViewingStatsAstro] = useState(null);

    useEffect(() => {
        fetchAstrologers();

        // Socket setup for real-time status updates
        let token = '';
        if (typeof window !== 'undefined') {
            const storedUser = localStorage.getItem('user');
            if (storedUser && storedUser !== "undefined" && storedUser !== "null") {
                try {
                    const user = JSON.parse(storedUser);
                    token = user.token;
                } catch (error) {}
            }
        }

        const socket = io(SERVER_BASE, {
            auth: { token }
        });

        socket.on('connect', () => {
            console.log('Socket connected successfully in Astrologers Admin');
        });

        socket.on('connect_error', (err) => {
            console.error('Socket connection error in Astrologers Admin:', err.message);
        });
        
        socket.on('astrologer_status_changed', (data) => {
            setAstros(prev => prev.map(a => {
                const astroUserId = a.userId?._id || a.userId;
                if (astroUserId === data.astrologerId || a._id === data.astrologerId) {
                    return {
                        ...a,
                        isOnline: data.isOnline !== undefined ? data.isOnline : a.isOnline,
                        isChatOnline: data.isChatOnline !== undefined ? data.isChatOnline : a.isChatOnline,
                        isVoiceOnline: data.isVoiceOnline !== undefined ? data.isVoiceOnline : a.isVoiceOnline,
                        isVideoOnline: data.isVideoOnline !== undefined ? data.isVideoOnline : a.isVideoOnline,
                        isBusy: data.isBusy !== undefined ? data.isBusy : a.isBusy
                    };
                }
                return a;
            }));
        });

        return () => {
            socket.disconnect();
        };
    }, []);

    const fetchAstrologers = async () => {
        try {
            const res = await API.get('/astro/astrologers');
            if (res.data) {
                // If the response holds it under a 'data' key or directly as array
                setAstros(Array.isArray(res.data) ? res.data : res.data.data || []);
            }
            const configRes = await API.get('/admin/config/app');
            if (configRes.data) {
                setAppConfig(configRes.data);
            }
        } catch (error) {
            console.error(error);
            toast.error("Failed to fetch data");
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        const chatC = Math.max(0, parseFloat(editForm.chatPerMinute) || 0);
        const callC = Math.max(0, parseFloat(editForm.callPerMinute) || 0);
        const videoC = Math.max(0, parseFloat(editForm.videoPerMinute) || 0);

        if ((chatC > 0 && chatC < 15) || (callC > 0 && callC < 15) || (videoC > 0 && videoC < 15)) {
            toast.error("Active prices must be at least ₹15/min (or 0 to disable).");
            return;
        }

        const origChatC = Math.max(0, parseFloat(editForm.originalChatPerMinute) || 0);
        const origCallC = Math.max(0, parseFloat(editForm.originalCallPerMinute) || 0);
        const origVideoC = Math.max(0, parseFloat(editForm.originalVideoPerMinute) || 0);

        setSaving(true);
        try {
            // updateAstrologerSettings needs the 'userId' string representation if the backend expects the Astrologer's userId
            // The route says: '/api/admin/astrologers/:id/settings'
            // The controller does: Astrologer.findOne({ userId: req.params.id })
            const targetId = typeof editingAstro.userId === 'object' ? editingAstro.userId._id : editingAstro.userId;

            await API.put(`/admin/astrologers/${targetId}/settings`, {
                commissionRate: Number(editForm.commissionRate),
                fakeFollowers: Number(editForm.fakeFollowers || 0),
                badgeText: editForm.badgeText,
                features: editForm.features,
                tdsPercentage: Number(editForm.tdsPercentage),
                pgPercentage: Number(editForm.pgPercentage),
                chatPerMinute: chatC,
                callPerMinute: callC,
                videoPerMinute: videoC,
                originalChatPerMinute: origChatC,
                originalCallPerMinute: origCallC,
                originalVideoPerMinute: origVideoC
            });
            toast.success("Astrologer settings & prices updated!");

            // local update
            setAstros(prev => prev.map(a =>
                (a._id === editingAstro._id) ? {
                    ...a,
                    commissionRate: editForm.commissionRate,
                    fakeFollowers: Number(editForm.fakeFollowers || 0),
                    badgeText: editForm.badgeText,
                    features: editForm.features,
                    charges: {
                        ...a.charges,
                        chatPerMinute: chatC,
                        callPerMinute: callC,
                        videoPerMinute: videoC,
                        originalChatPerMinute: origChatC,
                        originalCallPerMinute: origCallC,
                        originalVideoPerMinute: origVideoC
                    },
                    userId: {
                        ...a.userId,
                        tdsPercentage: Number(editForm.tdsPercentage),
                        pgPercentage: Number(editForm.pgPercentage)
                    }
                } : a
            ));

            setEditingAstro(null);
        } catch (error) {
            toast.error("Failed to commit override");
            console.error(error);
        }
        setSaving(false);
    };

    const isAstroOnline = (a) => Boolean(a?.isChatOnline || a?.isVoiceOnline || a?.isVideoOnline);

    const searchLower = search.toLowerCase().trim();
    const filtered = astros.filter(a => {
        // Status filter shortcuts
        if (searchLower === 'online') return isAstroOnline(a);
        if (searchLower === 'offline') return !isAstroOnline(a);
        if (searchLower === 'chat') return a.isChatOnline;
        if (searchLower === 'call') return a.isVoiceOnline;
        if (searchLower === 'video') return a.isVideoOnline;
        if (searchLower === 'recent-online' || searchLower === 'recent online') {
            if (isAstroOnline(a)) return true;
            const time = a.lastOnlineAt || a.userId?.lastOnlineAt;
            if (!time) return false;
            const diffHours = (Date.now() - new Date(time).getTime()) / (1000 * 60 * 60);
            return diffHours <= 48; // Online in last 48 hours
        }

        // Text search across identity fields
        if ((a.displayName || a.name || '').toLowerCase().includes(searchLower)) return true;
        if ((a.userId?.name || '').toLowerCase().includes(searchLower)) return true;
        if ((a.userId?.phone || '').toLowerCase().includes(searchLower)) return true;
        if ((a.userId?.email || '').toLowerCase().includes(searchLower)) return true;
        if ((a._id || '').toLowerCase().includes(searchLower)) return true;
        if ((a.userId?._id || a.userId || '').toLowerCase().includes(searchLower)) return true;
        return false;
    });

    const sortedAstros = [...filtered].sort((a, b) => {
        // 1. Recent Online: Recent to Past (Newest First)
        if (sortBy === 'online_recent_to_past' || sortBy === 'recent_online') {
            const getOnlineScore = (astro) => {
                if (isAstroOnline(astro)) return Date.now() + 10000000; // Live online right now is highest priority
                const d = astro.lastOnlineAt || astro.userId?.lastOnlineAt;
                return d ? new Date(d).getTime() : 0;
            };
            return getOnlineScore(b) - getOnlineScore(a);
        }

        // 2. Recent Online: Past to Recent (Oldest First)
        if (sortBy === 'online_past_to_recent' || sortBy === 'oldest_online') {
            const getOnlineScore = (astro) => {
                if (isAstroOnline(astro)) return Date.now() + 10000000;
                const d = astro.lastOnlineAt || astro.userId?.lastOnlineAt;
                return d ? new Date(d).getTime() : 0;
            };
            return getOnlineScore(a) - getOnlineScore(b);
        }

        // 3. Last Login: Recent to Past (Newest First / High to Low)
        if (sortBy === 'login_recent_to_past' || sortBy === 'recent_login') {
            const timeA = new Date(a.lastLogin || a.userId?.lastLogin || 0).getTime();
            const timeB = new Date(b.lastLogin || b.userId?.lastLogin || 0).getTime();
            return timeB - timeA;
        }

        // 4. Last Login: Past to Recent (Oldest First / Low to High)
        if (sortBy === 'login_past_to_recent' || sortBy === 'oldest_login') {
            const timeA = new Date(a.lastLogin || a.userId?.lastLogin || 0).getTime();
            const timeB = new Date(b.lastLogin || b.userId?.lastLogin || 0).getTime();
            return timeA - timeB;
        }

        // 5. Followers: High to Low
        if (sortBy === 'followers_desc' || sortBy === 'followers') {
            const countA = (a.followersCount || 0) + (a.fakeFollowers || 0);
            const countB = (b.followersCount || 0) + (b.fakeFollowers || 0);
            return countB - countA;
        }

        // 6. Followers: Low to High
        if (sortBy === 'followers_asc') {
            const countA = (a.followersCount || 0) + (a.fakeFollowers || 0);
            const countB = (b.followersCount || 0) + (b.fakeFollowers || 0);
            return countA - countB;
        }

        // 7. Pricing: High to Low
        if (sortBy === 'pricing_desc') {
            const priceA = a.charges?.callPerMinute || a.charges?.chatPerMinute || 0;
            const priceB = b.charges?.callPerMinute || b.charges?.chatPerMinute || 0;
            return priceB - priceA;
        }

        // 8. Pricing: Low to High
        if (sortBy === 'pricing_asc') {
            const priceA = a.charges?.callPerMinute || a.charges?.chatPerMinute || 0;
            const priceB = b.charges?.callPerMinute || b.charges?.chatPerMinute || 0;
            return priceA - priceB;
        }

        // 9. Name: A to Z
        if (sortBy === 'name_asc') {
            return (a.displayName || a.name || '').localeCompare(b.displayName || b.name || '');
        }

        // Default: Pinned first, then pinOrder
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        if (a.isPinned && b.isPinned) return (a.pinOrder || 0) - (b.pinOrder || 0);
        return 0;
    });

    const totalAstros = astros.length;
    const onlineAstros = astros.filter(isAstroOnline).length;
    const recentOnlineAstros = astros.filter(a => {
        if (isAstroOnline(a)) return true;
        const time = a.lastOnlineAt || a.userId?.lastOnlineAt;
        if (!time) return false;
        const diffHours = (Date.now() - new Date(time).getTime()) / (1000 * 60 * 60);
        return diffHours <= 48;
    }).length;
    const offlineAstros = totalAstros - onlineAstros;
    const chatOnline = astros.filter(a => a.isChatOnline).length;
    const callOnline = astros.filter(a => a.isVoiceOnline).length;
    const videoOnline = astros.filter(a => a.isVideoOnline).length;

    if (loading) return <div className="flex items-center gap-3 text-emerald-400"><Loader2 className="animate-spin" /> Gathering Astrologer Network...</div>;

    return (
        <div className="max-w-6xl mx-auto space-y-8">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-white flex items-center gap-3">Astrologer Nodes</h1>
                    <p className="text-slate-400 mt-1">Manage platform experts and customize independent revenue splits</p>
                </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-2">
                <div 
                    onClick={() => setSearch('')}
                    className={`bg-slate-900 border p-4 rounded-2xl shadow-lg cursor-pointer hover:bg-slate-800 transition ${!search ? 'border-emerald-500/50 bg-slate-800/60 ring-1 ring-emerald-500/30' : 'border-slate-800'}`}
                >
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">Total Nodes</p>
                    <p className="text-2xl font-bold text-white mt-1">{totalAstros}</p>
                </div>
                <div 
                    onClick={() => setSearch('online')}
                    className={`bg-slate-900 border p-4 rounded-2xl shadow-lg relative overflow-hidden cursor-pointer hover:bg-emerald-900/20 transition ${search === 'online' ? 'border-emerald-500 ring-1 ring-emerald-500 bg-emerald-950/20' : 'border-emerald-500/30'}`}
                >
                    <div className="absolute top-0 right-0 w-16 h-16 bg-emerald-500/10 rounded-bl-full"></div>
                    <p className="text-xs text-emerald-400 font-medium uppercase tracking-wider flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> Online
                    </p>
                    <p className="text-2xl font-bold text-white mt-1">{onlineAstros}</p>
                </div>
                <div 
                    onClick={() => {
                        setSearch('recent-online');
                        setSortBy('online_recent_to_past');
                    }}
                    className={`bg-slate-900 border p-4 rounded-2xl shadow-lg relative overflow-hidden cursor-pointer hover:bg-cyan-900/20 transition ${search === 'recent-online' ? 'border-cyan-500 ring-1 ring-cyan-500 bg-cyan-950/20' : 'border-cyan-500/30'}`}
                >
                    <div className="absolute top-0 right-0 w-16 h-16 bg-cyan-500/10 rounded-bl-full"></div>
                    <p className="text-xs text-cyan-400 font-medium uppercase tracking-wider flex items-center gap-1.5">
                        <Clock size={12} className="text-cyan-400" /> Recent Online
                    </p>
                    <p className="text-2xl font-bold text-white mt-1">{recentOnlineAstros}</p>
                </div>
                <div 
                    onClick={() => setSearch('offline')}
                    className={`bg-slate-900 border p-4 rounded-2xl shadow-lg cursor-pointer hover:bg-slate-800 transition ${search === 'offline' ? 'border-slate-500 ring-1 ring-slate-500 bg-slate-800/40' : 'border-slate-800'}`}
                >
                    <p className="text-xs text-slate-500 font-medium uppercase tracking-wider flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-slate-600"></span> Offline
                    </p>
                    <p className="text-2xl font-bold text-white mt-1">{offlineAstros}</p>
                </div>
                <div 
                    onClick={() => setSearch('chat')}
                    className={`bg-slate-900 border p-4 rounded-2xl shadow-lg cursor-pointer hover:bg-blue-900/20 transition ${search === 'chat' ? 'border-blue-500 ring-1 ring-blue-500 bg-blue-950/20' : 'border-blue-500/20'}`}
                >
                    <p className="text-xs text-blue-400 font-medium uppercase tracking-wider">Chat</p>
                    <p className="text-2xl font-bold text-white mt-1">{chatOnline}</p>
                </div>
                <div 
                    onClick={() => setSearch('call')}
                    className={`bg-slate-900 border p-4 rounded-2xl shadow-lg cursor-pointer hover:bg-amber-900/20 transition ${search === 'call' ? 'border-amber-500 ring-1 ring-amber-500 bg-amber-950/20' : 'border-amber-500/20'}`}
                >
                    <p className="text-xs text-amber-400 font-medium uppercase tracking-wider">Call</p>
                    <p className="text-2xl font-bold text-white mt-1">{callOnline}</p>
                </div>
                <div 
                    onClick={() => setSearch('video')}
                    className={`bg-slate-900 border p-4 rounded-2xl shadow-lg cursor-pointer hover:bg-violet-900/20 transition ${search === 'video' ? 'border-violet-500 ring-1 ring-violet-500 bg-violet-950/20' : 'border-violet-500/20'}`}
                >
                    <p className="text-xs text-violet-400 font-medium uppercase tracking-wider">Video</p>
                    <p className="text-2xl font-bold text-white mt-1">{videoOnline}</p>
                </div>
            </div>

            <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                    <div className="relative flex-1">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={20} />
                        <input
                            type="text"
                            placeholder="Search by Name, Original Name, Phone, Email, SYS_ID, or Status..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 text-white rounded-xl py-3.5 pl-12 pr-4 focus:ring-2 focus:ring-emerald-500/50 text-sm"
                        />
                    </div>
                    <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 shrink-0">
                        <ArrowUpDown size={16} className="text-emerald-400" />
                        <span className="text-xs text-slate-400 font-bold uppercase whitespace-nowrap">Sort:</span>
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value)}
                            className="bg-transparent text-white text-xs font-semibold focus:outline-none cursor-pointer pr-1"
                        >
                            <option value="default" className="bg-slate-900">📌 Default (Pinned First)</option>
                            <option value="online_recent_to_past" className="bg-slate-900">📡 Recent Online: Recent to Past (Newest First)</option>
                            <option value="online_past_to_recent" className="bg-slate-900">⏳ Recent Online: Past to Recent (Oldest First)</option>
                            <option value="login_recent_to_past" className="bg-slate-900">🔑 Last Login: Recent to Past (Newest First)</option>
                            <option value="login_past_to_recent" className="bg-slate-900">⏳ Last Login: Past to Recent (Oldest First)</option>
                            <option value="followers_desc" className="bg-slate-900">❤️ Followers: High to Low</option>
                            <option value="followers_asc" className="bg-slate-900">🤍 Followers: Low to High</option>
                            <option value="pricing_desc" className="bg-slate-900">💰 Pricing: High to Low</option>
                            <option value="pricing_asc" className="bg-slate-900">🏷️ Pricing: Low to High</option>
                            <option value="name_asc" className="bg-slate-900">🔤 Name (A - Z)</option>
                        </select>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-slate-500 font-semibold uppercase text-[10px] tracking-wider">Quick Filter:</span>
                    <button 
                        onClick={() => setSearch('')}
                        className={`px-3 py-1 rounded-lg font-medium transition ${!search ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'}`}
                    >
                        All ({totalAstros})
                    </button>
                    <button 
                        onClick={() => setSearch('online')}
                        className={`px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 ${search === 'online' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'}`}
                    >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> Online ({onlineAstros})
                    </button>
                    <button 
                        onClick={() => {
                            setSearch('recent-online');
                            setSortBy('online_recent_to_past');
                        }}
                        className={`px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 ${search === 'recent-online' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'}`}
                    >
                        <Clock size={12} className="text-cyan-400" /> Recent Online (48h) ({recentOnlineAstros})
                    </button>
                    <button 
                        onClick={() => setSearch('offline')}
                        className={`px-3 py-1 rounded-lg font-medium transition ${search === 'offline' ? 'bg-slate-800 text-slate-200 border border-slate-600' : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'}`}
                    >
                        Offline ({offlineAstros})
                    </button>
                </div>

                <div className="flex items-center justify-between bg-slate-900/70 border border-slate-800 px-4 py-2.5 rounded-xl text-xs text-slate-400">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span>Showing <strong className="text-white">{sortedAstros.length}</strong> of <strong className="text-slate-400">{astros.length}</strong> astrologers</span>
                        {search && (
                            <span className="bg-emerald-500/20 text-emerald-400 font-bold px-2 py-0.5 rounded border border-emerald-500/30 text-[11px]">
                                {sortedAstros.length} result{sortedAstros.length === 1 ? '' : 's'} matching &quot;{search}&quot;
                            </span>
                        )}
                    </div>
                    {search && (
                        <button onClick={() => setSearch('')} className="text-emerald-400 hover:text-emerald-300 underline font-medium cursor-pointer">
                            Clear search
                        </button>
                    )}
                </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-800 bg-slate-800/20 text-slate-400 text-sm uppercase">
                                <th className="p-5 font-medium whitespace-nowrap">Astrologer Identity</th>
                                <th className="p-5 font-medium">Pricing Layer (/min)</th>
                                <th className="p-5 font-medium">Split Ratio</th>
                                <th className="p-5 font-medium text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                            {sortedAstros.length === 0 && (
                                <tr>
                                    <td colSpan="4" className="p-8 text-center text-slate-500">No astrologers found matching search signature.</td>
                                </tr>
                            )}
                            {sortedAstros.map(astro => (
                                <tr key={astro._id} className="hover:bg-slate-800/30 transition text-slate-300">
                                    <td className="p-5">
                                        <div className="flex items-center gap-4">
                                            <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20 shrink-0 overflow-hidden">
                                                {astro.image && astro.image.includes('http') ? (
                                                    <img src={astro.image} alt={astro.displayName} className="w-full h-full object-cover" />
                                                ) : (
                                                    <span className="text-emerald-400 font-bold">{(astro.displayName || astro.name || '?').charAt(0).toUpperCase()}</span>
                                                )}
                                            </div>
                                            <div>
                                                <div className="flex items-center flex-wrap gap-2">
                                                    <button
                                                        onClick={() => setViewingStatsAstro(astro)}
                                                        className="font-bold text-white hover:text-emerald-400 transition underline decoration-dashed underline-offset-4 text-left"
                                                    >
                                                        {astro.displayName || astro.name}
                                                    </button>
                                                    {astro.userId?.name && (
                                                        <span className="text-xs font-normal text-slate-500">
                                                            (original name: <a href={`/admin/users/details?username=${astro.userId._id}`} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">{astro.userId.name}</a>)
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 mt-1">
                                                    {astro.isPinned && (
                                                        <div className="text-[10px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded-md border border-amber-500/30 font-bold flex items-center gap-1">
                                                            <Pin size={10} /> Pinned (Pri: {astro.pinOrder || 0})
                                                        </div>
                                                    )}
                                                    <div className="text-xs text-rose-400 font-semibold flex items-center gap-1">
                                                        <Heart size={12} className="fill-rose-400" /> {(astro.followersCount || 0) + (astro.fakeFollowers || 0)}
                                                    </div>
                                                    <div className="text-xs text-slate-500 font-mono blur-[2px] hover:blur-none transition">SYS_ID: {astro.userId?._id || astro.userId}</div>
                                                    {astro.userId?.missedSessions > 0 && (
                                                        <div className="text-[10px] bg-rose-500/10 text-rose-400 px-1.5 py-0.5 rounded-md border border-rose-500/20 font-bold ml-1 flex items-center gap-1">
                                                            <PhoneOff size={10} /> {astro.userId.missedSessions} Missed
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2 mt-2">
                                                    <div className={`flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${isAstroOnline(astro) ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-slate-800 text-slate-500 border-slate-700'}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${isAstroOnline(astro) ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`}></span>
                                                        {isAstroOnline(astro) ? 'ONLINE' : 'OFFLINE'}
                                                    </div>
                                                    {isAstroOnline(astro) && (
                                                        <div className="flex gap-1">
                                                            {astro.isChatOnline && <span className="bg-blue-500/20 text-blue-400 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">Chat</span>}
                                                            {astro.isVoiceOnline && <span className="bg-amber-500/20 text-amber-400 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">Call</span>}
                                                            {astro.isVideoOnline && <span className="bg-violet-500/20 text-violet-400 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">Video</span>}
                                                        </div>
                                                    )}

                                                    {/* Last Login Badge */}
                                                    {(() => {
                                                        const loginInfo = formatLastLogin(astro.lastLogin || astro.userId?.lastLogin);
                                                        const onlineInfo = formatLastLogin(astro.lastOnlineAt || astro.userId?.lastOnlineAt);
                                                        return (
                                                            <>
                                                                <div 
                                                                    className="inline-flex items-center gap-1.5 text-[11px] bg-slate-800/90 hover:bg-slate-800 px-2.5 py-0.5 rounded-md border border-slate-700/80 transition cursor-help"
                                                                    title={loginInfo.full ? `Last Login: ${loginInfo.full}` : 'No login history found'}
                                                                >
                                                                    <LogIn size={11} className={loginInfo.hasLogin ? "text-cyan-400" : "text-slate-500"} />
                                                                    <span className="text-slate-400 text-[10px] uppercase font-semibold">Last Login:</span>
                                                                    <span className={loginInfo.hasLogin ? "text-slate-200 font-medium" : "text-slate-500 italic"}>
                                                                        {loginInfo.formatted}
                                                                    </span>
                                                                    {loginInfo.relative && (
                                                                        <span className="text-[10px] text-cyan-400/90 font-mono font-medium">({loginInfo.relative})</span>
                                                                    )}
                                                                </div>

                                                                {!isAstroOnline(astro) && onlineInfo.hasLogin && (
                                                                    <div 
                                                                        className="inline-flex items-center gap-1 text-[10px] bg-slate-800/50 hover:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-700/50 text-slate-400 transition cursor-help"
                                                                        title={`Last Online: ${onlineInfo.full}`}
                                                                    >
                                                                        <Clock size={10} className="text-amber-400/80" />
                                                                        <span className="text-slate-500 uppercase font-medium">Online:</span>
                                                                        <span className="text-slate-300 font-mono">{onlineInfo.relative}</span>
                                                                    </div>
                                                                )}
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-5">
                                        <div className="text-xs space-y-1">
                                            <div className="flex justify-between w-36"><span className="text-slate-500">Call:</span> <span className="font-bold">{astro.charges?.originalCallPerMinute > (astro.charges?.callPerMinute || 0) && <span className="line-through text-slate-500 font-normal mr-1">₹{astro.charges.originalCallPerMinute}</span>}₹{astro.charges?.callPerMinute || 0}</span></div>
                                            <div className="flex justify-between w-36"><span className="text-slate-500">Video:</span> <span className="font-bold">{astro.charges?.originalVideoPerMinute > (astro.charges?.videoPerMinute || 0) && <span className="line-through text-slate-500 font-normal mr-1">₹{astro.charges.originalVideoPerMinute}</span>}₹{astro.charges?.videoPerMinute || 0}</span></div>
                                            <div className="flex justify-between w-36"><span className="text-blue-500">Chat:</span> <span className="font-bold text-blue-400">{astro.charges?.originalChatPerMinute > (astro.charges?.chatPerMinute || 0) && <span className="line-through text-slate-500 font-normal mr-1">₹{astro.charges.originalChatPerMinute}</span>}₹{astro.charges?.chatPerMinute || 0}</span></div>
                                        </div>
                                    </td>
                                    <td className="p-5">
                                        {astro.commissionRate !== undefined && astro.commissionRate !== null ? (
                                            <div className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 px-3 py-1 rounded-full text-xs font-bold border border-emerald-500/20">
                                                <Percent size={12} /> Platform takes {astro.commissionRate}%
                                            </div>
                                        ) : (
                                            <div className="inline-flex items-center gap-1.5 bg-slate-800 text-slate-400 px-3 py-1 rounded-full text-xs border border-slate-700">
                                                Global Default
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-5 text-right">
                                        <button
                                            onClick={() => {
                                                setEditingAstro(astro);
                                                setEditForm({
                                                    commissionRate: astro.commissionRate !== undefined ? astro.commissionRate : '',
                                                    fakeFollowers: astro.fakeFollowers || 0,
                                                    badgeText: astro.badgeText || '',
                                                    features: astro.features || { chatEnabled: true, voiceEnabled: true, videoEnabled: true },
                                                    tdsPercentage: astro.userId?.tdsPercentage !== undefined ? astro.userId.tdsPercentage : 10,
                                                    pgPercentage: astro.userId?.pgPercentage !== undefined ? astro.userId.pgPercentage : 2.5,
                                                    chatPerMinute: astro.charges?.chatPerMinute !== undefined ? String(astro.charges.chatPerMinute) : '',
                                                    callPerMinute: astro.charges?.callPerMinute !== undefined ? String(astro.charges.callPerMinute) : '',
                                                    videoPerMinute: astro.charges?.videoPerMinute !== undefined ? String(astro.charges.videoPerMinute) : '',
                                                    originalChatPerMinute: astro.charges?.originalChatPerMinute > 0 ? String(astro.charges.originalChatPerMinute) : '',
                                                    originalCallPerMinute: astro.charges?.originalCallPerMinute > 0 ? String(astro.charges.originalCallPerMinute) : '',
                                                    originalVideoPerMinute: astro.charges?.originalVideoPerMinute > 0 ? String(astro.charges.originalVideoPerMinute) : ''
                                                });
                                            }}
                                            className="inline-flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition text-sm font-medium border border-slate-700"
                                        >
                                            <Edit size={16} /> Settings
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Editing Modal */}
            {editingAstro && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className="bg-slate-900 border border-slate-700 p-6 rounded-3xl shadow-2xl w-full max-w-md relative flex flex-col max-h-[85vh] overflow-hidden">
                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500 to-teal-500"></div>
                        <button
                            onClick={() => setEditingAstro(null)}
                            className="absolute top-5 right-5 text-slate-500 hover:text-white transition z-10"
                        >
                            <X size={20} />
                        </button>

                        <div className="shrink-0 mb-4">
                            <h3 className="text-xl font-bold text-white mb-1 pr-6">{editingAstro.displayName || editingAstro.name}</h3>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-2">
                                {editingAstro.userId?.name && (
                                    <span>Original: <strong className="text-slate-300">{editingAstro.userId.name}</strong></span>
                                )}
                                {(() => {
                                    const loginInfo = formatLastLogin(editingAstro.lastLogin || editingAstro.userId?.lastLogin);
                                    return (
                                        <span className="inline-flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-[11px] text-cyan-300" title={loginInfo.full}>
                                            <LogIn size={11} className="text-cyan-400" />
                                            Last Login: {loginInfo.formatted} {loginInfo.relative && `(${loginInfo.relative})`}
                                        </span>
                                    );
                                })()}
                            </div>
                            <p className="text-slate-400 text-xs">Override the Global Platform Fee specifically for this Astrologer.</p>
                        </div>

                        <div className="space-y-4 overflow-y-auto pr-2 -mr-2 flex-1 styled-scrollbar">

                            <div>
                                <label className="block text-xs font-bold text-slate-300 mb-1.5">Platform Cut Override (%)</label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        max="100" min="0" step="1"
                                        value={editForm.commissionRate}
                                        onChange={(e) => setEditForm({ ...editForm, commissionRate: e.target.value })}
                                        className="w-full bg-slate-950 border border-slate-800 text-white p-2.5 pl-10 rounded-xl focus:ring-2 focus:ring-emerald-500/50 text-base font-bold"
                                        placeholder="Globally Fallbacks if empty..."
                                    />
                                    <Percent className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                                </div>
                                <p className="text-[10px] text-slate-500 mt-1 leading-tight">
                                    This forces the Billing Engine to deduct precisely this percentage per transaction for this astrologer, ignoring the global `/mobile-admin/pricing` rules.
                                </p>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-300 mb-1.5">TDS Deductions (%)</label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            max="100" min="0" step="0.1"
                                            value={editForm.tdsPercentage}
                                            onChange={(e) => setEditForm({ ...editForm, tdsPercentage: e.target.value })}
                                            className="w-full bg-slate-950 border border-slate-800 text-white p-2.5 pl-10 rounded-xl focus:ring-2 focus:ring-emerald-500/50 text-base font-bold"
                                            placeholder="10"
                                        />
                                        <Percent className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                                    </div>
                                    <p className="text-[10px] text-slate-500 mt-1 leading-tight">Statutory TDS off Payout</p>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-300 mb-1.5">PG Charges (%)</label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            max="100" min="0" step="0.1"
                                            value={editForm.pgPercentage}
                                            onChange={(e) => setEditForm({ ...editForm, pgPercentage: e.target.value })}
                                            className="w-full bg-slate-950 border border-slate-800 text-white p-2.5 pl-10 rounded-xl focus:ring-2 focus:ring-emerald-500/50 text-base font-bold"
                                            placeholder="2.5"
                                        />
                                        <Percent className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                                    </div>
                                    <p className="text-[10px] text-slate-500 mt-1 leading-tight">Gateway fees off Payout</p>
                                </div>
                            </div>

                            <div className="space-y-3 border-t border-slate-800 pt-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-300 mb-1.5">Active Prices (₹/min — Min ₹15)</label>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <span className="block text-[10px] text-blue-400 mb-1">Chat</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={editForm.chatPerMinute}
                                                onChange={(e) => setEditForm({ ...editForm, chatPerMinute: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-800 text-white p-2 rounded-xl focus:ring-2 focus:ring-blue-500/50 text-sm font-bold"
                                                placeholder="Min 15"
                                            />
                                        </div>
                                        <div>
                                            <span className="block text-[10px] text-emerald-400 mb-1">Call</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={editForm.callPerMinute}
                                                onChange={(e) => setEditForm({ ...editForm, callPerMinute: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-800 text-white p-2 rounded-xl focus:ring-2 focus:ring-emerald-500/50 text-sm font-bold"
                                                placeholder="Min 15"
                                            />
                                        </div>
                                        <div>
                                            <span className="block text-[10px] text-purple-400 mb-1">Video</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={editForm.videoPerMinute}
                                                onChange={(e) => setEditForm({ ...editForm, videoPerMinute: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-800 text-white p-2 rounded-xl focus:ring-2 focus:ring-purple-500/50 text-sm font-bold"
                                                placeholder="Min 15"
                                            />
                                        </div>
                                    </div>
                                    <p className="text-[10px] text-slate-500 mt-1 leading-tight">
                                        Syncs directly with the astrologer profile &amp; billing charges.
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-300 mb-1.5">Strikethrough Discount Prices (₹/min)</label>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <span className="block text-[10px] text-slate-400 mb-1">Chat (₹{parseFloat(editForm.chatPerMinute) || 0})</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={editForm.originalChatPerMinute}
                                                onChange={(e) => setEditForm({ ...editForm, originalChatPerMinute: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-800 text-white p-2 rounded-xl focus:ring-2 focus:ring-blue-500/50 text-sm font-bold"
                                                placeholder="e.g. 32"
                                            />
                                        </div>
                                        <div>
                                            <span className="block text-[10px] text-slate-400 mb-1">Call (₹{parseFloat(editForm.callPerMinute) || 0})</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={editForm.originalCallPerMinute}
                                                onChange={(e) => setEditForm({ ...editForm, originalCallPerMinute: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-800 text-white p-2 rounded-xl focus:ring-2 focus:ring-emerald-500/50 text-sm font-bold"
                                                placeholder="e.g. 32"
                                            />
                                        </div>
                                        <div>
                                            <span className="block text-[10px] text-slate-400 mb-1">Video (₹{parseFloat(editForm.videoPerMinute) || 0})</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={editForm.originalVideoPerMinute}
                                                onChange={(e) => setEditForm({ ...editForm, originalVideoPerMinute: e.target.value })}
                                                className="w-full bg-slate-950 border border-slate-800 text-white p-2 rounded-xl focus:ring-2 focus:ring-purple-500/50 text-sm font-bold"
                                                placeholder="e.g. 40"
                                            />
                                        </div>
                                    </div>
                                    {(() => {
                                        const c = parseFloat(editForm.chatPerMinute) || 0;
                                        const oc = parseFloat(editForm.originalChatPerMinute) || 0;
                                        const a = parseFloat(editForm.callPerMinute) || 0;
                                        const oa = parseFloat(editForm.originalCallPerMinute) || 0;
                                        const v = parseFloat(editForm.videoPerMinute) || 0;
                                        const ov = parseFloat(editForm.originalVideoPerMinute) || 0;
                                        const hasAny = (oc > c && c > 0) || (oa > a && a > 0) || (ov > v && v > 0);
                                        if (!hasAny) {
                                            return (
                                                <p className="text-[10px] text-slate-500 mt-1 leading-tight">
                                                    Optional original/MRP price shown crossed out when higher than the active charge.
                                                </p>
                                            );
                                        }
                                        return (
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px]">
                                                <span className="text-slate-400 font-medium">Preview:</span>
                                                {oc > c && c > 0 && (
                                                    <span><span className="text-blue-400 mr-1">Chat</span><span className="line-through text-slate-500 mr-1">₹{oc}</span><span className="text-white font-bold">₹{c}/min</span></span>
                                                )}
                                                {oa > a && a > 0 && (
                                                    <span><span className="text-emerald-400 mr-1">Call</span><span className="line-through text-slate-500 mr-1">₹{oa}</span><span className="text-white font-bold">₹{a}/min</span></span>
                                                )}
                                                {ov > v && v > 0 && (
                                                    <span><span className="text-purple-400 mr-1">Video</span><span className="line-through text-slate-500 mr-1">₹{ov}</span><span className="text-white font-bold">₹{v}/min</span></span>
                                                )}
                                            </div>
                                        );
                                    })()}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-300 mb-1.5">Fake Followers Boost</label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        min="0" step="1"
                                        value={editForm.fakeFollowers}
                                        onChange={(e) => setEditForm({ ...editForm, fakeFollowers: e.target.value })}
                                        className="w-full bg-slate-950 border border-slate-800 text-white p-2.5 pl-10 rounded-xl focus:ring-2 focus:ring-rose-500/50 text-base font-bold"
                                        placeholder="Add followers..."
                                    />
                                    <Heart className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 fill-slate-500" size={16} />
                                </div>
                                <p className="text-[10px] text-slate-500 mt-1 leading-tight">
                                    This number will be added to the astrologer's real follower count.
                                </p>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-300 mb-1.5">Badge Text (Optional)</label>
                                <div className="relative">
                                    <input
                                        type="text"
                                        value={editForm.badgeText || ''}
                                        onChange={(e) => setEditForm({ ...editForm, badgeText: e.target.value })}
                                        className="w-full bg-slate-950 border border-slate-800 text-white p-2.5 rounded-xl focus:ring-2 focus:ring-amber-500/50 text-base font-bold"
                                        placeholder="e.g. Celebrity"
                                    />
                                </div>
                                <p className="text-[10px] text-slate-500 mt-1 leading-tight">
                                    Adds a diagonal sash badge to the astrologer card on explore.
                                </p>
                            </div>

                            <div className="mt-4 border-t border-slate-800 pt-4">
                                <h4 className="text-xs font-bold text-slate-300 mb-3">Module Permissions</h4>
                                <div className="space-y-2">
                                    {['chat', 'voice', 'video'].map(mod => {
                                        const globalEnabled = appConfig?.features?.[`${mod}Enabled`] !== false;
                                        return (
                                            <div key={mod} className={`flex items-center justify-between p-2.5 rounded-xl border border-slate-800 ${globalEnabled ? 'bg-slate-800/50' : 'bg-slate-900 opacity-50'}`}>
                                                <div>
                                                    <span className="font-bold text-slate-200 capitalize text-sm">{mod}</span>
                                                    {!globalEnabled && <p className="text-[9px] text-red-400 font-bold uppercase tracking-wider mt-0.5">Disabled Globally</p>}
                                                </div>
                                                <label className="relative inline-flex items-center cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        checked={editForm.features?.[`${mod}Enabled`] ?? true}
                                                        disabled={!globalEnabled}
                                                        onChange={(e) => setEditForm({
                                                            ...editForm,
                                                            features: { ...editForm.features, [`${mod}Enabled`]: e.target.checked }
                                                        })}
                                                    />
                                                    <div className={`w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all ${globalEnabled ? 'peer-checked:bg-emerald-500' : 'peer-checked:bg-slate-500 cursor-not-allowed'}`}></div>
                                                </label>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        <div className="flex justify-end gap-3 pt-4 border-t border-slate-800 mt-4 shrink-0">
                            <button
                                onClick={() => setEditingAstro(null)}
                                className="px-5 py-2.5 text-slate-300 font-medium hover:text-white transition"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleSave}
                                disabled={saving || editForm.commissionRate === ''}
                                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-2.5 rounded-xl font-bold transition disabled:opacity-50 shadow-lg shadow-emerald-500/20"
                            >
                                {saving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                                Deploy Logic
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Stats / Performance Modal */}
            {viewingStatsAstro && (
                <AstroStatsModal
                    astro={viewingStatsAstro}
                    onClose={() => setViewingStatsAstro(null)}
                />
            )}
        </div>
    );
}

function AstroStatsModal({ astro, onClose }) {
    const [activeTab, setActiveTab] = useState('sessions'); // 'sessions' or 'reviews'
    const [sessions, setSessions] = useState([]);
    const [dailyStats, setDailyStats] = useState([]);
    const [reviews, setReviews] = useState([]);
    const [loading, setLoading] = useState(true);
    const [deleting, setDeleting] = useState(false);
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [endedByFilter, setEndedByFilter] = useState("all");
    const [typeFilter, setTypeFilter] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [newReview, setNewReview] = useState({ reviewerName: '', rating: 5, comment: '', reviewerGender: 'Female' });
    const [addingReview, setAddingReview] = useState(false);

    const [selectedChatSession, setSelectedChatSession] = useState(null);
    const [chatMessages, setChatMessages] = useState([]);
    const [chatLoading, setChatLoading] = useState(false);

    const openChatHistory = async (roomId) => {
        setSelectedChatSession(roomId);
        setChatLoading(true);
        try {
            const res = await API.get(`/chat/session/${roomId}/messages`);
            if (res.data?.success) {
                setChatMessages(res.data.messages || []);
            }
        } catch (error) {
            toast.error("Failed to load chat history");
        } finally {
            setChatLoading(false);
        }
    };

    useEffect(() => {
        if (activeTab === 'sessions') {
            fetchSessions();
            fetchDailyStats();
        } else if (activeTab === 'reviews') {
            fetchReviews();
        }
    }, [astro, activeTab]);

    const fetchDailyStats = async () => {
        try {
            const res = await API.get(`/activity/reports/admin?astrologerId=${astro._id}`);
            if (res.data.success) {
                setDailyStats(res.data.data || []);
            }
        } catch (error) {
            console.error("Failed to fetch daily stats", error);
        }
    };

    const fetchSessions = async () => {
        try {
            const res = await API.get(`/chat/admin/astrologer/${astro._id}/sessions`);
            if (res.data.success) {
                setSessions(res.data.sessions || []);
            }
        } catch (error) {
            console.error(error);
            toast.error("Failed to fetch session history");
        } finally {
            setLoading(false);
        }
    };

    const fetchReviews = async () => {
        setLoading(true);
        try {
            const res = await API.get(`/reviews/astrologer/${astro._id}`);
            if (res.data.success) {
                setReviews(res.data.data || []);
            }
        } catch (error) {
            console.error(error);
            toast.error("Failed to fetch reviews");
        } finally {
            setLoading(false);
        }
    };

    const handleAddReview = async (e) => {
        e.preventDefault();
        if (!newReview.reviewerName || !newReview.comment) {
            return toast.error("Name and comment are required");
        }
        setAddingReview(true);
        try {
            const res = await API.post('/reviews/admin', {
                astrologerId: astro._id,
                ...newReview,
                reviewerGender: newReview.reviewerGender || 'Female'
            });
            if (res.data.success) {
                toast.success("Review added successfully");
                setNewReview({ reviewerName: '', rating: 5, comment: '', reviewerGender: 'Female' });
                fetchReviews();
            }
        } catch (err) {
            toast.error("Failed to add review");
        } finally {
            setAddingReview(false);
        }
    };

    const handleDeleteReview = async (reviewId) => {
        if (!confirm('Delete this review?')) return;
        try {
            const res = await API.delete(`/reviews/${reviewId}`);
            if (res.data.success) {
                toast.success("Review deleted");
                fetchReviews();
            }
        } catch (err) {
            toast.error("Failed to delete review");
        }
    };

    const handleDeleteOld = async () => {
        if (!confirm('Are you sure you want to delete chat sessions and messages older than 3 months? This is irreversible.')) return;
        setDeleting(true);
        try {
            const threeMonthsAgo = new Date();
            threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

            const res = await API.delete('/chat/admin/delete-old', {
                data: { beforeDate: threeMonthsAgo.toISOString() }
            });
            if (res.data.success) {
                toast.success(res.data.message);
                fetchSessions();
            }
        } catch (error) {
            console.error(error);
            toast.error("Failed to delete old data");
        } finally {
            setDeleting(false);
        }
    };

    const getLocalDateString = (dateInput) => {
        const d = new Date(dateInput);
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const filteredSessions = sessions.filter(s => {
        const sessionDate = getLocalDateString(s.createdAt);
        if (fromDate && sessionDate < fromDate) return false;
        if (toDate && sessionDate > toDate) return false;
        if (endedByFilter !== "all" && s.endedBy !== endedByFilter) {
            // handle case where endedBy is null/undefined but filter is system or something else
            if (!s.endedBy && endedByFilter !== 'system' && endedByFilter !== 'unknown') return false;
            if (s.endedBy && s.endedBy !== endedByFilter) return false;
        }
        if (typeFilter !== "all" && (s.sessionType || 'chat') !== typeFilter) return false;
        
        if (searchQuery) {
            const userName = s.userId?.name || s.userId?.displayName || 'Unknown User';
            const sessionId = s._id || '';
            const searchLower = searchQuery.toLowerCase();
            if (!userName.toLowerCase().includes(searchLower) && !sessionId.toLowerCase().includes(searchLower)) return false;
        }

        return true;
    });

    const attendedCount = filteredSessions.filter(s => s.status === 'completed' || s.status === 'terminated').length;
    const missedCount = filteredSessions.filter(s => s.status === 'missed' || (s.status === 'initiated' && (!s.totalDuration || s.totalDuration === 0))).length;
    const endedByAstroCount = filteredSessions.filter(s => s.endedBy === 'astrologer').length;
    const endedByUserCount = filteredSessions.filter(s => s.endedBy === 'user').length;
    const endedBySystemCount = filteredSessions.filter(s => s.endedBy === 'system' || !s.endedBy).length;

    const totalPlatformShare = filteredSessions.reduce((acc, curr) => acc + (curr.platformShare || 0), 0);
    const totalAstroShare = filteredSessions.reduce((acc, curr) => acc + (curr.astrologerShare || 0), 0);
    const totalEarned = filteredSessions.reduce((acc, curr) => acc + (curr.totalAmountDeducted || 0), 0);

    const totalDurationSeconds = filteredSessions.reduce((acc, curr) => acc + (curr.totalDuration || 0), 0);
    const m = Math.floor(totalDurationSeconds / 60);
    const s = totalDurationSeconds % 60;
    const totalDurationStr = `${m}m ${s}s`;

    const filteredDailyStats = dailyStats.filter(stat => {
        const statDate = getLocalDateString(stat.date);
        if (fromDate && statDate < fromDate) return false;
        if (toDate && statDate > toDate) return false;
        return true;
    });

    const totalOnlineDurationMinutes = filteredDailyStats.reduce((acc, curr) => acc + (curr.onlineDurationMinutes || 0), 0);
    const totalOnlineDurationSeconds = filteredDailyStats.reduce((acc, curr) => acc + (curr.onlineDurationSeconds || 0), 0);
    const totalOnlineTimeMinutes = totalOnlineDurationMinutes + Math.floor(totalOnlineDurationSeconds / 60);
    const rawTotalOnlineTimeSeconds = totalOnlineTimeMinutes * 60 + (totalOnlineDurationSeconds % 60);
    
    const chatDurationSec = filteredSessions.filter(s => s.sessionType === 'chat').reduce((acc, s) => acc + (s.totalDuration || 0), 0);
    const callDurationSec = filteredSessions.filter(s => s.sessionType === 'audio' || s.sessionType === 'voice').reduce((acc, s) => acc + (s.totalDuration || 0), 0);
    const videoDurationSec = filteredSessions.filter(s => s.sessionType === 'video').reduce((acc, s) => acc + (s.totalDuration || 0), 0);
    
    // Ensure that online time is at least equal to the total time spent taking sessions
    const totalSessionSeconds = chatDurationSec + callDurationSec + videoDurationSec;
    const effectiveOnlineSeconds = Math.max(rawTotalOnlineTimeSeconds, totalSessionSeconds);

    const totalOnlineTimeHours = Math.floor(effectiveOnlineSeconds / 3600);
    const totalOnlineTimeRemainderMinutes = Math.floor((effectiveOnlineSeconds % 3600) / 60);
    const onlineDurationStr = `${totalOnlineTimeHours}h ${totalOnlineTimeRemainderMinutes}m`;
    
    const formatSecs = (sec) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
    };

    const chatStr = formatSecs(chatDurationSec);
    const callStr = formatSecs(callDurationSec);
    const videoStr = formatSecs(videoDurationSec);

    const formatDate = (dateString) => {
        const options = { day: 'numeric', month: 'short', year: 'numeric' };
        return new Date(dateString).toLocaleDateString('en-GB', options);
    };

    const formatTime = (dateString) => {
        if (!dateString) return '-';
        const options = { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true };
        return new Date(dateString).toLocaleTimeString('en-IN', options);
    };

    const handleExport = () => {
        const headers = ["Date", "Start Time", "Session ID", "User", "Type", "Status", "Ended By", "Astrologer Reason", "Session Duration (s)", "Rate", "Astrologer Share %", "Astrologer Share", "Total Deducted"];
        const rows = filteredSessions.map(s => {
            const sharePercentage = s.totalAmountDeducted > 0 
                ? ((s.astrologerShare / s.totalAmountDeducted) * 100).toFixed(0) + '%' 
                : '0%';
            
            return [
                formatDate(s.createdAt),
                formatTime(s.startTime || s.createdAt),
                s._id || '-',
                s.userId?.name || 'Unknown',
                s.sessionType || 'chat',
                s.status,
                s.endedBy || 'system',
                s.astrologerEndReason ? `"${s.astrologerEndReason}"` : '',
                s.totalDuration || 0,
                s.pricePerMinute || 0,
                sharePercentage,
                s.astrologerShare || 0,
                s.totalAmountDeducted || 0
            ];
        });

        // Add Summary Stats at the bottom
        rows.push([]);
        rows.push(["--- SUMMARY STATS ---"]);
        rows.push(["Total Sessions:", filteredSessions.length]);
        rows.push(["Online Time:", onlineDurationStr]);
        rows.push(["Chat Duration:", chatStr]);
        rows.push(["Call Duration:", callStr]);
        rows.push(["Video Duration:", videoStr]);
        rows.push(["Platform Share:", totalPlatformShare.toFixed(2)]);
        rows.push(["Astrologer Share:", totalAstroShare.toFixed(2)]);
        rows.push(["Total Earned:", totalEarned.toFixed(2)]);

        // Add Day-wise Online Time at the bottom
        if (filteredDailyStats.length > 0) {
            rows.push([]);
            rows.push(["--- DAY-WISE ONLINE TIME ---"]);
            rows.push(["Date", "Time Online"]);

            filteredDailyStats.forEach(stat => {
                const totalMins = (stat.onlineDurationMinutes || 0) + Math.floor((stat.onlineDurationSeconds || 0) / 60);
                const h = Math.floor(totalMins / 60);
                const m = totalMins % 60;
                rows.push([formatDate(stat.date), `${h}h ${m}m`]);
            });
        }

        const csvContent = "data:text/csv;charset=utf-8,"
            + headers.join(",") + "\n"
            + rows.map(e => e.join(",")).join("\n");
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        
        const astroName = astro.displayName || astro.name || astro.userId?.name || 'Astrologer';
        const safeName = astroName.replace(/[^a-zA-Z0-9]/g, '_');
        link.setAttribute("download", `sessions_${safeName}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500"></div>
                <button
                    onClick={onClose}
                    className="absolute top-6 right-6 text-slate-500 hover:text-white transition"
                >
                    <X size={24} />
                </button>

                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                    <div>
                        <div className="flex items-baseline gap-3 mb-1">
                            <h3 className="text-2xl font-bold text-white">{astro.displayName || astro.name}</h3>
                            {astro.userId?.name && (
                                <span className="text-xs text-slate-400">
                                    (Original: <strong className="text-slate-300">{astro.userId.name}</strong>)
                                </span>
                            )}
                            {activeTab === 'sessions' && (
                                <p className="text-slate-500 text-xs hidden sm:inline-block">Showing session data for the last 3 months.</p>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
                            {astro.userId?.phone && (
                                <span className="inline-flex items-center gap-1 text-slate-300 bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/60">
                                    <Phone size={11} className="text-emerald-400" /> {astro.userId.phone}
                                </span>
                            )}
                            {astro.userId?.email && (
                                <span className="inline-flex items-center gap-1 text-slate-300 bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/60">
                                    <Mail size={11} className="text-blue-400" /> {astro.userId.email}
                                </span>
                            )}
                            {(() => {
                                const loginInfo = formatLastLogin(astro.lastLogin || astro.userId?.lastLogin);
                                return (
                                    <span 
                                        className="inline-flex items-center gap-1.5 bg-cyan-950/40 border border-cyan-800/50 text-cyan-300 px-2.5 py-0.5 rounded-full font-medium"
                                        title={loginInfo.full ? `Last Login: ${loginInfo.full}` : 'No login history found'}
                                    >
                                        <LogIn size={11} className="text-cyan-400" />
                                        <span>Last Login:</span>
                                        <strong className={loginInfo.hasLogin ? "text-cyan-200" : "text-slate-400"}>{loginInfo.formatted}</strong>
                                        {loginInfo.relative && <span className="text-[10px] text-cyan-400 font-mono">({loginInfo.relative})</span>}
                                    </span>
                                );
                            })()}
                            {(() => {
                                const onlineInfo = formatLastLogin(astro.lastOnlineAt || astro.userId?.lastOnlineAt);
                                return onlineInfo.hasLogin ? (
                                    <span 
                                        className="inline-flex items-center gap-1.5 bg-slate-800 border border-slate-700 text-slate-300 px-2.5 py-0.5 rounded-full"
                                        title={`Last Online: ${onlineInfo.full}`}
                                    >
                                        <Clock size={11} className="text-amber-400" />
                                        <span>Last Online:</span>
                                        <strong className="text-amber-300">{onlineInfo.relative}</strong>
                                    </span>
                                ) : null;
                            })()}
                        </div>
                    </div>
                    <div className="flex bg-slate-800 rounded-lg p-1 gap-1 shrink-0">
                        <button
                            onClick={() => setActiveTab('sessions')}
                            className={`px-4 py-1.5 rounded-md text-sm font-bold transition ${activeTab === 'sessions' ? 'bg-emerald-500 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                        >
                            Sessions
                        </button>
                        <button
                            onClick={() => setActiveTab('reviews')}
                            className={`px-4 py-1.5 rounded-md text-sm font-bold transition ${activeTab === 'reviews' ? 'bg-blue-500 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                        >
                            Reviews
                        </button>
                    </div>
                </div>

                {activeTab === 'sessions' && (
                    <>
                        <div className="flex justify-end items-center mb-6">
                            <div className="flex items-center gap-2 bg-slate-800/50 p-2 rounded-lg border border-slate-700">
                                <label className="text-xs font-bold text-slate-400 uppercase">From:</label>
                                <input
                                    type="date"
                                    value={fromDate}
                                    onChange={(e) => setFromDate(e.target.value)}
                                    className="bg-slate-900 border border-slate-700 text-white text-sm rounded px-2 py-1 focus:outline-none focus:border-emerald-500"
                                />
                                <label className="text-xs font-bold text-slate-400 uppercase ml-2">To:</label>
                                <input
                                    type="date"
                                    value={toDate}
                                    onChange={(e) => setToDate(e.target.value)}
                                    className="bg-slate-900 border border-slate-700 text-white text-sm rounded px-2 py-1 focus:outline-none focus:border-emerald-500"
                                />
                                <label className="text-xs font-bold text-slate-400 uppercase ml-2">Type:</label>
                                <select
                                    value={typeFilter}
                                    onChange={(e) => setTypeFilter(e.target.value)}
                                    className="bg-slate-900 border border-slate-700 text-white text-sm rounded px-2 py-1 focus:outline-none focus:border-emerald-500"
                                >
                                    <option value="all">All</option>
                                    <option value="chat">Chat</option>
                                    <option value="audio">Audio</option>
                                    <option value="video">Video</option>
                                </select>
                                <label className="text-xs font-bold text-slate-400 uppercase ml-2">Ended By:</label>
                                <select
                                    value={endedByFilter}
                                    onChange={(e) => setEndedByFilter(e.target.value)}
                                    className="bg-slate-900 border border-slate-700 text-white text-sm rounded px-2 py-1 focus:outline-none focus:border-emerald-500"
                                >
                                    <option value="all">All</option>
                                    <option value="user">User</option>
                                    <option value="astrologer">Astrologer</option>
                                    <option value="system">System</option>
                                </select>
                                <label className="text-xs font-bold text-slate-400 uppercase ml-2">Search:</label>
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="User or Session ID..."
                                    className="bg-slate-900 border border-slate-700 text-white text-sm rounded px-2 py-1 focus:outline-none focus:border-emerald-500 w-40"
                                />
                                {(fromDate || toDate || endedByFilter !== 'all' || typeFilter !== 'all' || searchQuery) && (
                                    <button onClick={() => { setFromDate(""); setToDate(""); setEndedByFilter("all"); setTypeFilter("all"); setSearchQuery(""); }} className="text-xs text-rose-400 hover:text-rose-300 px-2 font-bold">Clear</button>
                                )}
                                <button onClick={handleExport} className="ml-4 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition">
                                    Export CSV
                                </button>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-3 mb-6 shrink-0 w-full overflow-x-auto pb-2 styled-scrollbar">
                            <div className="flex-1 min-w-[120px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Online Time</p>
                                <p className="text-lg font-bold text-violet-400 mt-1 truncate">{onlineDurationStr}</p>
                            </div>
                            <div className="flex-1 min-w-[90px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Sessions</p>
                                <p className="text-lg font-bold text-white mt-1">{filteredSessions.length}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Chat Time</p>
                                <p className="text-sm font-bold text-blue-400 mt-1">{chatStr}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Call Time</p>
                                <p className="text-sm font-bold text-amber-400 mt-1">{callStr}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Video Time</p>
                                <p className="text-sm font-bold text-pink-400 mt-1">{videoStr}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Total Dur</p>
                                <p className="text-sm font-bold text-slate-300 mt-1">{totalDurationStr}</p>
                            </div>
                            <div className="flex-1 min-w-[90px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Ended Astrologer</p>
                                <p className="text-lg font-bold text-sky-400 mt-1">{endedByAstroCount}</p>
                            </div>
                            <div className="flex-1 min-w-[90px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Ended User</p>
                                <p className="text-lg font-bold text-emerald-400 mt-1">{endedByUserCount}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Missed/Sys</p>
                                <p className="text-lg font-bold text-rose-400 mt-1">{missedCount + endedBySystemCount}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Platform</p>
                                <p className="text-sm font-bold text-amber-400 mt-1">₹{totalPlatformShare.toFixed(2)}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-slate-800/50 border border-slate-700 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Astrologer Share</p>
                                <p className="text-sm font-bold text-sky-400 mt-1">₹{totalAstroShare.toFixed(2)}</p>
                            </div>
                            <div className="flex-1 min-w-[100px] bg-emerald-900/30 border border-emerald-500/30 p-3 rounded-xl flex flex-col justify-between">
                                <p className="text-[10px] font-bold text-emerald-400 uppercase">Earned</p>
                                <p className="text-sm font-bold text-emerald-400 mt-1">₹{totalEarned.toFixed(2)}</p>
                            </div>
                        </div>

                        <div className="flex-1 overflow-auto bg-slate-950 border border-slate-800 rounded-xl">
                            {loading ? (
                                <div className="p-8 text-center text-slate-500 flex items-center justify-center gap-2">
                                    <Loader2 className="animate-spin" /> Fetching records...
                                </div>
                            ) : sessions.length === 0 ? (
                                <div className="p-8 text-center text-slate-500">No sessions found in the last 3 months.</div>
                            ) : (
                                <table className="w-full text-left border-collapse text-sm">
                                    <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 shadow-sm">
                                        <tr>
                                            <th className="p-4 font-medium text-slate-400">Date</th>
                                            <th className="p-4 font-medium text-slate-400">User</th>
                                            <th className="p-4 font-medium text-slate-400">Type</th>
                                            <th className="p-4 font-medium text-slate-400">Status</th>
                                            <th className="p-4 font-medium text-slate-400">Ended By</th>
                                            <th className="p-4 font-medium text-slate-400">Reason</th>
                                            <th className="p-4 font-medium text-slate-400 text-right">Duration</th>
                                            <th className="p-4 font-medium text-slate-400 text-right">Rate (/min)</th>
                                            <th className="p-4 font-medium text-slate-400 text-right">Astro Share</th>
                                            <th className="p-4 font-medium text-slate-400 text-right">Total Earnings</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/50">
                                        {filteredSessions.map(s => (
                                            <tr 
                                                key={s._id} 
                                                className={`hover:bg-slate-800/30 transition text-slate-300 ${(!s.sessionType || s.sessionType === 'chat') ? 'cursor-pointer' : ''}`} 
                                                onClick={() => {
                                                    if (!s.sessionType || s.sessionType === 'chat') {
                                                        openChatHistory(s.roomId);
                                                    }
                                                }}
                                            >
                                                <td className="p-4 whitespace-nowrap">{formatDate(s.createdAt)}</td>
                                                <td className="p-4 font-medium">{s.userId?.name || 'Unknown User'}</td>
                                                <td className="p-4">
                                                    <div className="text-xs font-bold uppercase tracking-wider text-blue-400">{s.sessionType || 'chat'}</div>
                                                    <div 
                                                        className="text-[10px] text-slate-500 font-mono mt-0.5 cursor-pointer hover:text-slate-300 transition" 
                                                        title="Click to copy full ID"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            navigator.clipboard.writeText(s._id);
                                                            toast.success("Session ID copied!");
                                                        }}
                                                    >
                                                        ID: {s._id ? s._id.substring(0, 8) + '...' : '-'}
                                                    </div>
                                                </td>
                                                <td className="p-4">
                                                    <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${s.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                                                        s.status === 'missed' || (s.status === 'initiated' && (!s.totalDuration || s.totalDuration === 0)) ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' :
                                                            'bg-slate-700 text-slate-300'
                                                        }`}>
                                                        {(s.status === 'initiated' && (!s.totalDuration || s.totalDuration === 0)) ? 'MISSED' : s.status}
                                                    </span>
                                                </td>
                                                <td className="p-4 text-xs font-bold uppercase tracking-wider">
                                                    {s.endedBy === 'user' ? (
                                                        <span className="text-emerald-400">User</span>
                                                    ) : s.endedBy === 'astrologer' ? (
                                                        <span className="text-sky-400">Astrologer</span>
                                                    ) : s.endedBy === 'admin' ? (
                                                        <span className="text-purple-400">Admin</span>
                                                    ) : (
                                                        <span className="text-slate-500">System</span>
                                                    )}
                                                </td>
                                                <td className="p-4 text-xs text-slate-400 max-w-[150px] truncate" title={s.astrologerEndReason || ''}>
                                                    {s.astrologerEndReason || '-'}
                                                </td>
                                                <td className="p-4 text-right font-mono">
                                                    {s.totalDuration ? `${Math.floor(s.totalDuration / 60)}m ${s.totalDuration % 60}s` : '0m 0s'}
                                                </td>
                                                <td className="p-4 text-right font-bold text-slate-400">
                                                    ₹{s.pricePerMinute || 0}
                                                </td>
                                                <td className="p-4 text-right font-bold text-sky-400/80">
                                                    ₹{(s.astrologerShare || 0).toFixed(2)}
                                                </td>
                                                <td className="p-4 text-right font-bold text-emerald-400">
                                                    ₹{(s.totalAmountDeducted || 0).toFixed(2)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        <div className="mt-6 flex justify-between items-center shrink-0 border-t border-slate-800 pt-6">
                            <button
                                onClick={handleDeleteOld}
                                disabled={deleting}
                                className="px-4 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 rounded-lg text-sm font-bold transition flex items-center gap-2"
                            >
                                {deleting ? <Loader2 className="animate-spin" size={16} /> : null}
                                Delete Data Older Than 3 Months
                            </button>
                        </div>
                    </>
                )}

                {activeTab === 'reviews' && (
                    <div className="flex gap-6 h-full min-h-[400px]">
                        <div className="w-1/3 border-r border-slate-800 pr-6">
                            <h4 className="text-white font-bold mb-4">Add Manual Review</h4>
                            <form onSubmit={handleAddReview} className="space-y-4">
                                <div>
                                    <label className="text-xs font-bold text-slate-400 uppercase">Reviewer Name</label>
                                    <input
                                        type="text"
                                        value={newReview.reviewerName}
                                        onChange={e => setNewReview({ ...newReview, reviewerName: e.target.value })}
                                        className="w-full bg-slate-900 border border-slate-700 text-white rounded p-2 mt-1 focus:border-blue-500 outline-none"
                                        placeholder="E.g. Priya S."
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-400 uppercase">Reviewer Gender</label>
                                    <select
                                        value={newReview.reviewerGender}
                                        onChange={e => setNewReview({ ...newReview, reviewerGender: e.target.value })}
                                        className="w-full bg-slate-900 border border-slate-700 text-white rounded p-2 mt-1 focus:border-blue-500 outline-none"
                                    >
                                        <option value="Female">Female</option>
                                        <option value="Male">Male</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-400 uppercase">Rating (1-5)</label>
                                    <input
                                        type="number" min="1" max="5"
                                        value={newReview.rating}
                                        onChange={e => setNewReview({ ...newReview, rating: Number(e.target.value) })}
                                        className="w-full bg-slate-900 border border-slate-700 text-white rounded p-2 mt-1 focus:border-blue-500 outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-400 uppercase">Comment</label>
                                    <textarea
                                        value={newReview.comment}
                                        onChange={e => setNewReview({ ...newReview, comment: e.target.value })}
                                        className="w-full bg-slate-900 border border-slate-700 text-white rounded p-2 mt-1 focus:border-blue-500 outline-none"
                                        rows="3"
                                        placeholder="Write review text here..."
                                    ></textarea>
                                </div>
                                <button
                                    type="submit"
                                    disabled={addingReview}
                                    className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 rounded transition flex items-center justify-center gap-2"
                                >
                                    {addingReview && <Loader2 className="animate-spin" size={16} />}
                                    Add Review
                                </button>
                            </form>
                        </div>
                        <div className="w-2/3 flex flex-col">
                            <h4 className="text-white font-bold mb-4 flex justify-between">
                                Existing Reviews
                                <span className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded text-xs">{reviews.length} total</span>
                            </h4>
                            <div className="flex-1 overflow-auto bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-4">
                                {loading ? (
                                    <div className="text-slate-500 text-center py-8 flex items-center justify-center gap-2">
                                        <Loader2 className="animate-spin" /> Fetching reviews...
                                    </div>
                                ) : reviews.length === 0 ? (
                                    <div className="text-slate-500 text-center py-8">No reviews found for this astrologer.</div>
                                ) : (
                                    reviews.map(rev => (
                                        <div key={rev._id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex justify-between gap-4">
                                            <div>
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className="font-bold text-white">
                                                        {rev.reviewerName}
                                                        {rev.reviewerGender && (
                                                            <span className="ml-2 text-[10px] uppercase bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded">
                                                                {rev.reviewerGender}
                                                            </span>
                                                        )}
                                                    </span>
                                                    <span className="text-yellow-500 text-xs flex items-center">
                                                        {'★'.repeat(rev.rating)}{'☆'.repeat(5 - rev.rating)}
                                                    </span>
                                                    <span className="text-slate-500 text-xs ml-2">
                                                        {new Date(rev.createdAt).toLocaleDateString()}
                                                    </span>
                                                </div>
                                                <p className="text-slate-300 text-sm">{rev.comment}</p>
                                            </div>
                                            <button
                                                onClick={() => handleDeleteReview(rev._id)}
                                                className="self-start text-rose-500 hover:text-rose-400 p-2 hover:bg-rose-500/10 rounded transition"
                                                title="Delete Review"
                                            >
                                                <X size={16} />
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div className={`${activeTab === 'reviews' ? 'mt-6' : 'mt-0'} flex justify-end items-center shrink-0 border-t border-slate-800 pt-6`}>
                    <button
                        onClick={onClose}
                        className="px-6 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-bold transition"
                    >
                        Close
                    </button>
                </div>
            </div>

            {/* Chat History Modal */}
            {selectedChatSession && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl relative flex flex-col h-[80vh]">
                        <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-800/50 rounded-t-2xl">
                            <h2 className="text-lg font-bold text-white flex items-center gap-2">
                                Chat Transcript
                            </h2>
                            <button onClick={() => setSelectedChatSession(null)} className="text-slate-400 hover:text-white transition">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 space-y-4">
                            {chatLoading ? (
                                <div className="h-full flex items-center justify-center text-slate-500 gap-2">
                                    <Loader2 className="animate-spin" /> Loading Transcript...
                                </div>
                            ) : chatMessages.length === 0 ? (
                                <div className="h-full flex items-center justify-center text-slate-500">
                                    No messages in this session.
                                </div>
                            ) : (
                                chatMessages.map((msg, i) => {
                                    const timeStr = msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                                    return (
                                        <div key={i} className={`flex flex-col ${msg.senderModel === 'Astrologer' ? 'items-end' : 'items-start'}`}>
                                            <div className={`text-[10px] text-slate-500 mb-1 flex items-center gap-2`}>
                                                {msg.senderModel === 'Astrologer' ? (
                                                    <><span className="text-[9px] text-slate-600 font-medium">{timeStr}</span> <span>{msg.senderModel}</span></>
                                                ) : (
                                                    <><span>{msg.senderModel}</span> <span className="text-[9px] text-slate-600 font-medium">{timeStr}</span></>
                                                )}
                                            </div>
                                            <div className={`px-4 py-2 text-sm rounded-2xl max-w-[80%] ${msg.senderModel === 'Astrologer' ? 'bg-sky-500/20 text-sky-100 border border-sky-500/30 rounded-tr-sm' : 'bg-slate-800 text-slate-200 border border-slate-700 rounded-tl-sm'}`}>
                                                {msg.content}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
