"use client";

import { useEffect, useState, Suspense } from 'react';
import API from '@/lib/api';
import UserAvatar from '@/components/common/UserAvatar';
import { useAuth } from '@/context/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Mail, Calendar, Shield, Trash2, Save, User as UserIcon, CheckCircle, AlertCircle, Sparkles, Phone, Smartphone, Globe, Clock, MapPin } from 'lucide-react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';

export default function UserDetailsWrapper() {
    return (
        <Suspense fallback={
            <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-10">
                <div className="w-16 h-16 border-4 border-astro-navy border-t-transparent rounded-full animate-spin"></div>
            </div>
        }>
            <UserDetails />
        </Suspense>
    );
}

function UserDetails() {
    const searchParams = useSearchParams();
    const username = searchParams.get('username');
    const { user } = useAuth();
    const router = useRouter();
    const [userData, setUserData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [role, setRole] = useState('');
    const [updating, setUpdating] = useState(false);

    useEffect(() => {
        if (user && user.role !== 'admin') {
            router.push('/');
        } else if (user && user.role === 'admin') {
            fetchUser();
        }
    }, [user, username]);

    const fetchUser = async () => {
        try {
            console.log("Fetching user details for:", username);
            const res = await API.get(`/admin/users/${username}`);
            if (res.data) {
                setUserData(res.data);
                setRole(res.data.role);
            }
        } catch (err) {
            console.error("Fetch User Error:", err);
            // Only alert if it's NOT a 404 (Not Found)
            if (err.response && err.response.status !== 404) {
                alert('Failed to fetch user details: ' + (err.response?.data?.message || err.message));
            }
        } finally {
            setLoading(false);
        }
    };

    const handleRoleUpdate = async () => {
        setUpdating(true);
        try {
            await API.put(`/admin/users/${username}/role`, { role });
            alert('Role updated successfully');
            fetchUser();
        } catch (err) {
            alert('Failed to update role');
        } finally {
            setUpdating(false);
        }
    };

    const handleDelete = async () => {
        if (!confirm('Are you sure you want to PERMANENTLY delete this user?')) return;
        try {
            await API.delete(`/admin/users/${username}`);
            alert('User deleted');
            router.push('/admin?tab=users');
        } catch (err) {
            alert('Failed to delete user');
        }
    };

    if (loading) return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-10">
            <div className="w-16 h-16 border-4 border-astro-navy border-t-transparent rounded-full animate-spin"></div>
            <p className="mt-4 text-slate-500 font-medium">Loading profile...</p>
        </div>
    );

    if (!userData) return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-10">
            <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mb-4">
                <AlertCircle size={32} />
            </div>
            <h2 className="text-xl font-bold text-slate-800">User Not Found</h2>
            <Link href="/admin?tab=users" className="mt-4 px-6 py-2 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition">
                Return to Users
            </Link>
        </div>
    );

    const rawAvatar = userData.profileImage && userData.profileImage !== 'default-avatar.png'
        ? userData.profileImage
        : userData.astrologerProfile?.image;

    return (
        <div className="min-h-screen bg-slate-50 font-sans pb-16 overflow-x-hidden">

            {/* Premium Header Background (Matches Panchang) */}
            <div className="relative text-white h-[310px] md:h-[330px]">
                {/* Background Layer */}
                <div className="absolute inset-0 bg-astro-navy bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900 via-slate-900 to-black shadow-2xl rounded-b-[3.5rem] z-0 overflow-hidden">
                    <div className="absolute top-[-50%] left-[-10%] w-[800px] h-[800px] rounded-full bg-indigo-600/20 blur-[120px] pointer-events-none animate-pulse"></div>
                    <div className="absolute bottom-[-20%] right-[-10%] w-[600px] h-[600px] rounded-full bg-fuchsia-500/10 blur-[100px] pointer-events-none"></div>
                    <div className="absolute inset-0 bg-[url('/noise.png')] opacity-[0.03] mix-blend-overlay"></div>
                </div>

                {/* Header Content */}
                <div className="relative z-10 max-w-6xl mx-auto px-6 h-full flex flex-col pt-8 md:pt-10">
                    <Link href="/admin?tab=users" className="inline-flex items-center gap-2 text-blue-200 hover:text-white transition-colors group mb-5 w-fit">
                        <div className="w-9 h-9 rounded-full bg-white/10 border border-white/20 flex items-center justify-center group-hover:bg-white/20 transition-all backdrop-blur-md">
                            <ArrowLeft size={16} />
                        </div>
                        <span className="font-bold text-sm tracking-wide">Back to Users</span>
                    </Link>

                    <div className="text-center md:text-left md:pl-2">
                        <span className="inline-block py-1 px-3.5 rounded-full bg-white/5 border border-white/10 text-astro-yellow text-[11px] font-bold tracking-[0.2em] uppercase mb-3 backdrop-blur-md shadow-lg">
                            Admin Control
                        </span>
                        <h1 className="text-3xl md:text-5xl font-black mb-1 leading-tight">
                            User <span className="text-transparent bg-clip-text bg-gradient-to-r from-astro-yellow via-amber-200 to-orange-300">Profile</span>
                        </h1>
                    </div>
                </div>
            </div>

            {/* Main Content Card - Floating Overlap */}
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-28 relative z-20">
                <div className="bg-white rounded-[2.5rem] shadow-2xl shadow-indigo-900/10 border border-white/50 overflow-hidden backdrop-blur-xl">
                    <div className="p-6 md:p-8 lg:p-10">
                        {/* Profile Identity & Access Control Section */}
                        <div className="flex flex-col lg:flex-row gap-6 items-stretch lg:items-center justify-between border-b border-slate-100 pb-7 mb-7">
                            <div className="flex flex-col md:flex-row gap-5 md:gap-6 items-center md:items-start flex-1 min-w-0">
                                <div className="relative group mx-auto md:mx-0 flex-shrink-0">
                                    <div className="absolute inset-0 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-[1.75rem] blur opacity-30 group-hover:opacity-50 transition-opacity"></div>
                                    <div className="w-28 h-28 lg:w-24 lg:h-24 xl:w-28 xl:h-28 rounded-[1.75rem] bg-white p-1.5 shadow-xl relative z-10 transition-transform duration-300 group-hover:scale-105">
                                        <UserAvatar
                                            src={rawAvatar}
                                            name={userData.name}
                                            className="w-full h-full object-cover rounded-[1.35rem]"
                                            fallbackClassName="w-full h-full rounded-[1.35rem] bg-indigo-50 flex items-center justify-center text-indigo-600 font-black text-3xl md:text-4xl select-none"
                                            iconSize={44}
                                        />
                                    </div>
                                    <div className={`absolute -bottom-3 -right-3 px-3 py-1 rounded-xl text-[11px] font-bold uppercase tracking-wider text-white shadow-lg flex items-center gap-1 z-20 border-[3px] border-white transition-transform duration-300 group-hover:translate-x-1 group-hover:translate-y-1 ${userData.role === 'admin' ? 'bg-gradient-to-r from-purple-600 to-indigo-600' :
                                        userData.role === 'astrologer' ? 'bg-gradient-to-r from-blue-500 to-cyan-500' :
                                            'bg-slate-600'
                                        }`}>
                                        {userData.role === 'astrologer' && <Sparkles size={11} fill="currentColor" />}
                                        {userData.role}
                                    </div>
                                </div>

                                <div className="flex-1 min-w-0 text-center md:text-left space-y-3 pt-1">
                                    <div>
                                        <h2 className="text-3xl md:text-4xl font-black text-slate-800 mb-2 tracking-tight break-words">{userData.name}</h2>
                                        {userData.astrologerProfile && (
                                            <p className="text-base text-indigo-600 font-bold mb-2">
                                                {userData.astrologerProfile.displayName}
                                            </p>
                                        )}
                                        <div className="flex flex-wrap gap-2 justify-center md:justify-start">
                                            {userData.email && (
                                                <p className="text-sm text-slate-600 font-medium flex items-center gap-2 bg-slate-50 px-3.5 py-1.5 rounded-full border border-slate-100 break-all">
                                                    <Mail size={15} className="text-indigo-500 flex-shrink-0" /> {userData.email}
                                                </p>
                                            )}
                                            {userData.phone && (
                                                <p className="text-sm text-slate-600 font-medium flex items-center gap-2 bg-slate-50 px-3.5 py-1.5 rounded-full border border-slate-100">
                                                    <Phone size={15} className="text-green-500 flex-shrink-0" /> {userData.phone}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap justify-center md:justify-start gap-2.5 pt-1">
                                        <div className="bg-blue-50 text-blue-700 px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold flex items-center gap-2 border border-blue-100 shadow-sm">
                                            <Calendar size={15} className="text-blue-500 flex-shrink-0" />
                                            <span>Joined {new Date(userData.createdAt).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}, {new Date(userData.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
                                        </div>

                                        <button
                                            onClick={handleDelete}
                                            className="px-3.5 py-2 bg-white text-red-500 hover:bg-red-50 hover:text-red-600 rounded-xl font-bold text-xs md:text-sm transition-all duration-300 flex items-center gap-2 border border-red-100 hover:border-red-200 shadow-sm hover:shadow-md"
                                        >
                                            <Trash2 size={15} />
                                            <span>Delete Account</span>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Role Manager (Moved next to Identity) */}
                            <div className="w-full lg:w-[330px] xl:w-[385px] flex-shrink-0 bg-gradient-to-br from-indigo-50/60 via-white to-blue-50/60 rounded-[1.75rem] p-4 xl:p-5 border border-slate-100 shadow-lg shadow-indigo-100/40 relative overflow-hidden group">
                                <div className="absolute top-0 right-0 w-36 h-36 bg-indigo-500/5 rounded-full -mr-12 -mt-12 group-hover:scale-125 transition-transform duration-700"></div>

                                <div className="flex items-center justify-between gap-2 mb-3 relative z-10">
                                    <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
                                        <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center relative">
                                            <Shield size={16} fill="currentColor" className="opacity-20 absolute" />
                                            <Shield size={16} />
                                        </div>
                                        Access Control
                                    </h3>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Current Role</span>
                                </div>

                                <div className="space-y-3 relative z-10">
                                    <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100/80 rounded-xl border border-slate-200/50">
                                        {['user', 'astrologer', 'manager', 'admin'].map((r) => (
                                            <button
                                                key={r}
                                                onClick={() => setRole(r)}
                                                className={`py-2 px-1 rounded-lg text-[11px] xl:text-xs font-bold capitalize transition-all duration-300 relative overflow-hidden ${role === r
                                                    ? 'bg-white text-indigo-600 shadow-sm'
                                                    : 'text-slate-500 hover:text-slate-700 hover:bg-white/50'
                                                    }`}
                                            >
                                                {role === r && (
                                                    <motion.div
                                                        layoutId="activeRole"
                                                        className="absolute inset-0 border-2 border-indigo-100 rounded-lg"
                                                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                                                    />
                                                )}
                                                <span className="relative z-10">{r}</span>
                                            </button>
                                        ))}
                                    </div>

                                    <div className="overflow-hidden">
                                        <AnimatePresence>
                                            {role !== userData.role && (
                                                <motion.div
                                                    initial={{ opacity: 0, height: 0, marginTop: 0 }}
                                                    animate={{ opacity: 1, height: 'auto', marginTop: 4 }}
                                                    exit={{ opacity: 0, height: 0, marginTop: 0 }}
                                                    transition={{ duration: 0.25, ease: "easeInOut" }}
                                                    className="bg-orange-50 p-2.5 rounded-xl border border-orange-100 flex gap-2 text-orange-800"
                                                >
                                                    <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
                                                    <p className="text-xs font-medium leading-snug">
                                                        Change from <span className="font-bold border-b border-orange-300">{userData.role}</span> to <span className="font-bold border-b border-orange-300">{role}</span>?
                                                    </p>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>

                                    <motion.button
                                        layout
                                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                                        onClick={handleRoleUpdate}
                                        disabled={role === userData.role || updating}
                                        className="w-full py-2.5 bg-astro-navy text-white rounded-xl font-bold text-sm shadow-md shadow-indigo-900/20 hover:shadow-lg hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 disabled:grayscale disabled:shadow-none disabled:transform-none transition-all flex items-center justify-center gap-2 group/btn relative overflow-hidden"
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent translate-x-[-100%] group-hover/btn:translate-x-[100%] transition-transform duration-1000"></div>
                                        {updating ? (
                                            <span className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin" />
                                        ) : (
                                            <>
                                                <Save size={16} />
                                                Update Role
                                            </>
                                        )}
                                    </motion.button>
                                </div>
                            </div>
                        </div>

                        {/* Management Grid */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                            {/* Left Column: Registered Birth Details */}
                            <div className="lg:col-span-6">
                                <BirthDetailsSection userData={userData} />
                            </div>

                            {/* Right Column: Data Insights */}
                            <div className="lg:col-span-6 bg-slate-50 rounded-[2rem] p-6 border border-slate-100 group">
                                <h3 className="text-base font-black text-slate-800 mb-5 flex items-center gap-2">
                                    <Sparkles className="text-amber-500" size={20} />
                                    Data Insights
                                </h3>

                                <div className="space-y-3">
                                    <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Astrologer Profile</p>
                                            <div className="flex items-center gap-2.5 mt-0.5">
                                                <p className="font-bold text-sm text-slate-700">{userData.astrologerProfile ? 'Active' : 'Not Setup'}</p>
                                                {userData.astrologerProfile && (
                                                    <Link href={`/admin?tab=astrologers&editAstro=${userData.astrologerProfile._id}`} className="text-[10px] bg-blue-50 text-blue-600 hover:bg-blue-100 px-2 py-0.5 rounded border border-blue-200 font-bold transition">
                                                        Edit Profile
                                                    </Link>
                                                )}
                                            </div>
                                        </div>
                                        {userData.astrologerProfile && <div className="w-2 h-2 rounded-full bg-green-500"></div>}
                                    </div>
                                    <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Last Login</p>
                                            <p className="font-bold text-sm text-slate-700 mt-0.5">
                                                {userData.lastLogin
                                                    ? new Date(userData.lastLogin).toLocaleString(undefined, {
                                                        month: 'short',
                                                        day: '2-digit',
                                                        year: 'numeric',
                                                        weekday: 'short',
                                                        hour: '2-digit',
                                                        minute: '2-digit'
                                                    })
                                                    : 'Never'}
                                            </p>
                                        </div>
                                        <div className="text-slate-300"><UserIcon size={16} /></div>
                                    </div>
                                    <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Orders</p>
                                            <p className="font-bold text-sm text-slate-700 mt-0.5">{userData.totalOrders || 0}</p>
                                        </div>
                                        <div className="text-slate-300"><CheckCircle size={16} /></div>
                                    </div>
                                    {userData.deviceInfo?.location && (
                                        <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                                            <div>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Login Location</p>
                                                <p className="font-bold text-sm text-slate-700 mt-0.5">
                                                    {(() => {
                                                        const loc = userData.deviceInfo.location;
                                                        if (loc.ip === '127.0.0.1') return 'Local Network (Localhost)';
                                                        const countryName = formatCountryName(loc.country);
                                                        return [loc.city, loc.region, countryName].filter(Boolean).join(', ') || 'Unknown Location';
                                                    })()}
                                                </p>
                                                {userData.deviceInfo.location.ip && (
                                                    <p className="text-[11px] text-slate-400 mt-0.5">IP: {userData.deviceInfo.location.ip}</p>
                                                )}
                                            </div>
                                            <div className="text-slate-300"><MapPin size={16} /></div>
                                        </div>
                                    )}
                                    <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">First Login Platform</p>
                                            <div className="flex flex-wrap items-center gap-2 mt-1">
                                                {(userData.firstLoginPlatform || 'Website') === 'APP' ? (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        <Smartphone size={13} className="text-emerald-600" />
                                                        Mobile App
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                                        <Globe size={13} className="text-sky-600" />
                                                        Website
                                                    </span>
                                                )}
                                                {userData.firstLoginAt && (
                                                    <span className="text-xs text-slate-400 font-medium">
                                                        ({new Date(userData.firstLoginAt).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })})
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-slate-300">
                                            {(userData.firstLoginPlatform || 'Website') === 'APP' ? <Smartphone size={18} /> : <Globe size={18} />}
                                        </div>
                                    </div>
                                    {userData.deviceInfo && (
                                        <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                                            <div>
                                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Device</p>
                                                <p className="font-bold text-sm text-slate-700 mt-0.5">
                                                    {[formatDeviceOs(userData.deviceInfo.os, userData.deviceInfo.userAgent), userData.deviceInfo.deviceModel].filter(Boolean).join(' - ') || 'Unknown Device'}
                                                </p>
                                            </div>
                                            <div className="text-slate-300"><Smartphone size={16} /></div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Activity Stats (For Astrologers) */}
                            {userData.role === 'astrologer' && (
                                <div className="bg-slate-50 rounded-[2rem] p-6 border border-slate-100 group lg:col-span-12">
                                    <h3 className="text-base font-black text-slate-800 mb-5 flex items-center gap-2">
                                        <Sparkles className="text-blue-500" size={20} />
                                        Activity Performance (Lifetime)
                                    </h3>

                                    {/* Ideally we fetch real aggregate stats here. For now using what's available or placeholders if API not ready for lifetime */}
                                    {/* We can use the ActivityReport API to get data for this astrologer */}
                                    <ActivityPerformanceWrapper astrologerId={userData.astrologerProfile?._id} />
                                </div>
                            )}

                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

function ActivityPerformanceWrapper({ astrologerId }) {
    const [stats, setStats] = useState(null);

    useEffect(() => {
        if (!astrologerId) return;

        const fetchStats = async () => {
            try {
                // Fetch report for ALL time
                const { data } = await API.get(`/activity/reports/admin?astrologerId=${astrologerId}`);
                if (data.success && data.data) {
                    // Aggregate client-side for "Lifetime" or "Total" view
                    const total = data.data.reduce((acc, curr) => ({
                        online: acc.online + (curr.onlineDurationMinutes || 0),
                        voice: acc.voice + (curr.totalVoiceMinutes || 0),
                        video: acc.video + (curr.totalVideoMinutes || 0),
                        chat: acc.chat + (curr.totalChatMinutes || 0),
                        calls: acc.calls + (curr.totalCallsCount || 0),
                        earnings: acc.earnings + (curr.totalNetEarnings || 0)
                    }), { online: 0, voice: 0, video: 0, chat: 0, calls: 0, earnings: 0 });
                    setStats(total);
                }
            } catch (e) {
                console.error("Failed to fetch activity stats", e);
            }
        };
        fetchStats();
    }, [astrologerId]);

    if (!stats) return <div className="text-slate-400 text-sm">Loading activity data...</div>;

    return (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <StatBox label="Online Hours" value={(stats.online / 60).toFixed(1)} />
            <StatBox label="Voice Mins" value={stats.voice} />
            <StatBox label="Video Mins" value={stats.video} />
            <StatBox label="Chat Mins" value={stats.chat} />
            <StatBox label="Total Calls" value={stats.calls} />
            <StatBox label="Earnings" value={`₹${stats.earnings.toFixed(0)}`} color="text-green-600" />
        </div>
    );
}

function formatBirthDate(rawDate) {
    if (!rawDate) return null;
    const str = String(rawDate).trim();
    const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
        const [, year, month, day] = ymdMatch;
        const utcDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
        if (!isNaN(utcDate.getTime())) {
            return utcDate.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                timeZone: 'UTC'
            });
        }
    }
    const d = new Date(str);
    if (isNaN(d.getTime())) return str;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatBirthTime(rawTime) {
    if (!rawTime) return null;
    const str = String(rawTime).trim();
    if (str.includes('T')) {
        const d = new Date(str);
        if (!isNaN(d.getTime())) {
            return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
        }
    }
    const ampmMatch = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)$/i);
    if (ampmMatch) {
        return `${parseInt(ampmMatch[1], 10)}:${ampmMatch[2]} ${ampmMatch[3].toUpperCase()}`;
    }
    const hmMatch = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (hmMatch) {
        const hours = parseInt(hmMatch[1], 10);
        const mins = hmMatch[2];
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const h12 = hours % 12 || 12;
        return `${String(h12).padStart(2, '0')}:${mins} ${ampm}`;
    }
    return str;
}

function formatCountryName(countryCode) {
    if (!countryCode) return '';
    try {
        return new Intl.DisplayNames(['en'], { type: 'region' }).of(countryCode) || countryCode;
    } catch {
        return String(countryCode);
    }
}

function formatDeviceOs(rawOs, userAgent = '') {
    const osLower = String(rawOs || '').trim().toLowerCase();
    if (osLower === 'android') return 'Android';
    if (osLower === 'ios') return 'iOS';
    if (osLower === 'windows') return 'Windows';
    if (osLower === 'mac' || osLower === 'macos') return 'Mac';
    if (osLower === 'linux') return 'Linux';
    if (rawOs && osLower !== 'unknown' && osLower !== 'web') return String(rawOs).trim();

    const ua = String(userAgent || '').toLowerCase();
    if (ua.includes('android')) return 'Android';
    if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'iOS';
    if (ua.includes('windows')) return 'Windows';
    if (ua.includes('mac os') || ua.includes('macintosh')) return 'Mac';
    if (ua.includes('linux')) return 'Linux';
    return null;
}

function BirthDetailsSection({ userData }) {
    const bd = userData.birthDetails || {};
    const dob = formatBirthDate(bd.date || bd.dob);
    const tob = formatBirthTime(bd.time || bd.tob);
    const pob = bd.place || bd.pob || null;
    const gender = userData.gender || null;
    const hasCoordinates = bd.lat !== undefined && bd.lat !== null && bd.lng !== undefined && bd.lng !== null;
    const hasCoreDetails = Boolean(dob || tob || pob || gender);

    const cosmicFields = [
        { label: 'Moon Sign (Rasi)', value: bd.moonSign },
        { label: 'Ascendant (Lagna)', value: bd.ascendant },
        {
            label: 'Nakshatra',
            value: bd.nakshatra ? (bd.pada ? `${bd.nakshatra} (Pada ${bd.pada})` : bd.nakshatra) : null
        },
        { label: 'Tithi', value: bd.tithi },
        { label: 'Vara', value: bd.vara },
        { label: 'Yoga', value: bd.yoga },
        { label: 'Karana', value: bd.karana }
    ].filter(item => Boolean(item.value));

    return (
        <div className="bg-slate-50 rounded-[2rem] p-6 border border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                    <Calendar className="text-indigo-500" size={20} />
                    Registered Birth Details
                </h3>
                {!hasCoreDetails && (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                        Not Registered
                    </span>
                )}
            </div>

            {!hasCoreDetails ? (
                <div className="bg-white p-5 rounded-2xl border border-slate-100 text-center text-slate-400 text-sm font-medium">
                    This {userData.role === 'astrologer' ? 'astrologer' : 'user'} has not registered their birth details yet.
                </div>
            ) : (
                <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-start justify-between gap-2">
                            <div>
                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Date of Birth</p>
                                <p className={`font-bold text-sm mt-0.5 ${dob ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                                    {dob || 'Not Set'}
                                </p>
                            </div>
                            <Calendar size={15} className="text-blue-400 mt-0.5 flex-shrink-0" />
                        </div>

                        <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-start justify-between gap-2">
                            <div>
                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Time of Birth</p>
                                <p className={`font-bold text-sm mt-0.5 ${tob ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                                    {tob || 'Not Set'}
                                </p>
                            </div>
                            <Clock size={15} className="text-purple-400 mt-0.5 flex-shrink-0" />
                        </div>

                        <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-start justify-between gap-2">
                            <div>
                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Gender</p>
                                <p className={`font-bold text-sm mt-0.5 capitalize ${gender ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                                    {gender || 'Not Set'}
                                </p>
                            </div>
                            <UserIcon size={15} className="text-indigo-400 mt-0.5 flex-shrink-0" />
                        </div>

                        <div className="bg-white p-3.5 rounded-2xl border border-slate-100 flex items-start justify-between gap-3 sm:col-span-3">
                            <div className="min-w-0">
                                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Place of Birth</p>
                                <p className={`font-bold text-sm mt-0.5 break-words ${pob ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                                    {pob || 'Not Set'}
                                </p>
                                {(hasCoordinates || bd.timezone) && (
                                    <p className="text-[11px] text-slate-400 mt-0.5">
                                        {[
                                            hasCoordinates ? `${Number(bd.lat).toFixed(2)}, ${Number(bd.lng).toFixed(2)}` : null,
                                            bd.timezone ? `TZ: ${bd.timezone}` : null
                                        ].filter(Boolean).join(' • ')}
                                    </p>
                                )}
                            </div>
                            <MapPin size={15} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                        </div>
                    </div>

                    {cosmicFields.length > 0 && (
                        <div className="bg-white p-3.5 rounded-2xl border border-slate-100">
                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2.5">Cosmic Identity</p>
                            <div className="grid grid-cols-2 gap-2.5">
                                {cosmicFields.map(field => (
                                    <div key={field.label} className="bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{field.label}</p>
                                        <p className="text-xs sm:text-sm font-bold text-slate-700 mt-0.5">{field.value}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function StatBox({ label, value, color = "text-slate-800" }) {
    return (
        <div className="bg-white p-4 rounded-2xl border border-slate-100 flex flex-col">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">{label}</span>
            <span className={`text-xl font-bold ${color}`}>{value}</span>
        </div>
    );
}
