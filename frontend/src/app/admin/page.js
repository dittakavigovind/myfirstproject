"use client";

import { useEffect, useState, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import API from '../../lib/api';
import {
    LayoutDashboard, Users, UserCog, Star, FileText, PenTool, Layers, LogOut,
    TrendingUp, DollarSign, Activity, FileCheck, ShieldAlert, Pencil, Trash2, CheckCircle, Sparkles, Phone, Monitor, Settings, Share2, LayoutGrid, X, Loader2,
    Download, FileDown, Search, Image as ImageIcon, Smartphone, Globe
} from 'lucide-react';
import ConfirmationModal from '../../components/ConfirmationModal';
import toast from 'react-hot-toast';
import { SERVER_BASE, resolveImageUrl } from '../../lib/urlHelper';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import CustomDateInput from '../../components/common/CustomDateInput';
import UserAvatar from '../../components/common/UserAvatar';
import { useAdmin } from '../../context/AdminContext';
import BlogManager from '../../components/admin/BlogManager';
import LogoSettings from '../../components/admin/LogoSettings';
import LocationSearch from '../../components/LocationSearch';
import NavigationSettings from '../../components/admin/NavigationSettings';
import PopupManager from '../../components/admin/PopupManager';
import PageDescriptionManager from '../../components/admin/PageDescriptionManager';
import FAQPageManager from '../../components/admin/FAQPageManager';
import ExploreServicesSettings from '../../components/admin/ExploreServicesSettings';
import HeroCarouselSettings from '../../components/admin/HeroCarouselSettings';
import GalleryManagerModal from '../../components/admin/GalleryManagerModal';
import MultiSelectAddDropdown from '../../components/common/MultiSelectAddDropdown';
import TablePagination, { paginateItems } from '../../components/admin/TablePagination';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parseBirthDateParts(rawDate) {
    if (!rawDate) return null;
    const str = String(rawDate).trim();
    const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
        const year = Number(ymdMatch[1]);
        const monthIndex = Number(ymdMatch[2]) - 1;
        const day = Number(ymdMatch[3]);
        if (monthIndex >= 0 && monthIndex <= 11 && day >= 1 && day <= 31) {
            return { year, monthIndex, day };
        }
    }
    const d = new Date(str);
    if (isNaN(d.getTime())) return null;
    return {
        year: d.getFullYear(),
        monthIndex: d.getMonth(),
        day: d.getDate()
    };
}

function formatBirthDateDisplay(rawDate) {
    const parts = parseBirthDateParts(rawDate);
    if (!parts) return '';
    return `${String(parts.day).padStart(2, '0')} ${MONTH_SHORT_NAMES[parts.monthIndex]} ${parts.year}`;
}

function formatBirthTimeDisplay(rawTime) {
    if (!rawTime) return '';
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

function matchesBirthSearch(u, queryLower) {
    const rawDob = u?.birthDetails?.date || u?.birthDetails?.dob;
    const parts = parseBirthDateParts(rawDob);
    if (!parts) return false;

    const dd = String(parts.day).padStart(2, '0');
    const mm = String(parts.monthIndex + 1).padStart(2, '0');
    const yyyy = String(parts.year);
    const shortMonth = MONTH_SHORT_NAMES[parts.monthIndex].toLowerCase();
    const fullMonth = MONTH_FULL_NAMES[parts.monthIndex].toLowerCase();
    const extraSept = parts.monthIndex === 8 ? 'sept' : '';

    const tokens = [
        shortMonth,
        fullMonth,
        extraSept,
        `${dd}-${mm}-${yyyy}`,
        `${dd}/${mm}/${yyyy}`,
        `${yyyy}-${mm}-${dd}`,
        `${dd}-${mm}`,
        `${dd}/${mm}`,
        `${dd} ${shortMonth} ${yyyy}`,
        `${dd} ${fullMonth} ${yyyy}`,
        `${dd} ${shortMonth}`,
        `${dd} ${fullMonth}`,
        `${shortMonth} ${dd}`,
        `${fullMonth} ${dd}`,
        `${parts.day} ${shortMonth}`,
        `${parts.day} ${fullMonth}`,
        `${shortMonth} ${parts.day}`,
        `${fullMonth} ${parts.day}`,
        yyyy
    ].filter(Boolean);

    return tokens.some(token => token.includes(queryLower));
}

function formatCountryName(countryCode) {
    if (!countryCode) return '';
    try {
        return new Intl.DisplayNames(['en'], { type: 'region' }).of(countryCode) || countryCode;
    } catch {
        return String(countryCode);
    }
}

function matchesUserSearch(u, searchTerm, includeRoleAndStatus = false) {
    const q = String(searchTerm || '').trim().toLowerCase();
    if (!q) return true;

    const countryName = formatCountryName(u.deviceInfo?.location?.country).toLowerCase();

    const joinedStr = u.createdAt ? (() => {
        const d = new Date(u.createdAt);
        return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
    })() : '';

    const baseMatch =
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.phone?.toLowerCase().includes(q) ||
        (u.firstLoginPlatform || '').toLowerCase().includes(q) ||
        getNormalizedDeviceOs(u).toLowerCase().includes(q) ||
        (u.deviceInfo?.deviceMake || '').toLowerCase().includes(q) ||
        (u.deviceInfo?.deviceModel || '').toLowerCase().includes(q) ||
        u.deviceInfo?.location?.city?.toLowerCase().includes(q) ||
        countryName.includes(q) ||
        joinedStr.includes(q) ||
        matchesBirthSearch(u, q);

    if (baseMatch) return true;

    if (includeRoleAndStatus) {
        return (
            u.role?.toLowerCase().includes(q) ||
            (u.isBlocked ? 'blocked' : 'active').includes(q)
        );
    }

    return false;
}

function exportUsersListToCSV(users, filenamePrefix, searchTerm) {
    const escapeCsv = (val) => {
        if (val === null || val === undefined) return '""';
        const str = String(val).replace(/"/g, '""');
        return `"${str}"`;
    };

    const headers = [
        'Name',
        'Email',
        'Phone',
        'Role',
        'Status',
        'Gender',
        'Date of Birth',
        'Birth Month',
        'Time of Birth',
        'Place of Birth',
        'Birth Latitude',
        'Birth Longitude',
        'Birth Timezone',
        'Moon Sign (Rasi)',
        'Ascendant (Lagna)',
        'Nakshatra',
        'Tithi',
        'Vara',
        'Yoga',
        'Karana',
        'First Login Platform',
        'First Login At',
        'Device OS',
        'Device Make',
        'Device Model',
        'App Version',
        'Login IP',
        'Login City',
        'Login Region',
        'Login Country',
        'User Agent',
        'Joined',
        'Last Login',
        'Wallet Balance'
    ];

    const rows = users.map(u => {
        const bd = u.birthDetails || {};
        const rawDob = bd.date || bd.dob;
        const dobParts = parseBirthDateParts(rawDob);
        const dobFormatted = formatBirthDateDisplay(rawDob);
        const birthMonth = dobParts ? MONTH_FULL_NAMES[dobParts.monthIndex] : '';
        const tobFormatted = formatBirthTimeDisplay(bd.time || bd.tob);
        const pob = bd.place || bd.pob || '';
        const loc = u.deviceInfo?.location || {};
        const countryName = formatCountryName(loc.country);
        const joinedDate = u.createdAt ? (() => {
            const d = new Date(u.createdAt);
            return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
        })() : '';
        const firstLoginAt = u.firstLoginAt ? new Date(u.firstLoginAt).toLocaleString('en-IN') : '';
        const lastLogin = u.lastLogin ? new Date(u.lastLogin).toLocaleString('en-IN') : '';
        const nakshatra = bd.nakshatra ? (bd.pada ? `${bd.nakshatra} (Pada ${bd.pada})` : bd.nakshatra) : '';

        return [
            u.name || '',
            u.email || '',
            u.phone ? `\t${u.phone}` : '',
            u.role || '',
            u.isBlocked ? 'Blocked' : 'Active',
            u.gender || '',
            dobFormatted,
            birthMonth,
            tobFormatted,
            pob,
            bd.lat ?? '',
            bd.lng ?? '',
            bd.timezone || '',
            bd.moonSign || '',
            bd.ascendant || '',
            nakshatra,
            bd.tithi || '',
            bd.vara || '',
            bd.yoga || '',
            bd.karana || '',
            u.firstLoginPlatform || 'Website',
            firstLoginAt,
            getNormalizedDeviceOs(u),
            u.deviceInfo?.deviceMake || '',
            u.deviceInfo?.deviceModel || '',
            u.deviceInfo?.appVersion || '',
            loc.ip || '',
            loc.city || '',
            loc.region || '',
            countryName,
            u.deviceInfo?.userAgent || '',
            joinedDate,
            lastLogin,
            u.walletBalance ?? 0
        ].map(escapeCsv).join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeSearch = String(searchTerm || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const dateStamp = new Date().toISOString().split('T')[0];
    const filename = safeSearch
        ? `${filenamePrefix}_${safeSearch}_${dateStamp}.csv`
        : `${filenamePrefix}_${dateStamp}.csv`;

    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
}

function getNormalizedDeviceOs(u) {
    const rawOs = String(u?.deviceInfo?.os || '').trim();
    const osLower = rawOs.toLowerCase();
    if (osLower === 'android') return 'Android';
    if (osLower === 'ios') return 'iOS';
    if (osLower === 'windows') return 'Windows';
    if (osLower === 'mac' || osLower === 'macos') return 'Mac';
    if (osLower === 'linux') return 'Linux';
    if (rawOs && osLower !== 'unknown' && osLower !== 'web') return rawOs;

    const ua = String(u?.deviceInfo?.userAgent || '').toLowerCase();
    if (ua.includes('android')) return 'Android';
    if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'iOS';
    if (ua.includes('windows')) return 'Windows';
    if (ua.includes('mac os') || ua.includes('macintosh')) return 'Mac';
    if (ua.includes('linux')) return 'Linux';
    return 'Unknown';
}

function PlatformAndOsCell({ user: u }) {
    const isApp = (u.firstLoginPlatform || 'Website') === 'APP';
    const deviceOs = getNormalizedDeviceOs(u);
    const osBadgeClass = deviceOs === 'Android'
        ? 'bg-green-50 text-green-700 border-green-200'
        : deviceOs === 'iOS'
            ? 'bg-slate-800 text-white border-slate-700'
            : deviceOs === 'Unknown'
                ? 'bg-slate-50 text-slate-400 border-slate-200'
                : 'bg-slate-100 text-slate-600 border-slate-200';

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            {isApp ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-sm" title="First Login: Mobile App">
                    <Smartphone size={13} className="text-emerald-600" />
                    <span>APP</span>
                </span>
            ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 shadow-sm" title="First Login: Website">
                    <Globe size={13} className="text-sky-600" />
                    <span>Website</span>
                </span>
            )}
            <span className={`inline-flex items-center px-2 py-1 rounded-full text-[11px] font-bold border shadow-sm ${osBadgeClass}`} title={`Device OS: ${deviceOs}`}>
                {deviceOs}
            </span>
        </div>
    );
}

export default function AdminDashboard() {
    const { user, loading } = useAuth();
    const { fetchAdminStats } = useAdmin();
    const router = useRouter();
    const searchParams = useSearchParams();
    const activeTab = searchParams.get('tab') || 'overview';

    // State
    const [stats, setStats] = useState({ users: 0, astrologers: 0, revenue: 0, activeChats: 0 });
    const [userList, setUserList] = useState([]);
    const [allMembers, setAllMembers] = useState([]); // All users for "All Members" tab
    const [astroList, setAstroList] = useState([]);
    const [reqList, setReqList] = useState([]);
    const [managerList, setManagerList] = useState([]);
    const [interactionStats, setInteractionStats] = useState([]);
    const [siteVisits, setSiteVisits] = useState([]);
    const [userInteractions, setUserInteractions] = useState({});
    const [showAstroForm, setShowAstroForm] = useState(false);
    const [editingAstro, setEditingAstro] = useState(null);
    const [selectedGalleryAstro, setSelectedGalleryAstro] = useState(null);
    const [selectedRequest, setSelectedRequest] = useState(null); // State for detailed view modal
    const [searchTerm, setSearchTerm] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [rowsPerPage, setRowsPerPage] = useState(50);
    const tableTopRef = useRef(null);

    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, activeTab, rowsPerPage]);

    const handlePageChange = (page) => {
        setCurrentPage(page);
        tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    // Confirmation Modal State
    const [confirmModal, setConfirmModal] = useState({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: null,
        isDanger: false,
        confirmText: 'Confirm'
    });

    const openConfirm = (title, message, action, isDanger = false, confirmText = 'Confirm') => {
        setConfirmModal({
            isOpen: true,
            title,
            message,
            onConfirm: async () => {
                await action();
                setConfirmModal(prev => ({ ...prev, isOpen: false }));
            },
            isDanger,
            confirmText
        });
    };

    useEffect(() => {
        if (!loading) {
            if (!user || !['admin', 'manager'].includes(user.role)) {
                router.push('/dashboard');
            } else {
                fetchData();
                // Real-time polling every 30 seconds
                const pollInterval = setInterval(fetchData, 30000);
                return () => clearInterval(pollInterval);
            }
        }
    }, [user, loading, router]);

    const fetchData = async () => {
        try {
            if (user.role === 'admin' || user.role === 'manager') {
                try {
                    const statsRes = await API.get('/admin/stats');
                    setStats(statsRes.data);
                } catch (e) { console.error("Stats error", e); }

                try {
                    const usersRes = await API.get('/admin/users');
                    const allUsers = usersRes.data;
                    setAllMembers(allUsers); // Store all
                    setUserList(allUsers.filter(u => u.role === 'user'));
                    setManagerList(allUsers.filter(u => u.role === 'manager'));
                } catch (e) { console.error("Users error", e); }

                try {
                    const astroRes = await API.get('/astro/astrologers?includeInactive=true');
                    if (astroRes.data.success) {
                        setAstroList(astroRes.data.data);
                    }
                } catch (e) { console.error("Astro fetch error", e); }

                try {
                    const reqRes = await API.get('/requests/admin/all');
                    if (reqRes.data.success) {
                        setReqList(reqRes.data.data);
                    }
                } catch (e) { console.error("Requests fetch error", e); }

                try {
                    const kpiRes = await API.get('/analytics/kpis');
                    if (kpiRes.data.success) {
                        setInteractionStats(kpiRes.data.stats);
                    }
                } catch (e) { console.error("KPIs fetch error", e); }

                try {
                    const visitsRes = await API.get('/analytics/visits');
                    if (visitsRes.data.success) {
                        setSiteVisits(visitsRes.data.visits);
                    }
                } catch (e) { console.error("Visits fetch error", e); }

                try {
                    const userMetricsRes = await API.get('/analytics/users-summary');
                    if (userMetricsRes.data.success) {
                        // Transform array to map for easy lookup: { userId: { PANCHANG: { CLICK: 5 }, ... } }
                        const map = {};
                        userMetricsRes.data.metrics.forEach(m => {
                            if (!map[m._id.userId]) map[m._id.userId] = {};
                            if (!map[m._id.userId][m._id.cardType]) map[m._id.userId][m._id.cardType] = {};
                            map[m._id.userId][m._id.cardType][m._id.type] = m.count;
                        });
                        setUserInteractions(map);
                    }
                } catch (e) { console.error("User metrics fetch error", e); }
            }
        } catch (error) {
            console.error("Admin Access Error", error);
        }
    };

    // Listen for editAstro query parameter to automatically open the astrologer edit modal
    useEffect(() => {
        const editId = searchParams.get('editAstro');
        if (editId && astroList.length > 0 && !editingAstro) {
            const astroToEdit = astroList.find(a => a._id === editId || a.userId?._id === editId);
            if (astroToEdit) {
                setEditingAstro(astroToEdit);
            }
        }
    }, [searchParams, astroList]);

    if (loading || !user || !['admin', 'manager'].includes(user.role)) return <div className="p-10 text-center">Checking Privileges...</div>;

    const handleDeleteUser = (id) => {
        openConfirm(
            'Delete User',
            'Are you sure you want to delete this user? This action cannot be undone.',
            async () => {
                try {
                    await API.delete(`/admin/users/${id}`);
                    toast.success('User deleted');
                    fetchData();
                } catch (err) {
                    console.error(err);
                    toast.error('Failed to delete user');
                }
            },
            true,
            'Delete User'
        );
    };

    const handleRoleUpdate = (id, newRole) => {
        openConfirm(
            'Update Role',
            `Are you sure you want to change this user's role to ${newRole}?`,
            async () => {
                try {
                    await API.put(`/admin/users/${id}/role`, { role: newRole });
                    toast.success('Role updated');
                    fetchData();
                } catch (err) {
                    console.error(err);
                    toast.error('Failed to update role');
                }
            },
            false,
            'Update Role'
        );
    };

    const handleToggleBlock = async (userId, isBlocked) => {
        try {
            const res = await API.put(`/admin/users/${userId}/toggle-block`);
            if (res.data.success) {
                toast.success(res.data.message);
                fetchData(); // Refresh data to reflect status changes
            }
        } catch (error) {
            console.error("Block toggle error", error);
            toast.error(error.response?.data?.message || "Failed to update user status");
        }
    };

    const handleDeleteAstro = (id) => {
        openConfirm(
            'Delete Astrologer',
            'Are you sure you want to delete this astrologer profile? This will also remove the linked user account.',
            async () => {
                try {
                    await API.delete(`/astro/astrologers/${id}`);
                    toast.success('Astrologer deleted');
                    fetchData();
                } catch (err) {
                    console.error(err);
                    toast.error('Failed to delete astrologer');
                }
            },
            true,
            'Delete Profile'
        );
    };

    const handleToggleActive = async (id, currentStatus) => {
        try {
            await API.put(`/astro/astrologers/${id}`, { isActive: !currentStatus });
            // Optimistic update
            setAstroList(prev => prev.map(a => a._id === id ? { ...a, isActive: !currentStatus } : a));
        } catch (err) {
            console.error("Toggle error", err);
            alert("Failed to update status");
        }
    };

    const handleApprove = (id) => {
        openConfirm(
            'Approve Request',
            'Are you sure you want to approve this request? The user will be promoted to an Astrologer.',
            async () => {
                try {
                    await API.post(`/requests/admin/approve/${id}`);
                    toast.success('Request Approved');
                    setReqList(prev => prev.filter(req => req._id !== id)); // Optimistic update
                    setSelectedRequest(null); // Close detail modal if open
                    fetchData();
                    fetchAdminStats(); // Refresh sidebar badge
                } catch (err) {
                    toast.error('Approval failed');
                }
            },
            false,
            'Approve'
        );
    };

    const handleReject = (id) => {
        openConfirm(
            'Reject Request',
            'Are you sure you want to reject this request?',
            async () => {
                try {
                    await API.post(`/requests/admin/reject/${id}`);
                    toast.success('Request Rejected');
                    setReqList(prev => prev.filter(req => req._id !== id)); // Optimistic update
                    setSelectedRequest(null); // Close detail modal if open
                    fetchData();
                    fetchAdminStats(); // Refresh sidebar badge
                } catch (err) {
                    toast.error('Rejection failed');
                }
            },
            true,
            'Reject'
        );
    };

    const [drilldownModal, setDrilldownModal] = useState({
        isOpen: false, data: [], loading: false, title: '', cardType: '', type: '',
        filters: { startDate: '', endDate: '', action: 'all' }
    });

    const [activities, setActivities] = useState([]);

    useEffect(() => {
        if (!loading && user && ['admin', 'manager'].includes(user.role)) {
            fetchActivityLogs();
        }
    }, [user, loading]);

    const fetchActivityLogs = async () => {
        try {
            const res = await API.get('/admin/activity');
            if (res.data.success) {
                setActivities(res.data.logs);
            }
        } catch (e) { console.error(e); }
    };

    const handleExportUsers = (usersToExport = allMembers, prefix = 'all_members') => {
        try {
            if (!usersToExport || usersToExport.length === 0) {
                toast.error('No matching users to export');
                return;
            }
            exportUsersListToCSV(usersToExport, prefix, searchTerm);
            toast.success(`Exported ${usersToExport.length} user${usersToExport.length === 1 ? '' : 's'} to CSV`);
        } catch (error) {
            console.error('Export Error:', error);
            toast.error('Failed to export CSV');
        }
    };

    // Calculate dynamic stats
    const revenueValue = stats ? stats.revenue : 0;
    const usersCount = stats ? stats.users : 0;
    const astroCount = stats ? stats.astrologers : 0;

    const fetchInteractionDetails = async (cardType = null, type = null, title = null, customFilters = null) => {
        const targetCardType = cardType || drilldownModal.cardType;
        const targetType = type || drilldownModal.type;
        const targetTitle = title || drilldownModal.title;
        let filters = customFilters || drilldownModal.filters;

        // Validation: Ensure end date is not before start date
        if (filters.startDate && filters.endDate && new Date(filters.endDate) < new Date(filters.startDate)) {
            filters = { ...filters, endDate: filters.startDate };
        }

        setDrilldownModal(prev => ({
            ...prev,
            isOpen: true,
            loading: true,
            title: targetTitle,
            cardType: targetCardType,
            type: targetType,
            filters: filters
        }));

        try {
            let url = `/analytics/details?cardType=${targetCardType}&type=${targetType}`;
            if (filters.startDate) url += `&startDate=${filters.startDate}`;
            if (filters.endDate) url += `&endDate=${filters.endDate}`;
            if (filters.action && filters.action !== 'all') url += `&action=${filters.action}`;

            const res = await API.get(url);
            if (res.data.success) {
                setDrilldownModal(prev => ({ ...prev, data: res.data.details, loading: false }));
            }
        } catch (error) {
            console.error('Error fetching interaction details:', error);
            setDrilldownModal(prev => ({ ...prev, loading: false }));
        }
    };

    return (
        <div className="w-full p-8 max-w-7xl mx-auto space-y-8">
            <ConfirmationModal
                isOpen={confirmModal.isOpen}
                onClose={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                onConfirm={confirmModal.onConfirm}
                title={confirmModal.title}
                message={confirmModal.message}
                isDanger={confirmModal.isDanger}
                confirmText={confirmModal.confirmText}
            />
            {/* Header */}
            <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800 capitalize">{activeTab.replace('-', ' ')}</h1>
                    <p className="text-sm text-slate-500">Manage your platform efficiently</p>
                </div>

                {/* Navigation Tabs (Basic implementation for now, relying on URL params or just links) */}
                <div className="flex gap-2">
                    <button onClick={() => router.push('?tab=overview')} className={`px-3 py-1 rounded text-sm ${activeTab === 'overview' ? 'bg-slate-200' : ''}`}>Overview</button>
                    <button onClick={() => router.push('?tab=all-members')} className={`px-3 py-1 rounded text-sm ${activeTab === 'all-members' ? 'bg-slate-200' : ''}`}>Members</button>
                    <button onClick={() => router.push('?tab=astrologers')} className={`px-3 py-1 rounded text-sm ${activeTab === 'astrologers' ? 'bg-slate-200' : ''}`}>Astrologers</button>
                    <button onClick={() => router.push('?tab=activity')} className={`px-3 py-1 rounded text-sm ${activeTab === 'activity' ? 'bg-slate-200 font-bold text-blue-600' : ''}`}>Logs</button>
                    <button onClick={() => router.push('?tab=faqs')} className={`px-3 py-1 rounded text-sm ${activeTab === 'faqs' ? 'bg-slate-200 font-bold text-blue-600' : ''}`}>FAQs</button>
                    <button onClick={() => router.push('?tab=page-descriptions')} className={`px-3 py-1 rounded text-sm ${activeTab === 'page-descriptions' ? 'bg-slate-200 font-bold text-blue-600' : ''}`}>Descriptions</button>
                    {user.role === 'admin' && (
                        <button onClick={() => router.push('?tab=settings')} className={`px-3 py-1 rounded text-sm ${activeTab === 'settings' ? 'bg-slate-200 font-bold text-astro-navy' : ''}`}>Settings</button>
                    )}
                </div>

                <div className="text-right">
                    <p className="font-bold text-slate-700">{user.name}</p>
                    <p className="text-xs text-slate-500 uppercase">{user.role}</p>
                </div>
            </div>

            {activeTab === 'activity' && (
                <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                    <div className="p-4 border-b border-slate-100 bg-slate-50/50">
                        <h2 className="font-bold text-slate-700">Astrologer Activity Logs</h2>
                    </div>
                    <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-xs border-b border-slate-100">
                            <tr>
                                <th className="p-4">Astrologer</th>
                                <th className="p-4">Action</th>
                                <th className="p-4">Time</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {activities.map(log => (
                                <tr key={log._id} className="hover:bg-slate-50">
                                    <td className="p-4 font-medium">
                                        {log.astrologerId?.name || 'Unknown'}
                                        <div className="text-xs text-slate-400">{log.astrologerId?.email}</div>
                                    </td>
                                    <td className="p-4">
                                        <span className={`px-2 py-1 rounded text-xs font-bold ${log.action === 'ONLINE' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                                            }`}>
                                            {log.action}
                                        </span>
                                    </td>
                                    <td className="p-4 text-slate-500">
                                        {(() => {
                                            const d = new Date(log.timestamp);
                                            const day = String(d.getDate()).padStart(2, '0');
                                            const month = String(d.getMonth() + 1).padStart(2, '0');
                                            const year = d.getFullYear();
                                            const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                                            return `${day}-${month}-${year}, ${time}`;
                                        })()}
                                    </td>
                                </tr>
                            ))}
                            {activities.length === 0 && (
                                <tr>
                                    <td colSpan="3" className="p-8 text-center text-slate-400">No activity logs found.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Existing Tabs ... */}


            {activeTab === 'overview' && (
                <div className="space-y-12">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                        {/* User Card */}
                        {user.role === 'admin' ? (
                            <a href="?tab=users" className="block transition hover:-translate-y-1">
                                <StatCard label="Total Users" value={usersCount} icon={Users} color="bg-blue-500" />
                            </a>
                        ) : (
                            <div className="opacity-80 cursor-default">
                                <StatCard label="Total Users" value={usersCount} icon={Users} color="bg-blue-500 grayscale-[0.5]" />
                            </div>
                        )}

                        {/* Astrologer Card */}
                        {user.role === 'admin' ? (
                            <a href="?tab=astrologers" className="block transition hover:-translate-y-1">
                                <StatCard label="Astrologers" value={astroCount} icon={Star} color="bg-purple-500" />
                            </a>
                        ) : (
                            <div className="opacity-80 cursor-default">
                                <StatCard label="Astrologers" value={astroCount} icon={Star} color="bg-purple-500 grayscale-[0.5]" />
                            </div>
                        )}

                        {/* Requests Card */}
                        {['admin', 'manager'].includes(user.role) ? (
                            <a href="?tab=requests" className="block transition hover:-translate-y-1">
                                <StatCard label="Pending Requests" value={reqList.length} icon={FileCheck} color="bg-pink-500" />
                            </a>
                        ) : (
                            <div className="opacity-80 cursor-default">
                                <StatCard label="Pending Requests" value={reqList.length} icon={FileCheck} color="bg-pink-500 grayscale-[0.5]" />
                            </div>
                        )}

                        {/* Managers Card */}
                        {user.role === 'admin' ? (
                            <a href="?tab=managers" className="block transition hover:-translate-y-1">
                                <StatCard label="Managers" value={managerList.length} icon={UserCog} color="bg-orange-500" />
                            </a>
                        ) : (
                            <div className="opacity-80 cursor-default">
                                <StatCard label="Managers" value={managerList.length} icon={UserCog} color="bg-orange-500 grayscale-[0.5]" />
                            </div>
                        )}

                        <div className="block cursor-pointer transition hover:-translate-y-1" onClick={() => router.push('/admin/blog')}>
                            <StatCard label="Content" value="Manage" icon={FileText} color="bg-indigo-500" />
                        </div>

                        <div className="block cursor-pointer transition hover:-translate-y-1" onClick={() => router.push('/admin/horoscope')}>
                            <StatCard label="Horoscope" value="Update" icon={Sparkles} color="bg-rose-500" />
                        </div>

                        <div className="block transition hover:-translate-y-1">
                            <StatCard label="Live Sessions" value={stats?.activeChats || 0} icon={Activity} color="bg-emerald-500" />
                        </div>

                        <div className="block transition hover:-translate-y-1">
                            <StatCard label="Total GST Collected" value={`₹${stats?.totalGst || 0}`} icon={DollarSign} color="bg-amber-500" />
                        </div>

                        <div className="block transition hover:-translate-y-1">
                            <StatCard label="Today's GST" value={`₹${stats?.todayGst || 0}`} icon={DollarSign} color="bg-teal-500" />
                        </div>
                    </div>

                    {/* Online Pooja Section */}
                    {['admin', 'manager'].includes(user.role) && (
                        <div className="space-y-6">
                            <h2 className="text-xl font-black text-astro-navy flex items-center gap-3">
                                <div className="w-1.5 h-6 bg-astro-yellow rounded-full"></div>
                                Online Pooja Management
                            </h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                <div
                                    onClick={() => router.push('/admin/online-pooja/temples')}
                                    className="group bg-white p-6 rounded-3xl border-2 border-slate-100 hover:border-astro-yellow hover:shadow-xl transition-all duration-300 cursor-pointer"
                                >
                                    <div className="w-14 h-14 bg-orange-50 rounded-2xl flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                                        <span className="text-2xl">🛕</span>
                                    </div>
                                    <h3 className="text-lg font-black text-astro-navy mb-2">Temple Management</h3>
                                    <p className="text-sm text-slate-500 leading-relaxed font-medium">Add, edit and manage temples and their available sevas.</p>
                                </div>

                                <div
                                    onClick={() => router.push('/admin/online-pooja/bookings')}
                                    className="group bg-white p-6 rounded-3xl border-2 border-slate-100 hover:border-astro-yellow hover:shadow-xl transition-all duration-300 cursor-pointer"
                                >
                                    <div className="w-14 h-14 bg-green-50 rounded-2xl flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                                        <span className="text-2xl">📜</span>
                                    </div>
                                    <h3 className="text-lg font-black text-astro-navy mb-2">Pooja Bookings</h3>
                                    <p className="text-sm text-slate-500 leading-relaxed font-medium">Track bookings, verify payments and export devotee lists.</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Website Visits Chart */}
                    <div className="space-y-4">
                        <h2 className="font-bold text-lg text-slate-700 flex items-center gap-2">
                            <TrendingUp size={20} className="text-blue-500" />
                            Website Visits (Last 30 Days)
                        </h2>
                        <div className="bg-white p-6 rounded-xl border border-slate-100 shadow-sm h-80">
                            {siteVisits.length > 0 ? (
                                <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={siteVisits}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                        <XAxis 
                                            dataKey="date" 
                                            tickFormatter={(val) => {
                                                const d = new Date(val);
                                                return `${d.getDate()}/${d.getMonth()+1}`;
                                            }}
                                            stroke="#94a3b8" 
                                            fontSize={12} 
                                            tickMargin={10} 
                                        />
                                        <YAxis stroke="#94a3b8" fontSize={12} tickMargin={10} />
                                        <Tooltip 
                                            contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                                            labelFormatter={(val) => new Date(val).toLocaleDateString('en-GB')}
                                        />
                                        <Line 
                                            type="monotone" 
                                            dataKey="count" 
                                            stroke="#3b82f6" 
                                            strokeWidth={3}
                                            dot={{ r: 4, fill: '#3b82f6', strokeWidth: 2, stroke: '#fff' }}
                                            activeDot={{ r: 6, fill: '#2563eb', strokeWidth: 0 }}
                                        />
                                    </LineChart>
                                </ResponsiveContainer>
                            ) : (
                                <div className="h-full flex items-center justify-center text-slate-400">
                                    No visit data available yet
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Real-time Interaction KPIs */}
                    <div className="space-y-4">
                        <h2 className="font-bold text-lg text-slate-700 flex items-center gap-2">
                            <Activity size={20} className="text-blue-500" />
                            Card Interaction Analytics
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <StatCard
                                icon={Monitor}
                                label="Panchang Card Views"
                                value={interactionStats?.find(s => s._id.cardType === 'PANCHANG' && s._id.type === 'VIEW')?.count || 0}
                                color="bg-emerald-500"
                                onClick={() => fetchInteractionDetails('PANCHANG', 'VIEW', 'Panchang Card Views')}
                            />
                            <StatCard
                                icon={Share2}
                                label="Panchang Shares"
                                value={interactionStats?.find(s => s._id.cardType === 'PANCHANG' && s._id.type === 'SHARE')?.count || 0}
                                color="bg-amber-500"
                                onClick={() => fetchInteractionDetails('PANCHANG', 'SHARE', 'Panchang Shares')}
                            />
                            <StatCard
                                icon={LayoutGrid}
                                label="Calendar Clicks"
                                value={interactionStats?.find(s => s._id.cardType === 'CALENDAR' && s._id.type === 'CLICK')?.count || 0}
                                color="bg-indigo-500"
                                onClick={() => fetchInteractionDetails('CALENDAR', 'CLICK', 'Calendar Clicks')}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* All Members Tab */}
            {activeTab === 'all-members' && (() => {
                const filteredMembers = allMembers.filter(u => matchesUserSearch(u, searchTerm, true));
                const membersPagination = paginateItems(filteredMembers, currentPage, rowsPerPage);

                return (
                    <div ref={tableTopRef} className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                        <div className="p-4 border-b border-slate-100 flex flex-wrap justify-between items-center gap-4 bg-slate-50/50">
                            <div className="flex items-center gap-3">
                                <h2 className="font-bold text-slate-700">All Portal Members</h2>
                                <span className="text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2.5 py-1 rounded-full shadow-sm">
                                    {searchTerm ? `${filteredMembers.length} found` : `${allMembers.length} total`}
                                </span>
                            </div>
                            <div className="flex items-center gap-4 flex-1 max-w-xl justify-end">
                                <div className="relative flex-1 max-w-md">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                    <input
                                        type="text"
                                        placeholder="Search name, phone, DOB/month (Jan, Feb...), OS..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 transition-all"
                                    />
                                </div>
                                <button
                                    onClick={() => handleExportUsers(filteredMembers, 'all_members')}
                                    className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition shadow-sm whitespace-nowrap"
                                >
                                    <FileDown size={18} />
                                    Download CSV
                                </button>
                            </div>
                        </div>
                        <TablePagination
                            currentPage={membersPagination.currentPage}
                            totalPages={membersPagination.totalPages}
                            totalItems={membersPagination.totalItems}
                            startItem={membersPagination.startItem}
                            endItem={membersPagination.endItem}
                            pageSize={membersPagination.pageSize}
                            onPageChange={handlePageChange}
                            onPageSizeChange={setRowsPerPage}
                            itemLabel="members"
                            position="top"
                        />
                        <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-xs border-b border-slate-100">
                                <tr>
                                    <th className="p-4">Name</th>
                                    <th className="p-4">Email / Phone</th>
                                    <th className="p-4">Role</th>
                                    <th className="p-4">First Login</th>
                                    <th className="p-4">Location</th>
                                    <th className="p-4">Joined</th>
                                    <th className="p-4">Interactions</th>
                                    <th className="p-4">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {membersPagination.paginatedItems.length > 0 ? membersPagination.paginatedItems.map(u => (
                                    <tr key={u._id} onClick={() => router.push(`/admin/users/details?username=${u.username || u._id}`)} className="hover:bg-slate-50/50 transition group cursor-pointer">
                                        <td className="p-4 font-medium text-slate-700">{u.name}</td>
                                        <td className="p-4 text-slate-500">
                                            {u.email || (
                                                <span className="text-green-600 font-medium flex items-center gap-1">
                                                    <Phone size={12} /> {u.phone}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-4">
                                            <span className={`px-2 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${u.role === 'admin' ? 'bg-purple-50 text-purple-700 border-purple-200' :
                                                u.role === 'manager' ? 'bg-orange-50 text-orange-700 border-orange-200' :
                                                    u.role === 'astrologer' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                                        'bg-slate-50 text-slate-600 border-slate-200'
                                                }`}>
                                                {u.role}
                                            </span>
                                            {u.isBlocked && (
                                                <span className="ml-2 px-2 py-1 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200 uppercase tracking-wider">Blocked</span>
                                            )}
                                        </td>
                                        <td className="p-4">
                                            <PlatformAndOsCell user={u} />
                                        </td>
                                        <td className="p-4 text-slate-500 font-medium">
                                            {(() => {
                                                const loc = u.deviceInfo?.location;
                                                if (!loc) return <span className="text-slate-300">-</span>;
                                                if (loc.ip === '127.0.0.1') return 'Local';
                                                const countryName = formatCountryName(loc.country);
                                                return [loc.city, countryName].filter(Boolean).join(', ') || loc.ip || '-';
                                            })()}
                                        </td>
                                        <td className="p-4 text-slate-400">
                                            {(() => {
                                                const d = new Date(u.createdAt);
                                                const day = String(d.getDate()).padStart(2, '0');
                                                const month = String(d.getMonth() + 1).padStart(2, '0');
                                                const year = d.getFullYear();
                                                const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                                                return `${day}-${month}-${year}, ${time}`;
                                            })()}
                                        </td>
                                        <td className="p-4">
                                            <div className="flex flex-col gap-1 text-[10px]">
                                                <div className="flex items-center gap-2 text-slate-500">
                                                    <span className="font-bold w-12 text-slate-400 uppercase tracking-tighter">Panchang:</span>
                                                    <span className="bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded border border-blue-100" title="Views">{userInteractions[u._id]?.PANCHANG?.VIEW || 0}V</span>
                                                    <span className="bg-amber-50 text-amber-600 px-1.5 py-0.5 rounded border border-amber-100" title="Shares">{userInteractions[u._id]?.PANCHANG?.SHARE || 0}S</span>
                                                </div>
                                                <div className="flex items-center gap-2 text-slate-500">
                                                    <span className="font-bold w-12 text-slate-400 uppercase tracking-tighter">Calendar:</span>
                                                    <span className="bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded border border-indigo-100" title="Clicks">{userInteractions[u._id]?.CALENDAR?.CLICK || 0}C</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="p-4 flex gap-2 items-center">
                                            <div onClick={(e) => e.stopPropagation()}>
                                                <label className="relative inline-flex items-center cursor-pointer scale-75">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        checked={!u.isBlocked}
                                                        onChange={() => handleToggleBlock(u._id, u.isBlocked)}
                                                    />
                                                    <div className="w-9 h-5 bg-red-500 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-green-500"></div>
                                                </label>
                                            </div>
                                            {user.role === 'admin' && (
                                                <button onClick={(e) => { e.stopPropagation(); handleDeleteUser(u._id); }} className="text-red-500 hover:text-red-700 transition" title="Delete User"><Trash2 size={16} /></button>
                                            )}
                                        </td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td colSpan="8" className="p-8 text-center text-slate-400">
                                            {searchTerm ? `No members found matching "${searchTerm}" (0 results)` : 'No members found'}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                );
            })()}

            {activeTab === 'users' && (() => {
                const filteredPlatformUsers = userList.filter(u => matchesUserSearch(u, searchTerm, false));
                const usersPagination = paginateItems(filteredPlatformUsers, currentPage, rowsPerPage);

                return (
                    <div ref={tableTopRef} className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                        <div className="p-4 border-b border-slate-100 flex flex-wrap justify-between items-center gap-4 bg-slate-50/50">
                            <div className="flex items-center gap-3">
                                <h2 className="font-bold text-slate-700">Platform Users</h2>
                                <span className="bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold px-2.5 py-1 rounded-full shadow-sm">
                                    {searchTerm ? `${filteredPlatformUsers.length} found` : `${userList.length} total`}
                                </span>
                            </div>
                            <div className="flex items-center gap-3 flex-1 max-w-xl justify-end">
                                <div className="relative flex-1 max-w-md">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                    <input
                                        type="text"
                                        placeholder="Search name, phone, DOB/month (Jan, Feb...), OS..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 transition-all"
                                    />
                                </div>
                                <button
                                    onClick={() => handleExportUsers(filteredPlatformUsers, 'platform_users')}
                                    className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition shadow-sm whitespace-nowrap"
                                    title="Download CSV of filtered results with birth & device details"
                                >
                                    <FileDown size={18} />
                                    Download CSV
                                </button>
                            </div>
                        </div>
                        <TablePagination
                            currentPage={usersPagination.currentPage}
                            totalPages={usersPagination.totalPages}
                            totalItems={usersPagination.totalItems}
                            startItem={usersPagination.startItem}
                            endItem={usersPagination.endItem}
                            pageSize={usersPagination.pageSize}
                            onPageChange={handlePageChange}
                            onPageSizeChange={setRowsPerPage}
                            itemLabel="users"
                            position="top"
                        />
                        <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-xs border-b border-slate-100">
                                <tr>
                                    <th className="p-4">Name</th>
                                    <th className="p-4">Email / Phone</th>
                                    <th className="p-4">Role</th>
                                    <th className="p-4">First Login</th>
                                    <th className="p-4">Joined</th>
                                    <th className="p-4">Interactions</th>
                                    <th className="p-4">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {usersPagination.paginatedItems.length > 0 ? usersPagination.paginatedItems.map(u => {
                                    const dobLabel = formatBirthDateDisplay(u.birthDetails?.date || u.birthDetails?.dob);
                                    return (
                                    <tr key={u._id} onClick={() => router.push(`/admin/users/details?username=${u.username || u._id}`)} className="hover:bg-slate-50/50 transition cursor-pointer group">
                                        <td className="p-4 font-medium text-slate-700 group-hover:text-blue-600 transition-colors">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center overflow-hidden border border-slate-200 flex-shrink-0">
                                                    <UserAvatar
                                                        src={u.profileImage}
                                                        name={u.name}
                                                        alt=""
                                                        className="w-full h-full object-cover"
                                                        fallbackClassName="w-full h-full flex items-center justify-center text-xs font-bold text-slate-500 bg-slate-100"
                                                        iconSize={14}
                                                    />
                                                </div>
                                                <div>
                                                    <div>{u.name}</div>
                                                    {dobLabel && (
                                                        <div className="text-[11px] font-medium text-indigo-500 mt-0.5">
                                                            DOB: {dobLabel}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="p-4 text-slate-500">
                                            {u.email || (
                                                <span className="text-green-600 font-medium flex items-center gap-1">
                                                    <Phone size={12} /> {u.phone}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-4 flex items-center gap-2">
                                            <span className="bg-slate-100 text-slate-600 border border-slate-200 px-2 py-1 rounded text-xs font-bold uppercase tracking-wider">User</span>
                                            {u.isBlocked && (
                                                <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200 uppercase tracking-wider">Blocked</span>
                                            )}
                                        </td>
                                        <td className="p-4">
                                            <PlatformAndOsCell user={u} />
                                        </td>
                                        <td className="p-4 text-slate-400">
                                            {(() => {
                                                const d = new Date(u.createdAt);
                                                return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
                                            })()}
                                        </td>
                                        <td className="p-4">
                                            <div className="flex flex-col gap-1 text-[10px]">
                                                <div className="flex items-center gap-2 text-slate-500">
                                                    <span className="font-bold w-12 text-slate-400 uppercase tracking-tighter">Panchang:</span>
                                                    <span className="bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded border border-blue-100" title="Views">{userInteractions[u._id]?.PANCHANG?.VIEW || 0}V</span>
                                                    <span className="bg-amber-50 text-amber-600 px-1.5 py-0.5 rounded border border-amber-100" title="Shares">{userInteractions[u._id]?.PANCHANG?.SHARE || 0}S</span>
                                                </div>
                                                <div className="flex items-center gap-2 text-slate-500">
                                                    <span className="font-bold w-12 text-slate-400 uppercase tracking-tighter">Calendar:</span>
                                                    <span className="bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded border border-indigo-100" title="Clicks">{userInteractions[u._id]?.CALENDAR?.CLICK || 0}C</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="p-4 flex gap-2 items-center">
                                            <div onClick={(e) => e.stopPropagation()}>
                                                <label className="relative inline-flex items-center cursor-pointer scale-75">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        checked={!u.isBlocked}
                                                        onChange={() => handleToggleBlock(u._id, u.isBlocked)}
                                                    />
                                                    <div className="w-9 h-5 bg-red-500 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-green-500"></div>
                                                </label>
                                            </div>
                                            {u.role !== 'admin' && (
                                                <button onClick={(e) => { e.stopPropagation(); handleDeleteUser(u._id); }} className="text-red-500 hover:bg-red-50 px-3 py-1.5 rounded transition">
                                                    <LogOut size={16} />
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                    );
                                }) : (
                                    <tr>
                                        <td colSpan="7" className="p-8 text-center text-slate-400">
                                            {searchTerm ? `No users found matching "${searchTerm}" (0 results)` : 'No users found'}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                );
            })()}

            {
                activeTab === 'content' && (
                    <BlogManager />
                )
            }

            {
                activeTab === 'managers' && (
                    <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                        <div className="p-4 border-b border-slate-100 flex flex-wrap justify-between items-center gap-4 bg-slate-50/50">
                            <h2 className="font-bold text-slate-700">Portal Managers</h2>
                            <div className="relative flex-1 max-w-md">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                <input
                                    type="text"
                                    placeholder="Search managers..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 transition-all"
                                />
                            </div>
                        </div>
                        <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-xs border-b border-slate-100">
                                <tr>
                                    <th className="p-4">Name</th>
                                    <th className="p-4">Email / Phone</th>
                                    <th className="p-4">Role</th>
                                    <th className="p-4">Joined</th>
                                    <th className="p-4">Interactions</th>
                                    <th className="p-4">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {managerList.filter(u =>
                                    u.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                    u.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                    u.phone?.includes(searchTerm) ||
                                    (u.createdAt && (() => {
                                        const d = new Date(u.createdAt);
                                        return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
                                    })().includes(searchTerm))
                                ).map(u => (
                                    <tr key={u._id} onClick={() => router.push(`/admin/users/details?username=${u.username || u._id}`)} className="hover:bg-slate-50/50 transition cursor-pointer group">
                                        <td className="p-4 font-medium text-slate-700 group-hover:text-blue-600 transition-colors">{u.name}</td>
                                        <td className="p-4 text-slate-500">
                                            {u.email || (
                                                <span className="text-green-600 font-medium flex items-center gap-1">
                                                    <Phone size={12} /> {u.phone}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-4 flex items-center gap-2">
                                            <span className="bg-orange-50 text-orange-700 border border-orange-200 px-2 py-1 rounded text-xs font-bold">Manager</span>
                                            {u.isBlocked && (
                                                <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200 uppercase tracking-wider">Blocked</span>
                                            )}
                                        </td>
                                        <td className="p-4 text-slate-400">
                                            {(() => {
                                                const d = new Date(u.createdAt);
                                                const day = String(d.getDate()).padStart(2, '0');
                                                const month = String(d.getMonth() + 1).padStart(2, '0');
                                                const year = d.getFullYear();
                                                const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                                                return `${day}-${month}-${year}, ${time}`;
                                            })()}
                                        </td>
                                        <td className="p-4">
                                            <div className="flex flex-col gap-1 text-[10px]">
                                                <div className="flex items-center gap-2 text-slate-500">
                                                    <span className="font-bold w-12 text-slate-400 uppercase tracking-tighter">Panchang:</span>
                                                    <span className="bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded border border-blue-100" title="Views">{userInteractions[u._id]?.PANCHANG?.VIEW || 0}V</span>
                                                    <span className="bg-amber-50 text-amber-600 px-1.5 py-0.5 rounded border border-amber-100" title="Shares">{userInteractions[u._id]?.PANCHANG?.SHARE || 0}S</span>
                                                </div>
                                                <div className="flex items-center gap-2 text-slate-500">
                                                    <span className="font-bold w-12 text-slate-400 uppercase tracking-tighter">Calendar:</span>
                                                    <span className="bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded border border-indigo-100" title="Clicks">{userInteractions[u._id]?.CALENDAR?.CLICK || 0}C</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="p-4 flex gap-3 items-center">
                                            <div onClick={(e) => e.stopPropagation()}>
                                                <label className="relative inline-flex items-center cursor-pointer scale-75">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        checked={!u.isBlocked}
                                                        onChange={() => handleToggleBlock(u._id, u.isBlocked)}
                                                    />
                                                    <div className="w-9 h-5 bg-red-500 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-green-500"></div>
                                                </label>
                                            </div>
                                            <select
                                                disabled={user.role !== 'admin'}
                                                value={u.role}
                                                onChange={(e) => handleRoleUpdate(u._id, e.target.value)}
                                                className={`px-2 py-1.5 rounded text-xs border border-slate-200 cursor-pointer bg-white text-slate-600 outline-none focus:ring-2 focus:ring-blue-500/20 ${user.role !== 'admin' ? 'opacity-50 cursor-not-allowed' : ''}`}
                                            >
                                                <option value="user">Demote to User</option>
                                                <option value="manager">Manager</option>
                                                <option value="admin">Promote to Admin</option>
                                            </select>
                                        </td>
                                    </tr>
                                ))}
                                {managerList.length === 0 && (
                                    <tr>
                                        <td colSpan="5" className="p-8 text-center text-slate-400">No managers found.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )
            }

            {
                activeTab === 'requests' && (
                    <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                        {reqList.length === 0 ? <div className="p-8 text-center text-slate-500">No pending requests</div> : (
                            <table className="w-full text-left text-sm">
                                <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-xs border-b border-slate-100">
                                    <tr>
                                        <th className="p-4">Name</th>
                                        <th className="p-4">Email</th>
                                        <th className="p-4">Skills</th>
                                        <th className="p-4">Exp</th>
                                        <th className="p-4">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {reqList.map(req => (
                                        <tr key={req._id} onClick={() => setSelectedRequest(req)} className="hover:bg-slate-50/50 transition cursor-pointer group">
                                            <td className="p-4 font-medium text-slate-700 group-hover:text-blue-600 transition-colors">{req.name}</td>
                                            <td className="p-4 text-slate-500">{req.email}</td>
                                            <td className="p-4 text-slate-500 max-w-xs truncate">{req.skills.join(', ')}</td>
                                            <td className="p-4 text-slate-600">{req.experience}y</td>
                                            <td className="p-4 flex gap-2">
                                                {['admin', 'manager'].includes(user.role) ? (
                                                    <>
                                                        <button onClick={(e) => { e.stopPropagation(); handleApprove(req._id); }} className="bg-green-50 text-green-700 border border-green-200 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-green-100 transition shadow-sm">Approve</button>
                                                        <button onClick={(e) => { e.stopPropagation(); handleReject(req._id); }} className="bg-red-50 text-red-700 border border-red-200 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-red-100 transition shadow-sm">Reject</button>
                                                    </>
                                                ) : (
                                                    <span className="text-xs text-slate-400 italic">Read Only</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}

                        {/* Request Details Modal */}
                        {selectedRequest && (
                            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setSelectedRequest(null)}>
                                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                                    <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                                        <h3 className="text-lg font-bold text-slate-800">Application Details</h3>
                                        <button onClick={() => setSelectedRequest(null)} className="p-2 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition">
                                            <LogOut size={18} className="rotate-180" />
                                        </button>
                                    </div>

                                    <div className="p-8 space-y-8">
                                        {/* Header Info */}
                                        <div className="flex gap-6 items-start">
                                            <div className="w-24 h-24 rounded-xl bg-slate-100 border border-slate-200 flex-shrink-0 overflow-hidden">
                                                {selectedRequest.image ? (
                                                    <img src={selectedRequest.image} alt="" className="w-full h-full object-cover" />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center text-slate-400 font-bold text-2xl">
                                                        {selectedRequest.name?.charAt(0)}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex-1">
                                                <h2 className="text-2xl font-bold text-slate-800 mb-1">{selectedRequest.name}</h2>
                                                <div className="space-y-1 text-sm text-slate-500">
                                                    <p className="flex items-center gap-2">
                                                        <span className="font-semibold text-slate-700">Email:</span> {selectedRequest.email}
                                                    </p>
                                                    <p className="flex items-center gap-2">
                                                        <span className="font-semibold text-slate-700">Phone:</span> {selectedRequest.phone || 'N/A'}
                                                    </p>
                                                    <p className="flex items-center gap-2">
                                                        <span className="font-semibold text-slate-700">Experience:</span> {selectedRequest.experience} Years
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Skills & Langs */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                                                <h4 className="text-xs font-bold text-blue-800 uppercase tracking-wider mb-3">Skills</h4>
                                                <div className="flex flex-wrap gap-2">
                                                    {selectedRequest.skills.map(s => (
                                                        <span key={s} className="bg-white text-blue-600 px-2.5 py-1 rounded-lg text-xs font-bold shadow-sm border border-blue-100">{s}</span>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className="bg-purple-50/50 p-4 rounded-xl border border-purple-100">
                                                <h4 className="text-xs font-bold text-purple-800 uppercase tracking-wider mb-3">Languages</h4>
                                                <div className="flex flex-wrap gap-2">
                                                    {selectedRequest.languages.map(l => (
                                                        <span key={l} className="bg-white text-purple-600 px-2.5 py-1 rounded-lg text-xs font-bold shadow-sm border border-purple-100">{l}</span>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Bio */}
                                        <div>
                                            <h4 className="text-sm font-bold text-slate-700 mb-3 border-b border-slate-100 pb-2">About / Bio</h4>
                                            <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-line bg-slate-50 p-4 rounded-xl border border-slate-100">
                                                {selectedRequest.bio || "No description provided."}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Unique ID for debugging/reference */}
                                    <div className="px-8 pb-2 text-[10px] text-slate-300 font-mono">
                                        Request ID: {selectedRequest._id}
                                    </div>

                                    <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-3 rounded-b-2xl">
                                        <button
                                            onClick={() => handleReject(selectedRequest._id)}
                                            className="px-5 py-2.5 rounded-xl border border-red-200 text-red-600 font-bold text-sm hover:bg-red-50 transition"
                                        >
                                            Reject Application
                                        </button>
                                        <button
                                            onClick={() => handleApprove(selectedRequest._id)}
                                            className="px-5 py-2.5 rounded-xl bg-green-600 text-white font-bold text-sm hover:bg-green-700 shadow-md shadow-green-200 transition"
                                        >
                                            Approve & Promote
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )
            }

            {
                activeTab === 'astrologers' && (
                    <div>
                        <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
                            <div>
                                <div className="flex items-center gap-3">
                                    <h2 className="font-bold text-xl text-slate-800">Astrologers Directory</h2>
                                    <span className="text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2.5 py-1 rounded-full shadow-sm">
                                        {searchTerm ? `${astroList.filter(a =>
                                            a.displayName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                            a.skills?.some(s => s.toLowerCase().includes(searchTerm.toLowerCase())) ||
                                            a.languages?.some(l => l.toLowerCase().includes(searchTerm.toLowerCase())) ||
                                            a.location?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                            (a.isActive !== false ? 'active' : 'inactive').includes(searchTerm.toLowerCase()) ||
                                            a.phone?.includes(searchTerm)
                                        ).length} found` : `${astroList.length} total`}
                                    </span>
                                </div>
                                <p className="text-sm text-slate-500">Manage expert profiles</p>
                            </div>
                            <div className="flex items-center gap-4 flex-1 max-w-2xl justify-end">
                                <div className="relative flex-1 max-w-md">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                    <input
                                        type="text"
                                        placeholder="Search astrologers by name, skills or phone..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 transition-all font-normal"
                                    />
                                </div>
                                {user.role === 'admin' && (
                                    <button
                                        onClick={() => {
                                            if (showAstroForm || editingAstro) {
                                                setShowAstroForm(false);
                                                setEditingAstro(null);
                                            } else {
                                                setShowAstroForm(true);
                                            }
                                        }}
                                        className="bg-astro-navy text-white px-5 py-2.5 rounded-xl font-medium shadow-sm hover:shadow-md hover:bg-slate-800 transition flex items-center gap-2 whitespace-nowrap"
                                    >
                                        {showAstroForm || editingAstro ? <><LogOut size={16} /> Cancel</> : <><PenTool size={16} /> Add Astrologer</>}
                                    </button>
                                )}
                            </div>
                        </div>

                        {(showAstroForm || editingAstro) && (
                            <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-100 mb-8">
                                <h3 className="font-bold text-xl text-slate-800 mb-6 border-b border-slate-100 pb-4">{editingAstro ? 'Edit Astrologer Profile' : 'Add New Astrologer'}</h3>
                                <AddAstrologerForm
                                    initialData={editingAstro}
                                    allMembers={allMembers}
                                    astroList={astroList}
                                    onSuccess={() => {
                                        setShowAstroForm(false);
                                        setEditingAstro(null);
                                        fetchData();
                                    }}
                                />
                            </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {astroList.filter(a =>
                                a.displayName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                a.skills?.some(s => s.toLowerCase().includes(searchTerm.toLowerCase())) ||
                                a.languages?.some(l => l.toLowerCase().includes(searchTerm.toLowerCase())) ||
                                a.location?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                (a.isActive !== false ? 'active' : 'inactive').includes(searchTerm.toLowerCase()) ||
                                a.phone?.includes(searchTerm) ||
                                (a.createdAt && (() => {
                                    const d = new Date(a.createdAt);
                                    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
                                })().includes(searchTerm))
                            ).length > 0 ? astroList.filter(a =>
                                a.displayName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                a.skills?.some(s => s.toLowerCase().includes(searchTerm.toLowerCase())) ||
                                a.languages?.some(l => l.toLowerCase().includes(searchTerm.toLowerCase())) ||
                                a.location?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                (a.isActive !== false ? 'active' : 'inactive').includes(searchTerm.toLowerCase()) ||
                                a.phone?.includes(searchTerm) ||
                                (a.createdAt && (() => {
                                    const d = new Date(a.createdAt);
                                    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
                                })().includes(searchTerm))
                            ).map(a => (
                                <div
                                    key={a._id}
                                    onClick={() => router.push(`/admin/astrologer/details?slug=${a.slug || a._id}`)}
                                    className="relative bg-white rounded-xl shadow-sm hover:shadow-lg transition-all duration-300 border border-slate-100 p-4 flex gap-4 items-start group cursor-pointer"
                                >
                                    {/* Left: Image & Stats */}
                                    <div className="flex flex-col items-center gap-2 flex-shrink-0">
                                        <div className="relative">
                                            <div className="w-16 h-16 rounded-full p-0.5 bg-gradient-to-tr from-yellow-400 to-orange-500">
                                                <div className="w-full h-full rounded-full border-2 border-white overflow-hidden bg-white">
                                                    <img
                                                        src={a.image || `https://ui-avatars.com/api/?name=${a.displayName}`}
                                                        alt={a.displayName}
                                                        className="w-full h-full object-cover"
                                                    />
                                                </div>
                                            </div>
                                            {/* Status Dot */}
                                            <div className={`absolute bottom-0 right-0 w-3 h-3 border-2 border-white rounded-full z-10 ${(a.isChatOnline || a.isVoiceOnline || a.isVideoOnline) ? 'bg-green-500' : 'bg-slate-300'}`}></div>
                                        </div>
                                        <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
                                            <div className="flex text-yellow-500">
                                                {[...Array(5)].map((_, i) => (
                                                    <Star key={i} size={10} fill={i < Math.floor(a.rating) ? "currentColor" : "none"} className={i < Math.floor(a.rating) ? "" : "text-slate-200"} />
                                                ))}
                                            </div>
                                        </div>
                                        <div className="text-[10px] text-slate-400 font-medium whitespace-nowrap">
                                            {a.reviewCount || 0} orders
                                        </div>
                                    </div>

                                    {/* Middle: Info */}
                                    <div className="flex-1 min-w-0 pt-0.5">
                                        <div className="flex items-center justify-between mb-1">
                                            <div className="flex items-center gap-1 min-w-0">
                                                <h3 className="font-bold text-slate-800 text-sm truncate">{a.displayName}</h3>
                                                <CheckCircle size={14} className="text-green-500 fill-green-50 flex-shrink-0" />
                                            </div>
                                            {/* Toggle Active Switch */}
                                            <div onClick={(e) => e.stopPropagation()}>
                                                <label className="relative inline-flex items-center cursor-pointer scale-75">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        checked={a.isActive !== false}
                                                        onChange={() => handleToggleActive(a._id, a.isActive !== false)}
                                                    />
                                                    <div className="w-9 h-5 bg-red-500 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-green-500"></div>
                                                </label>
                                            </div>
                                        </div>

                                        <div className="space-y-0.5 text-xs text-slate-500">
                                            <p className="truncate block" title={a.skills.join(', ')}>{a.skills.slice(0, 2).join(', ')}{a.skills.length > 2 && '...'}</p>
                                            <p className="truncate block" title={a.languages.join(', ')}>{a.languages.slice(0, 2).join(', ')}</p>
                                            {a.location && <p className="truncate block italic text-[10px]" title={a.location}>{a.location}</p>}
                                            <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1">
                                                <span>Exp: {a.experienceYears} Years</span>
                                                {a.createdAt && <span>Joined: {(() => {
                                                    const d = new Date(a.createdAt);
                                                    const day = String(d.getDate()).padStart(2, '0');
                                                    const month = String(d.getMonth() + 1).padStart(2, '0');
                                                    const year = d.getFullYear();
                                                    const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                                                    return `${day}-${month}-${year}, ${time}`;
                                                })()}</span>}
                                            </div>
                                            <p className="font-bold text-slate-900">
                                                ₹{a.charges?.chatPerMinute}<span className="text-slate-400 font-normal">/min</span>
                                            </p>
                                        </div>
                                    </div>

                                    {/* Right: Admin Actions */}
                                    {user.role === 'admin' && (
                                        <div className="absolute bottom-4 right-4 flex gap-2">
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setSelectedGalleryAstro(a); }}
                                                className="border border-indigo-500 text-indigo-600 hover:bg-indigo-50 p-1.5 rounded-lg transition-colors"
                                                title="Manage Gallery"
                                            >
                                                <ImageIcon size={14} />
                                            </button>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setEditingAstro(a); }}
                                                className="border border-blue-500 text-blue-600 hover:bg-blue-50 p-1.5 rounded-lg transition-colors"
                                                title="Edit"
                                            >
                                                <Pencil size={14} />
                                            </button>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleDeleteAstro(a._id); }}
                                                className="border border-red-500 text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition-colors"
                                                title="Delete"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )) : (
                                <div className="col-span-full p-12 text-center text-slate-400">
                                    No astrologers found matching your search.
                                </div>
                            )}
                        </div>
                    </div>
                )
            }

            {selectedGalleryAstro && (
                <GalleryManagerModal 
                    astrologer={selectedGalleryAstro} 
                    onClose={() => setSelectedGalleryAstro(null)}
                    onSuccess={() => {
                        setSelectedGalleryAstro(null);
                        fetchData();
                    }}
                />
            )}

            {
                activeTab === 'logo-settings' && user.role === 'admin' && (
                    <LogoSettings />
                )
            }

            {
                activeTab === 'nav-badges' && user.role === 'admin' && (
                    <NavigationSettings />
                )
            }

            {
                activeTab === 'explore-services' && user.role === 'admin' && (
                    <ExploreServicesSettings />
                )
            }

            {
                activeTab === 'popups' && (
                    <PopupManager />
                )
            }

            {
                activeTab === 'faqs' && (
                    <FAQPageManager />
                )
            }

            {
                activeTab === 'page-descriptions' && (
                    <PageDescriptionManager />
                )
            }

            {
                activeTab === 'settings' && user.role === 'admin' && (
                    <div className="space-y-8">
                        <HeroCarouselSettings />
                        <LogoSettings />
                        <NavigationSettings />
                    </div>
                )
            }

            <InteractionDetailModal
                isOpen={drilldownModal.isOpen}
                onClose={() => setDrilldownModal(prev => ({ ...prev, isOpen: false }))}
                data={drilldownModal.data}
                loading={drilldownModal.loading}
                title={drilldownModal.title}
                filters={drilldownModal.filters}
                onFilterChange={(newFilters) => fetchInteractionDetails(null, null, null, newFilters)}
            />
        </div >
    );
}

const StatCard = ({ icon: Icon, label, value, color, onClick }) => (
    <div
        onClick={onClick}
        className={`bg-white p-6 rounded-xl shadow-sm border border-slate-100 flex items-center justify-between ${onClick ? 'cursor-pointer hover:shadow-md hover:border-slate-200 transition-all active:scale-[0.98]' : ''}`}
    >
        <div>
            <p className="text-sm font-medium text-slate-500 mb-1">{label}</p>
            <p className="text-2xl font-bold text-slate-900">{value}</p>
        </div>
        <div className={`p-3 rounded-lg ${color}`}>
            <Icon size={24} className="text-white" />
        </div>
    </div>
);

const InteractionDetailModal = ({ isOpen, onClose, data, loading, title, filters, onFilterChange }) => {
    if (!isOpen) return null;

    // Extract unique actions from data for the filter dropdown
    const availableActions = ['all', ...new Set(data.flatMap(item => item.actions || []))];

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose}></div>
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200">
                <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
                    <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        <Activity size={18} className="text-blue-600" /> {title} Details
                    </h3>
                    <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200 transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Filters */}
                <div className="p-4 bg-slate-50/50 border-b border-slate-100 flex flex-wrap gap-4 items-end">
                    <div className="flex-1 min-w-[150px]">
                        <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Start Date</label>
                        <DatePicker
                            selected={filters.startDate ? new Date(filters.startDate) : null}
                            onChange={(date) => onFilterChange({ ...filters, startDate: date })}
                            customInput={<CustomDateInput className="py-2 text-sm" />}
                            dateFormat="dd-MM-yyyy"
                            placeholderText="Start Date"
                        />
                    </div>
                    <div className="flex-1 min-w-[150px]">
                        <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">End Date</label>
                        <DatePicker
                            selected={filters.endDate ? new Date(filters.endDate) : null}
                            onChange={(date) => onFilterChange({ ...filters, endDate: date })}
                            minDate={filters.startDate ? new Date(filters.startDate) : null}
                            customInput={<CustomDateInput className="py-2 text-sm" />}
                            dateFormat="dd-MM-yyyy"
                            placeholderText="End Date"
                        />
                    </div>
                    <div className="flex-1 min-w-[150px]">
                        <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1">Action Type</label>
                        <select
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20"
                            value={filters.action}
                            onChange={(e) => onFilterChange({ ...filters, action: e.target.value })}
                        >
                            <option value="all">All Actions</option>
                            <option value="whatsapp_share">WhatsApp Share</option>
                            <option value="instagram_share">Instagram Share</option>
                            <option value="download_image">Download Image</option>
                            <option value="copy_to_clipboard">Copy Link</option>
                            <option value="modal_open">Modal Open</option>
                            <option value="load_results">Page Load</option>
                        </select>
                    </div>
                    <button
                        onClick={() => onFilterChange({ startDate: '', endDate: '', action: 'all' })}
                        className="px-4 py-2 text-sm font-bold text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    >
                        Reset
                    </button>
                </div>

                <div className="max-h-[50vh] overflow-y-auto p-4">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-12">
                            <Loader2 size={32} className="text-blue-600 animate-spin mb-4" />
                            <p className="text-slate-500 font-medium">Loading interaction logs...</p>
                        </div>
                    ) : data.length === 0 ? (
                        <div className="text-center py-12">
                            <p className="text-slate-500">No interaction logs found for this selection.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider font-bold">
                                    <tr>
                                        <th className="px-4 py-3">User</th>
                                        <th className="px-4 py-3">Daily Count</th>
                                        <th className="px-4 py-3">Actions</th>
                                        <th className="px-4 py-3">Date</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {data.map((item, idx) => (
                                        <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                                            <td className="px-4 py-3">
                                                {item.userId ? (
                                                    <div>
                                                        <p className="text-sm font-bold text-slate-900">{item.userId.name}</p>
                                                        <p className="text-xs text-slate-500">{item.userId.email}</p>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <p className="text-sm text-slate-600 font-medium">Guest (Anonymous)</p>
                                                        <p className="text-[10px] text-slate-400 font-mono truncate max-w-[120px]">{item.guestId}</p>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-700">
                                                    {item.count} interaction{item.count > 1 ? 's' : ''}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex flex-wrap gap-1">
                                                    {item.actions.map((act, i) => (
                                                        <span key={i} className="px-2 py-0.5 rounded text-[9px] font-bold uppercase border border-slate-200 text-slate-500">
                                                            {act.replace('_', ' ')}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 text-sm text-slate-600 tabular-nums">
                                                {new Date(item.date).toLocaleDateString('en-IN', {
                                                    day: '2-digit', month: 'short', year: 'numeric'
                                                })}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-between items-center">
                    <p className="text-xs text-slate-400 italic">Showing up to 100 grouped records</p>
                    <button
                        onClick={onClose}
                        className="px-6 py-2 bg-slate-900 text-white font-bold rounded-lg hover:bg-slate-800 transition-colors shadow-sm"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
};

const DEFAULT_SKILL_OPTIONS = [
    'Vedic', 'Tarot', 'Numerology', 'Vastu', 'Palmistry', 'KP Astrology',
    'Nadi', 'Prashna', 'Face Reading', 'Lal Kitab', 'Psychic', 'Reiki',
    'Crystal Healing', 'Feng Shui', 'Kundli Matching', 'Muhurat', 'Gemology',
    'Western Astrology', 'Ashtakavarga', 'Medical Astrology'
];

const DEFAULT_LANGUAGE_OPTIONS = [
    'English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam',
    'Marathi', 'Gujarati', 'Bengali', 'Punjabi', 'Odia', 'Urdu',
    'Sanskrit', 'Assamese', 'Bhojpuri', 'Rajasthani'
];

const mergeUniqueStrings = (...lists) => {
    const map = new Map();
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
            const trimmed = typeof item === 'string' ? item.trim() : '';
            if (!trimmed) continue;
            const key = trimmed.toLowerCase();
            if (!map.has(key)) {
                map.set(key, trimmed);
            }
        }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
};

function AddAstrologerForm({ onSuccess, initialData, allMembers = [], astroList = [] }) {
    const [galleryModalOpen, setGalleryModalOpen] = useState(false);
    const [formData, setFormData] = useState({
        userId: '', phone: '',
        displayName: '', bio: '', image: '', skills: [], languages: [], location: '', rating: '4.5', experienceYears: '5', gender: '',
        chatCharge: '15', callCharge: '15', videoCharge: '15',
        originalChatCharge: '', originalCallCharge: '', originalVideoCharge: '',
        badgeText: ''
    });

    const [skillOptions, setSkillOptions] = useState(() =>
        mergeUniqueStrings(DEFAULT_SKILL_OPTIONS, astroList.flatMap(a => a.skills || []))
    );
    const [languageOptions, setLanguageOptions] = useState(() =>
        mergeUniqueStrings(DEFAULT_LANGUAGE_OPTIONS, astroList.flatMap(a => a.languages || []))
    );

    useEffect(() => {
        let active = true;
        const fetchOptions = async () => {
            try {
                const res = await API.get('/astro/options');
                if (active && res.data?.success) {
                    setSkillOptions(prev => mergeUniqueStrings(prev, res.data.skills));
                    setLanguageOptions(prev => mergeUniqueStrings(prev, res.data.languages));
                }
            } catch (err) {
                console.error('Failed to fetch skills/languages options', err);
            }
        };
        fetchOptions();
        return () => { active = false; };
    }, []);

    const handleAddDropdownOption = async (type, value) => {
        const trimmed = (value || '').trim();
        if (!trimmed) return '';
        try {
            const res = await API.post('/astro/options', { type, value: trimmed });
            if (res.data?.success) {
                if (Array.isArray(res.data.skills)) {
                    setSkillOptions(prev => mergeUniqueStrings(prev, res.data.skills));
                }
                if (Array.isArray(res.data.languages)) {
                    setLanguageOptions(prev => mergeUniqueStrings(prev, res.data.languages));
                }
                toast.success(`${type === 'skill' ? 'Skill' : 'Language'} "${res.data.value || trimmed}" added`);
                return res.data.value || trimmed;
            }
        } catch (err) {
            console.error(`Failed to add ${type}`, err);
            toast.error(err.response?.data?.message || `Failed to save ${type} permanently, added for this profile`);
        }
        if (type === 'skill') {
            setSkillOptions(prev => mergeUniqueStrings(prev, [trimmed]));
        } else {
            setLanguageOptions(prev => mergeUniqueStrings(prev, [trimmed]));
        }
        return trimmed;
    };

    const [countryIso, setCountryIso] = useState('in');
    const [showCountryDropdown, setShowCountryDropdown] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setShowCountryDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const countryCodes = [
        { code: '+91', iso: 'in', minLength: 10, maxLength: 10 },
        { code: '+1', iso: 'us', minLength: 10, maxLength: 10 },
        { code: '+1', iso: 'ca', minLength: 10, maxLength: 10 },
        { code: '+44', iso: 'gb', minLength: 10, maxLength: 10 },
        { code: '+81', iso: 'jp', minLength: 10, maxLength: 10 },
        { code: '+61', iso: 'au', minLength: 9, maxLength: 9 },
        { code: '+60', iso: 'my', minLength: 9, maxLength: 10 },
        { code: '+971', iso: 'ae', minLength: 9, maxLength: 9 },
        { code: '+65', iso: 'sg', minLength: 8, maxLength: 8 },
    ];
    
    const currentCountry = countryCodes.find(c => c.iso === countryIso) || countryCodes[0];
    const countryCode = currentCountry.code;

    useEffect(() => {
        setFormData(prev => ({ ...prev, phone: '' }));
    }, [countryIso]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (initialData) {
            setFormData({
                userId: initialData.userId?._id || initialData.userId || '',
                displayName: initialData.displayName || '',
                bio: initialData.bio || '',
                image: initialData.image || '',
                skills: Array.isArray(initialData.skills)
                    ? initialData.skills.map(s => s.trim()).filter(Boolean)
                    : (typeof initialData.skills === 'string' ? initialData.skills.split(',').map(s => s.trim()).filter(Boolean) : []),
                languages: Array.isArray(initialData.languages)
                    ? initialData.languages.map(l => l.trim()).filter(Boolean)
                    : (typeof initialData.languages === 'string' ? initialData.languages.split(',').map(l => l.trim()).filter(Boolean) : []),
                location: initialData.location || '',
                rating: initialData.rating || '4.5',
                experienceYears: initialData.experienceYears || '5',
                gender: initialData.gender || '',
                chatCharge: initialData.charges?.chatPerMinute || '15',
                callCharge: initialData.charges?.callPerMinute || '15',
                videoCharge: initialData.charges?.videoPerMinute || '15',
                originalChatCharge: initialData.charges?.originalChatPerMinute > 0 ? String(initialData.charges.originalChatPerMinute) : '',
                originalCallCharge: initialData.charges?.originalCallPerMinute > 0 ? String(initialData.charges.originalCallPerMinute) : '',
                originalVideoCharge: initialData.charges?.originalVideoPerMinute > 0 ? String(initialData.charges.originalVideoPerMinute) : '',
                badgeText: initialData.badgeText || ''
            });
        }
    }, [initialData]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleDisplayNameBlur = async (e) => {
        const value = e.target.value.trim();
        if (!value) return;
        
        if (initialData && value === initialData.displayName) return;

        try {
            const res = await API.get(`/astro/check-display-name?name=${encodeURIComponent(value)}${initialData ? `&excludeId=${initialData._id}` : ''}`);
            if (res.data.isDuplicate) {
                alert('This Display Name is already taken. Reverting to previous.');
                setFormData(prev => ({
                    ...prev,
                    displayName: initialData ? (initialData.displayName || '') : ''
                }));
            }
        } catch (error) {
            console.error('Error checking display name', error);
        }
    };

    const handleLocationSelect = (loc) => {
        setFormData(prev => ({ ...prev, location: loc.formattedAddress }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);

        // Validation: Charges cannot be less than 15 if enabled (greater than 0)
        const chatC = parseFloat(formData.chatCharge) || 0;
        const callC = parseFloat(formData.callCharge) || 0;
        const videoC = parseFloat(formData.videoCharge) || 0;

        if (chatC > 0 && chatC < 15) {
            alert('Chat Charge cannot be less than ₹15');
            setLoading(false);
            return;
        }
        if (callC > 0 && callC < 15) {
            alert('Voice Call Charge cannot be less than ₹15');
            setLoading(false);
            return;
        }
        if (videoC > 0 && videoC < 15) {
            alert('Video Call Charge cannot be less than ₹15');
            setLoading(false);
            return;
        }

        if (!formData.skills || formData.skills.length === 0) {
            alert('Please select at least one skill');
            setLoading(false);
            return;
        }
        if (!formData.languages || formData.languages.length === 0) {
            alert('Please select at least one language');
            setLoading(false);
            return;
        }

        try {
            const payload = {
                ...(!initialData && {
                    userId: formData.userId,
                    phone: formData.phone ? countryCode + formData.phone : ''
                }),
                displayName: formData.displayName,
                image: formData.image,
                bio: formData.bio,
                skills: formData.skills.map(s => s.trim()).filter(Boolean),
                languages: formData.languages.map(l => l.trim()).filter(Boolean),
                location: formData.location,
                rating: parseFloat(formData.rating),
                experienceYears: parseInt(formData.experienceYears),
                gender: formData.gender,
                charges: {
                    chatPerMinute: chatC,
                    callPerMinute: callC,
                    videoPerMinute: videoC,
                    originalChatPerMinute: Math.max(0, parseFloat(formData.originalChatCharge) || 0),
                    originalCallPerMinute: Math.max(0, parseFloat(formData.originalCallCharge) || 0),
                    originalVideoPerMinute: Math.max(0, parseFloat(formData.originalVideoCharge) || 0),
                },
                badgeText: formData.badgeText
            };

            if (initialData) {
                await API.put(`/astro/astrologers/${initialData._id}`, payload);
                alert('Astrologer Updated Successfully!');
            } else {
                await API.post('/astro/astrologers', payload);
                alert('Astrologer Added Successfully!');
            }
            onSuccess();
        } catch (err) {
            console.error(err);
            alert('Failed to save astrologer: ' + (err.response?.data?.message || err.message));
        } finally {
            setLoading(false);
        }
    };

    const handleImageChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const uploadData = new FormData();
        uploadData.append('file', file);

        try {
            setLoading(true);
            const res = await API.post('/upload', uploadData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            if (res.data.success) {
                let fullUrl = res.data.filePath;
                if (!fullUrl.startsWith('http')) {
                    fullUrl = SERVER_BASE + fullUrl;
                }
                setFormData(prev => ({ ...prev, image: fullUrl }));
            }
        } catch (err) {
            console.error('Upload failed', err);
            alert('Image upload failed');
        } finally {
            setLoading(false);
        }
    };

    // Find users with 'astrologer' role who don't already have a profile in astroList
    const existingAstroUserIds = astroList.map(a => a.userId?._id || a.userId).filter(Boolean);
    const eligibleUsers = allMembers.filter(u => u.role === 'astrologer' && !existingAstroUserIds.includes(u._id));
    const selectedUser = eligibleUsers.find(u => u._id === formData.userId);

    return (
        <form onSubmit={handleSubmit} className="mx-auto">
            <Section title="Account Information">
                {!initialData && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Select User (Astrologer Role) <span className="text-red-500">*</span></label>
                            <select 
                                name="userId" 
                                value={formData.userId} 
                                onChange={handleChange} 
                                required 
                                className="w-full border border-slate-200 bg-slate-50/50 p-3 rounded-xl text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:bg-white focus:border-blue-200 transition-all shadow-sm"
                            >
                                <option value="">-- Select User --</option>
                                {eligibleUsers.map(u => (
                                    <option key={u._id} value={u._id}>{u.name || u.username || 'Unnamed'} ({u.email || u.phone || u.mobileNumber})</option>
                                ))}
                            </select>
                            {eligibleUsers.length === 0 && (
                                <p className="text-xs text-amber-600 mt-2">No users found with 'Astrologer' role. Please promote a user first.</p>
                            )}
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Registered Email / Mobile</label>
                            {selectedUser ? (
                                (selectedUser.phone || selectedUser.mobileNumber) ? (
                                    <div className="w-full border border-slate-200 bg-slate-100 p-3 rounded-xl text-sm text-slate-500">
                                        {selectedUser.phone || selectedUser.mobileNumber}
                                        {selectedUser.email && ` (${selectedUser.email})`}
                                    </div>
                                ) : (
                                    <div className="flex flex-col gap-2">
                                        {selectedUser.email && (
                                            <div className="w-full border border-slate-200 bg-slate-100 p-3 rounded-xl text-sm text-slate-500">
                                                Email: {selectedUser.email}
                                            </div>
                                        )}
                                        <div className="flex group relative w-full">
                                            <div className="relative" ref={dropdownRef}>
                                                <button 
                                                    type="button"
                                                    onClick={() => setShowCountryDropdown(!showCountryDropdown)}
                                                    className="flex items-center justify-between pl-3 pr-2 border border-r-0 border-slate-200 rounded-l-xl bg-slate-50 text-slate-700 font-bold text-sm focus:outline-none h-[46px] transition-all hover:bg-slate-100 min-w-[85px] w-full"
                                                >
                                                    <div className="flex items-center gap-1.5">
                                                        <img 
                                                            src={`https://flagcdn.com/w20/${currentCountry.iso}.png`} 
                                                            alt="flag" 
                                                            className="w-4 h-3 object-cover rounded-sm shadow-sm" 
                                                        />
                                                        <span className="text-left leading-none">{countryCode}</span>
                                                    </div>
                                                    <svg width="10" height="6" viewBox="0 0 10 6" fill="none" className="text-slate-400 shrink-0 ml-1" xmlns="http://www.w3.org/2000/svg"><path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                                                </button>
                                                
                                                {showCountryDropdown && (
                                                    <div className="absolute top-full left-0 mt-1 w-[120px] max-h-[200px] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-50 py-1">
                                                        {countryCodes.map(c => (
                                                            <button
                                                                key={`${c.iso}-${c.code}`}
                                                                type="button"
                                                                onClick={() => {
                                                                    setCountryIso(c.iso);
                                                                    setShowCountryDropdown(false);
                                                                }}
                                                                className="w-full flex items-center gap-3 px-3 py-2 hover:bg-slate-50 text-left transition-colors"
                                                            >
                                                                <img src={`https://flagcdn.com/w20/${c.iso}.png`} alt={c.iso} className="w-5 h-3.5 object-cover rounded-sm shadow-sm" />
                                                                <span className="text-sm font-bold text-slate-700">{c.code}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                            <input
                                                type="tel"
                                                required
                                                placeholder="Enter mobile number"
                                                value={formData.phone}
                                                className="w-full bg-white border border-slate-200 text-slate-900 font-bold rounded-r-xl py-2 px-4 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-200 focus:outline-none transition-all placeholder:font-normal text-sm h-[46px]"
                                                onChange={(e) => {
                                                    setFormData({ ...formData, phone: e.target.value.replace(/\D/g, '').slice(0, currentCountry.maxLength) });
                                                }}
                                            />
                                        </div>
                                        <p className="text-[10px] text-amber-600 font-bold uppercase tracking-wider">This user signed up with Email. Please provide a WhatsApp number for Astrologer login.</p>
                                    </div>
                                )
                            ) : (
                                <div className="w-full border border-slate-200 bg-slate-100 p-3 rounded-xl text-sm text-slate-500">
                                    Select a user first
                                </div>
                            )}
                        </div>
                    </div>
                )}
                {initialData && <div className="md:col-span-2 text-sm text-slate-400 italic bg-slate-50 p-3 rounded-lg border border-slate-100">User account is linked.</div>}
            </Section>

            <Section title="Professional Profile">
                {/* Row 1: Display Name */}
                <div className="md:col-span-2">
                    <InputGroup 
                        label={
                            <span className="inline-flex items-center gap-2">
                                Display Name
                                {initialData?.userId?.name && (
                                    <span className="text-xs font-normal text-slate-500 ml-1 lowercase">
                                        (original name: <a href={`/admin/users/details?username=${initialData.userId._id}`} target="_blank" className="text-blue-500 hover:underline cursor-pointer">{initialData.userId.name}</a>)
                                    </span>
                                )}
                            </span>
                        } 
                        name="displayName" 
                        value={formData.displayName} 
                        placeholder="e.g. Astro Raj" 
                        onChange={handleChange} 
                        onBlur={handleDisplayNameBlur}
                        required 
                    />
                </div>

                {/* Row 2: Gender, Experience, Rating */}
                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="w-full">
                        <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Gender <span className="text-red-500">*</span></label>
                        <select required name="gender" value={formData.gender} onChange={handleChange} className="w-full border border-slate-200 bg-slate-50/50 p-3 rounded-xl text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:bg-white focus:border-blue-200 transition-all shadow-sm">
                            <option value="">Select Gender</option>
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>
                    <InputGroup label="Experience (Years)" name="experienceYears" value={formData.experienceYears} type="number" placeholder="e.g. 5" onChange={handleChange} required />
                    <InputGroup label="Rating (0-5)" name="rating" value={formData.rating} type="number" step="0.1" max="5" placeholder="4.5" onChange={handleChange} required />
                </div>

                {/* Row 3: Skills & Languages */}
                <MultiSelectAddDropdown
                    label="Skills"
                    required
                    options={skillOptions}
                    selected={formData.skills}
                    onChange={(nextSkills) => setFormData(prev => ({ ...prev, skills: nextSkills }))}
                    onAddOption={(val) => handleAddDropdownOption('skill', val)}
                    placeholder="Select skills..."
                    addPlaceholder="Add new skill..."
                />
                <MultiSelectAddDropdown
                    label="Languages"
                    required
                    options={languageOptions}
                    selected={formData.languages}
                    onChange={(nextLanguages) => setFormData(prev => ({ ...prev, languages: nextLanguages }))}
                    onAddOption={(val) => handleAddDropdownOption('language', val)}
                    placeholder="Select languages..."
                    addPlaceholder="Add new language..."
                />

                {/* Row 4: Location & Badge Text */}
                <div className="w-full">
                    <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Location</label>
                    <div className="relative w-full">
                        <LocationSearch
                            onLocationSelect={handleLocationSelect}
                            defaultValue={formData.location}
                            placeholder="e.g. New Delhi, India"
                        />
                    </div>
                </div>
                <div className="w-full">
                    <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Badge Text (Optional)</label>
                    <input type="text" name="badgeText" value={formData.badgeText} onChange={handleChange} placeholder="e.g. Celebrity" className="w-full border border-slate-200 bg-slate-50/50 p-3 rounded-xl text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:bg-white focus:border-blue-200 transition-all shadow-sm" />
                </div>

                {/* Row 5: Pricing Fields */}
                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-6">
                    <InputGroup label="Chat Charge (Min ₹15)" name="chatCharge" value={formData.chatCharge} type="number" placeholder="Min 15" onChange={handleChange} required />
                    <InputGroup label="Voice Call (Min ₹15)" name="callCharge" value={formData.callCharge} type="number" placeholder="Min 15" onChange={handleChange} />
                    <InputGroup label="Video Call (Min ₹15)" name="videoCharge" value={formData.videoCharge} type="number" placeholder="Min 15" onChange={handleChange} />
                </div>

                {/* Row 6: Optional Strikethrough (Original / MRP) Prices */}
                <div className="md:col-span-2">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <InputGroup label="Original Chat Price (Strikethrough)" name="originalChatCharge" value={formData.originalChatCharge} type="number" min="0" placeholder="Optional e.g. 32" onChange={handleChange} />
                        <InputGroup label="Original Voice Price (Strikethrough)" name="originalCallCharge" value={formData.originalCallCharge} type="number" min="0" placeholder="Optional e.g. 32" onChange={handleChange} />
                        <InputGroup label="Original Video Price (Strikethrough)" name="originalVideoCharge" value={formData.originalVideoCharge} type="number" min="0" placeholder="Optional e.g. 40" onChange={handleChange} />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5">
                        Leave blank or 0 to hide. Shown crossed out in the app only when higher than the active charge.
                    </p>
                </div>
            </Section>

            <Section title="Profile Media & Bio">
                <div className="md:col-span-2 mb-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-2 uppercase tracking-wide">Profile Photo <span className="text-red-500">*</span></label>
                            <div className="flex items-center gap-6 p-4 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50 hover:bg-slate-50 transition">
                                <div className="relative group cursor-pointer w-20 h-20 flex-shrink-0">
                                    {formData.image ? (
                                        <img src={formData.image} alt="Preview" className="w-full h-full rounded-full object-cover shadow-sm border border-slate-200" />
                                    ) : (
                                        <div className="w-full h-full rounded-full bg-slate-200 flex items-center justify-center text-slate-400">
                                            <PenTool size={24} />
                                        </div>
                                    )}
                                    <input type="file" accept="image/*" onChange={handleImageChange} className="absolute inset-0 opacity-0 cursor-pointer" />
                                </div>
                                <div className="flex-1">
                                    <h5 className="font-medium text-slate-700 mb-1">Upload Photo</h5>
                                    <p className="text-xs text-slate-400">Allowed *.jpeg, *.png, *.webp</p>
                                    <label className="mt-3 inline-block bg-white border border-slate-200 text-slate-600 text-xs font-bold px-4 py-2 rounded-lg cursor-pointer hover:bg-slate-50 shadow-sm transition">
                                        Choose File
                                        <input type="file" accept="image/*" onChange={handleImageChange} className="hidden" />
                                    </label>
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-2 uppercase tracking-wide">Secret Gallery</label>
                            <div className="flex items-center gap-6 p-4 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50 hover:bg-slate-50 transition h-[116px]">
                                {initialData ? (
                                    <div className="flex items-center gap-4 w-full">
                                        <div className="w-16 h-16 rounded-xl bg-indigo-50 flex flex-col items-center justify-center text-indigo-500">
                                            <ImageIcon size={24} />
                                            <span className="text-[10px] font-bold mt-1">{initialData.gallery?.length || 0}/4</span>
                                        </div>
                                        <div className="flex-1">
                                            <h5 className="font-medium text-slate-700 mb-1">Manage Gallery</h5>
                                            <p className="text-xs text-slate-400 mb-2">Upload multiple images (workspace, certificates)</p>
                                            <button 
                                                type="button"
                                                onClick={() => setGalleryModalOpen(true)}
                                                className="bg-indigo-50 text-indigo-600 text-xs font-bold px-4 py-2 rounded-lg hover:bg-indigo-100 transition shadow-sm border border-indigo-100"
                                            >
                                                Open Gallery Manager
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="text-center w-full">
                                        <p className="text-sm text-slate-500 italic">Please create the profile first to upload gallery images.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">Description / Bio <span className="text-red-500">*</span></label>
                    <textarea required name="bio" value={formData.bio} placeholder="Write a professional description..." onChange={handleChange} className="w-full border border-slate-200 bg-slate-50/50 p-4 rounded-xl text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:bg-white focus:border-blue-200 transition-all shadow-sm h-32 resize-none"></textarea>
                </div>
            </Section>

            <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
                <button type="submit" disabled={loading} className="bg-astro-navy text-white px-8 py-3 rounded-xl hover:shadow-lg hover:-translate-y-0.5 transition-all font-bold shadow-md shadow-blue-900/10 flex items-center gap-2">
                    {loading ? <Activity className="animate-spin" size={18} /> : <FileCheck size={18} />}
                    {loading ? 'Saving...' : (initialData ? 'Update Profile' : 'Create Profile')}
                </button>
            </div>

            {galleryModalOpen && initialData && (
                <GalleryManagerModal
                    astrologer={initialData}
                    onClose={() => setGalleryModalOpen(false)}
                    onSuccess={() => {
                        setGalleryModalOpen(false);
                        if (onSuccess) onSuccess(); // Refresh data to show correct count
                    }}
                />
            )}
        </form>
    );
}

const Section = ({ title, children }) => (
    <div className="mb-8">
        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100 pb-2 mb-4">{title}</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">{children}</div>
    </div>
);

const InputGroup = ({ label, required, ...props }) => (
    <div className="w-full">
        <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wide">{label} {required && <span className="text-red-500">*</span>}</label>
        <input {...props} required={required} className="w-full border border-slate-200 bg-slate-50/50 p-3 rounded-xl text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:bg-white focus:border-blue-200 transition-all shadow-sm placeholder:text-slate-300" />
    </div>
);
